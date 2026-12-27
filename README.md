# PeerSimilarity Checker

A private peer-wide coursework similarity checker. Students sign in, join a group using an admin-issued code, and upload their own work. Students cannot browse or download peers' submissions or see similarity results. Admins manage groups and assignments and run a full pairwise check for an assignment.

## Components in this repository
- `index.html`, `styles.css`, `app.js`: browser app
- `config.js`: Supabase public URL/key and API base URL (publishable key only)
- `api/main.py`: FastAPI similarity processor
- `api/requirements.txt`: pinned Python dependencies
- `render.yaml`: Render API blueprint
- `vercel.json`: static frontend security headers
- `supabase/schema.sql`: reference schema/policies for a fresh Supabase project
- `supabase/extra.sql`: join-by-code function already installed on the connected project

## Connected Supabase
Project ref: `jdbxvcbokjijwagmlmkd` · Mumbai `ap-south-1`
Project URL: `https://jdbxvcbokjijwagmlmkd.supabase.co`

The schema, RLS policies, private `peer-submissions` bucket, and join-code function have been applied and checked in the live project. The browser config contains only the publishable key. **Never put the service-role key in the frontend or commit it to GitHub.**

## Local frontend
Run a static server from repository root (VS Code Live Server works) and open `index.html`. Email verification behavior is controlled in Supabase Dashboard → Authentication → URL Configuration / Providers.

## Promote the admin account
1. Create your account on the website, verify the email, then sign in.
2. Supabase Dashboard → Authentication → Users → select your user.
3. Set **App Metadata** (not User Metadata) to `{"role":"admin"}`.
4. Sign out and sign back in to refresh the JWT claim.

Only trusted `app_metadata.role=admin` authorizes admin actions. Never allow a student to edit their own app metadata.

## Deploy API (required for running similarity checks)
1. Deploy the repository to Render using its Blueprint flow and `render.yaml`, or create a Python web service with root directory `api`, build `pip install -r requirements.txt`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`.
2. Set Render secrets/environment values:
   - `SUPABASE_URL=https://jdbxvcbokjijwagmlmkd.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = the project's service-role secret from Supabase API settings (secret field; never commit or share it)
   - `ALLOWED_ORIGINS` = your deployed frontend origin(s), comma-separated. Replace the wildcard in the blueprint before production.
3. Confirm the deployed API's `/health` endpoint returns `{"status":"ok"}`.
4. Put the deployed API base URL into `SIMILARITY_API_URL` in `config.js`, then commit the edit.
5. Host the repository root as a static website on Vercel or GitHub Pages. Supabase Auth redirect URLs must include the final frontend origin.

## Similarity method
The API extracts text from PDF, DOCX, and TXT. It normalizes tokens and compares sets of 5-token shingles using Jaccard similarity. It creates one score for every pair in the assignment. This is an initial lexical signal; paraphrasing, common boilerplate, equations, and short submissions can produce false negatives/positives. Similarity percentages are not proof of copying and require human review.

## Privacy and limits
- Bucket is private; student storage paths start with their authenticated UUID.
- RLS limits student database visibility to their own submission rows; similarity reports are admin-only.
- API checks the bearer session against Supabase Auth and verifies trusted app metadata before admin processing.
- Frontend file size cap: 15 MB. Accepted extensions: PDF, DOCX, TXT.
- API recomputes and replaces report rows when an admin reruns a check.
- Hosting, API secret configuration, final admin assignment, and email/redirect settings are deployment steps and have not been performed from this repository operation.
