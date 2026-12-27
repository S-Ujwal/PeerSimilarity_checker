/* PeerSimilarity Checker — private browser-side similarity processing. */
const cfg=window.PEER_CONFIG;
const sb=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_PUBLISHABLE_KEY);
let mode="signin",user=null,groups=[],assignments=[];
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const isAdmin=()=>user?.app_metadata?.role==="admin";
function msg(id,text,error=false){$(id).textContent=text;$(id).classList.toggle("error",error)}
function toast(t){$("toast").textContent=t;$("toast").style.display="block";setTimeout(()=>$("toast").style.display="none",3500)}

document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
 mode=b.dataset.mode;
 document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));
 $("namefield").classList.toggle("hidden",mode!=="signup");
 $("authsubmit").textContent=mode==="signup"?"Create account":"Sign in";
 $("password").autocomplete=mode==="signup"?"new-password":"current-password";
 msg("authmsg","");
});
$("authform").onsubmit=async e=>{
 e.preventDefault();msg("authmsg","Working…");
 try{
  let result;
  if(mode==="signup")result=await sb.auth.signUp({email:$("email").value,password:$("password").value,options:{data:{display_name:$("displayname").value.trim()}}});
  else result=await sb.auth.signInWithPassword({email:$("email").value,password:$("password").value});
  if(result.error)throw result.error;
  if(mode==="signup"&&!result.data.session){msg("authmsg","Account created. Check your email to confirm, then sign in.");return}
  user=result.data.user;await boot();
 }catch(e){msg("authmsg",e.message,true)}
};
$("joinform").onsubmit=async e=>{
 e.preventDefault();msg("joinmsg","Joining…");
 const {error}=await sb.rpc("join_peer_group_by_code",{p_code:$("joincode").value});
 if(error)msg("joinmsg",error.message,true);
 else{msg("joinmsg","Joined successfully.");$("joincode").value="";await loadData()}
};
$("groupform").onsubmit=async e=>{
 e.preventDefault();msg("groupmsg","Creating…");
 const {error}=await sb.from("groups").insert({name:$("groupname").value.trim(),join_code:$("groupjoincode").value.trim().toUpperCase(),created_by:user.id});
 if(error)msg("groupmsg",error.message,true);else{msg("groupmsg","Group created.");e.target.reset();await loadData()}
};
$("assignmentform").onsubmit=async e=>{
 e.preventDefault();msg("assignmentmsg","Creating…");
 const due=$("duedate").value?new Date($("duedate").value).toISOString():null;
 const {error}=await sb.from("assignments").insert({group_id:$("admin_group").value,title:$("assignmenttitle").value.trim(),description:$("assignmentdesc").value.trim(),due_at:due,created_by:user.id});
 if(error)msg("assignmentmsg",error.message,true);else{msg("assignmentmsg","Assignment created.");e.target.reset();await loadData()}
};
$("reportassignment").onchange=loadReports;
$("runcheck").onclick=runSimilarityCheck;
$("account").innerHTML='<button class="primary" id="logout" style="display:none">Sign out</button>';
$("logout").onclick=async()=>{await sb.auth.signOut();location.reload()};

async function boot(){
 const {data:{session}}=await sb.auth.getSession();
 if(!session){$("auth").classList.remove("hidden");$("app").classList.add("hidden");$("logout").style.display="none";return}
 user=session.user;$("auth").classList.add("hidden");$("app").classList.remove("hidden");$("logout").style.display="inline-block";
 $("rolebadge").textContent=isAdmin()?"ADMIN":"STUDENT";$("admin").classList.toggle("hidden",!isAdmin());
 await sb.from("profiles").upsert({user_id:user.id,display_name:(user.user_metadata?.display_name||user.email?.split("@")[0]||"Student").slice(0,80)},{onConflict:"user_id"});
 await loadData();
}
async function loadData(){
 const gm=await sb.from("group_members").select("group_id").eq("user_id",user.id);
 if(gm.error){$("groups").textContent=gm.error.message;return}
 let ids=(gm.data||[]).map(x=>x.group_id);
 const gr=isAdmin()?await sb.from("groups").select("id,name,join_code").order("name"):(ids.length?await sb.from("groups").select("id,name,join_code").in("id",ids):{data:[],error:null});
 if(gr.error){$("groups").textContent=gr.error.message;return}
 groups=gr.data||[];if(isAdmin())ids=groups.map(g=>g.id);
 $("groups").innerHTML=groups.length?groups.map(g=>'<div class="item"><div><strong>'+esc(g.name)+'</strong><small>Code: '+esc(g.join_code)+'</small></div></div>').join(""):"No groups joined yet.";
 const ar=ids.length?await sb.from("assignments").select("id,group_id,title,description,due_at").in("group_id",ids).order("created_at",{ascending:false}):{data:[],error:null};
 if(ar.error){$("assignments").textContent=ar.error.message;return}
 assignments=ar.data||[];
 $("assignments").innerHTML=assignments.length?assignments.map(a=>'<div class="item"><div><strong>'+esc(a.title)+'</strong><small>'+esc(groups.find(g=>g.id===a.group_id)?.name||"Group")+' · '+esc(a.description||"")+(a.due_at?" · Due "+new Date(a.due_at).toLocaleString():"")+'</small></div><div><input type="file" id="file-'+a.id+'" accept=".pdf,.docx,.txt"><button class="primary" onclick="uploadSubmission(\''+a.id+'\')">Submit</button></div></div>').join(""):"No assignments available for your groups.";
 const su=await sb.from("submissions").select("id,assignment_id,original_name,status,submitted_at").eq("user_id",user.id).order("submitted_at",{ascending:false});
 if(su.error){$("mysubmissions").textContent=su.error.message;return}
 $("mysubmissions").innerHTML=(su.data||[]).length?su.data.map(s=>'<div class="item"><div><strong>'+esc(s.original_name)+'</strong><small>'+esc(assignments.find(a=>a.id===s.assignment_id)?.title||"Assignment")+' · '+esc(s.status)+' · '+new Date(s.submitted_at).toLocaleString()+'</small></div></div>').join(""):"You have not submitted any work yet.";
 if(isAdmin()){
  const ag=await sb.from("groups").select("id,name").order("name");
  $("admin_group").innerHTML=(ag.data||[]).map(g=>'<option value="'+g.id+'">'+esc(g.name)+'</option>').join("");
  $("reportassignment").innerHTML='<option value="">Choose assignment</option>'+assignments.map(a=>'<option value="'+a.id+'">'+esc(a.title)+'</option>').join("");
 }
}
async function uploadSubmission(id){
 const file=$("file-"+id).files[0];if(!file)return toast("Select a file first.");
 const ext=file.name.split(".").pop().toLowerCase();
 if(!["pdf","docx","txt"].includes(ext))return toast("Only PDF, DOCX, and TXT files are accepted.");
 if(file.size>15*1024*1024)return toast("File limit is 15 MB.");
 const path=user.id+"/"+id+"/"+crypto.randomUUID()+"."+ext;toast("Uploading…");
 const up=await sb.storage.from("peer-submissions").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});
 if(up.error)return toast(up.error.message);
 const ins=await sb.from("submissions").insert({assignment_id:id,user_id:user.id,storage_path:path,original_name:file.name});
 if(ins.error){await sb.storage.from("peer-submissions").remove([path]);return toast(ins.error.message)}
 toast("Submission uploaded.");await loadData();
}
function normalizeTokens(text){return text.toLowerCase().match(/[a-z0-9]+/g)||[]}
function makeShingles(tokens,size=5){const result=new Set();for(let i=0;i<=tokens.length-size;i++)result.add(tokens.slice(i,i+size).join(" "));return result}
function compareTexts(a,b){
 const ta=normalizeTokens(a),tb=normalizeTokens(b);if(ta.length<20||tb.length<20)return{score:0,excerpt:""};
 const sa=makeShingles(ta),sb2=makeShingles(tb);let common=0;const shared=[];
 for(const item of sa){if(sb2.has(item)){common++;if(shared.length<8)shared.push(item)}}
 const union=sa.size+sb2.size-common;
 return{score:union?Math.round(10000*common/union)/100:0,excerpt:shared.join(" … ").slice(0,600)};
}
async function extractText(blob,filename){
 const ext=filename.split(".").pop().toLowerCase();
 if(ext==="txt")return await blob.text();
 const buffer=await blob.arrayBuffer();
 if(ext==="docx"){
  if(!window.mammoth)throw new Error("DOCX reader did not load. Refresh and try again.");
  const result=await window.mammoth.extractRawText({arrayBuffer:buffer});return result.value||"";
 }
 if(ext==="pdf"){
  if(!window.pdfjsLib)throw new Error("PDF reader did not load. Refresh and try again.");
  const pdf=await window.pdfjsLib.getDocument({data:buffer}).promise;const pages=[];
  for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n);const content=await page.getTextContent();pages.push(content.items.map(item=>item.str).join(" "))}
  return pages.join("\n");
 }
 throw new Error("Unsupported file type: "+ext);
}
async function runSimilarityCheck(){
 if(!isAdmin())return msg("reportmsg","Admin access is required.",true);
 const assignmentId=$("reportassignment").value;if(!assignmentId)return msg("reportmsg","Choose an assignment first.",true);
 const button=$("runcheck"),oldLabel=button.textContent;button.disabled=true;button.textContent="Processing…";
 try{
  msg("reportmsg","Loading submissions…");
  const {data:rows,error}=await sb.from("submissions").select("id,user_id,storage_path,original_name,status").eq("assignment_id",assignmentId).order("submitted_at",{ascending:true});
  if(error)throw error;
  if(!rows||rows.length<2){msg("reportmsg","At least two submissions are required.");return}
  const MAX_FILES=60;
  if(rows.length>MAX_FILES){msg("reportmsg","This browser-based checker is limited to "+MAX_FILES+" submissions per assignment per run. This assignment has "+rows.length+".");return}
  const extracted=[],failures=[];
  for(let i=0;i<rows.length;i++){
   const row=rows[i];msg("reportmsg","Reading submission "+(i+1)+" of "+rows.length+": "+row.original_name);
   try{
    const {data:file,error:downloadError}=await sb.storage.from("peer-submissions").download(row.storage_path);
    if(downloadError)throw downloadError;
    const content=await extractText(file,row.original_name);
    if(normalizeTokens(content).length<20)failures.push(row.original_name+" (too little extractable text)");
    else extracted.push({...row,text:content});
   }catch(err){failures.push(row.original_name+" ("+(err.message||"could not read")+")")}
  }
  if(extracted.length<2){msg("reportmsg","Fewer than two readable submissions were found. Existing reports were left unchanged. "+failures.slice(0,3).join("; "),true);return}
  const comparisons=[],total=extracted.length*(extracted.length-1)/2;let done=0;
  for(let i=0;i<extracted.length;i++){
   for(let j=i+1;j<extracted.length;j++){
    const result=compareTexts(extracted[i].text,extracted[j].text);
    comparisons.push({assignment_id:assignmentId,pair_left:extracted[i].id,pair_right:extracted[j].id,score:result.score,matched_excerpt:result.excerpt,algorithm:"browser-token-shingle-jaccard-v1"});
    done++;
   }
   msg("reportmsg","Comparing submissions: "+done+" of "+total+" pairs…");
  }
  // Replace old reports only after extraction and comparison have completed.
  const del=await sb.from("similarity_reports").delete().eq("assignment_id",assignmentId);
  if(del.error)throw del.error;
  for(let start=0;start<comparisons.length;start+=100){
   const ins=await sb.from("similarity_reports").insert(comparisons.slice(start,start+100));
   if(ins.error)throw ins.error;
  }
  await loadReports();
  const skipped=failures.length?" "+failures.length+" file(s) could not be fully checked.":"";
  msg("reportmsg","Complete: "+comparisons.length+" pair comparisons from "+extracted.length+" readable submissions."+skipped+" Scores are indicators, not proof.");
 }catch(e){msg("reportmsg",e.message||"The similarity check failed.",true)}
 finally{button.disabled=false;button.textContent=oldLabel}
}
async function loadReports(){
 if(!isAdmin())return;
 const id=$("reportassignment").value;if(!id){$("reports").textContent="Choose an assignment to view reports.";return}
 const q=await sb.from("similarity_reports").select("id,pair_left,pair_right,score,matched_excerpt,algorithm,created_at").eq("assignment_id",id).order("score",{ascending:false});
 if(q.error){$("reports").textContent=q.error.message;return}
 if(!q.data?.length){$("reports").textContent="No reports yet. Run the whole-group check.";return}
 const sub=await sb.from("submissions").select("id,original_name,user_id").eq("assignment_id",id);
 if(sub.error){$("reports").textContent=sub.error.message;return}
 const pids=[...new Set((sub.data||[]).map(s=>s.user_id))];
 const profiles=pids.length?await sb.from("profiles").select("user_id,display_name").in("user_id",pids):{data:[]};
 const map=Object.fromEntries((sub.data||[]).map(s=>[s.id,s]));
 const names=Object.fromEntries((profiles.data||[]).map(p=>[p.user_id,p.display_name]));
 $("reports").innerHTML='<div class="reporttable"><table><thead><tr><th>Submission A</th><th>Submission B</th><th>Similarity</th><th>Matched text sample</th><th>Created</th></tr></thead><tbody>'+
 q.data.map(r=>{const a=map[r.pair_left]||{},b=map[r.pair_right]||{};return '<tr><td>'+esc(names[a.user_id]||"Student")+' · '+esc(a.original_name||"")+'</td><td>'+esc(names[b.user_id]||"Student")+' · '+esc(b.original_name||"")+'</td><td><b>'+Number(r.score).toFixed(1)+'%</b></td><td>'+esc((r.matched_excerpt||"").slice(0,220))+'</td><td>'+new Date(r.created_at).toLocaleString()+'</td></tr>'}).join("")+'</tbody></table></div>';
}
sb.auth.onAuthStateChange((_event,session)=>{
 if(session)boot();
 else{user=null;$("app").classList.add("hidden");$("auth").classList.remove("hidden");$("logout").style.display="none"}
});
boot();
