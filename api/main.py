import os, re, io, itertools
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import httpx
from pypdf import PdfReader
from docx import Document

SUPABASE_URL=os.environ["SUPABASE_URL"].rstrip("/")
SERVICE_KEY=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
ALLOWED_ORIGINS=os.getenv("ALLOWED_ORIGINS","*").split(",")
app=FastAPI(title="PeerSimilarity Checker API",version="1.0.0")
app.add_middleware(CORSMiddleware,allow_origins=ALLOWED_ORIGINS,allow_credentials=False,allow_methods=["GET","POST"],allow_headers=["Authorization","Content-Type"])
def admin_headers():
 return {"apikey":SERVICE_KEY,"Authorization":"Bearer "+SERVICE_KEY,"Content-Type":"application/json"}
async def auth_admin(token):
 async with httpx.AsyncClient(timeout=20) as c:
  r=await c.get(SUPABASE_URL+"/auth/v1/user",headers={"apikey":SERVICE_KEY,"Authorization":"Bearer "+token})
 if r.status_code!=200: raise HTTPException(401,"Invalid or expired session")
 user=r.json()
 if user.get("app_metadata",{}).get("role")!="admin": raise HTTPException(403,"Admin role required")
 return user
def extract_text(data,ext):
 if ext=="pdf":
  reader=PdfReader(io.BytesIO(data))
  return "\n".join(page.extract_text() or "" for page in reader.pages)
 if ext=="docx":
  doc=Document(io.BytesIO(data))
  return "\n".join(p.text for p in doc.paragraphs)
 if ext=="txt": return data.decode("utf-8",errors="replace")
 raise ValueError("Unsupported file type")
def normalize(text):
 return re.findall(r"[a-z0-9]+",text.lower())
def shingles(tokens,n=5):
 if len(tokens)<n: return set(tokens)
 return set(tuple(tokens[i:i+n]) for i in range(len(tokens)-n+1))
def score_text(a,b):
 ta,tb=normalize(a),normalize(b)
 if len(ta)<20 or len(tb)<20: return 0.0,""
 sa,sb=shingles(ta),shingles(tb)
 union=sa|sb
 score=100*len(sa&sb)/len(union) if union else 0.0
 # Short generic evidence excerpt; this is not a full file preview.
 shared=sa&sb
 excerpt=" ".join(" ".join(x) for x in list(shared)[:8])
 return round(score,2),excerpt[:600]
async def rest_get(path,params=None):
 async with httpx.AsyncClient(timeout=60) as c:
  r=await c.get(SUPABASE_URL+"/rest/v1/"+path,headers=admin_headers(),params=params)
 if r.status_code>=400: raise HTTPException(502,"Database query failed")
 return r.json()
async def rest_post(path,payload,prefer="return=minimal"):
 async with httpx.AsyncClient(timeout=60) as c:
  r=await c.post(SUPABASE_URL+"/rest/v1/"+path,headers={**admin_headers(),"Prefer":prefer},json=payload)
 if r.status_code>=400: raise HTTPException(502,"Database write failed: "+r.text[:400])
 return r
async def storage_download(path):
 async with httpx.AsyncClient(timeout=120) as c:
  r=await c.get(SUPABASE_URL+"/storage/v1/object/peer-submissions/"+path,headers=admin_headers())
 if r.status_code>=400: raise HTTPException(502,"Could not retrieve a stored submission")
 return r.content
@app.get("/health")
def health(): return {"status":"ok"}
@app.post("/admin/run/{assignment_id}")
async def run_check(assignment_id:str,authorization:str=Header(default="")):
 if not authorization.startswith("Bearer "): raise HTTPException(401,"Bearer token required")
 await auth_admin(authorization[7:])
 rows=await rest_get("submissions",{"assignment_id":"eq."+assignment_id,"select":"id,user_id,storage_path,original_name,status"})
 if len(rows)<2: return {"comparisons":0,"message":"At least two submissions are required"}
 texts={}
 for row in rows:
  ext=row["original_name"].rsplit(".",1)[-1].lower()
  try:
   raw=await storage_download(row["storage_path"])
   texts[row["id"]]=extract_text(raw,ext)
  except Exception:
   continue
 pair_reports=[]
 for left,right in itertools.combinations([r for r in rows if r["id"] in texts],2):
  score,excerpt=score_text(texts[left["id"]],texts[right["id"]])
  pair_reports.append({"assignment_id":assignment_id,"pair_left":left["id"],"pair_right":right["id"],"score":score,"matched_excerpt":excerpt,"algorithm":"token-shingle-jaccard-v1"})
 # replace reports for assignment by delete then insert in separate REST calls
 async with httpx.AsyncClient(timeout=60) as c:
  d=await c.delete(SUPABASE_URL+"/rest/v1/similarity_reports",headers=admin_headers(),params={"assignment_id":"eq."+assignment_id})
 if d.status_code>=400: raise HTTPException(502,"Could not clear prior reports")
 if pair_reports: await rest_post("similarity_reports",pair_reports)
 await rest_post("submissions",{"status":"completed"},prefer="resolution=merge-duplicates,return=minimal") if False else None
 return {"comparisons":len(pair_reports),"processed_submissions":len(texts),"algorithm":"token-shingle-jaccard-v1","note":"Scores are similarity signals; review context before drawing conclusions."}
