# PeerSimilarity Checker

A private peer-wide coursework similarity checker. Students sign in, join a group using an admin-issued code, upload their own work, run a similarity check, and see a report for their own submission. Admins manage groups and assignments and can review all generated reports.

## Free architecture
- **GitHub Pages** hosts the static website.
- **Supabase Free** provides authentication, the database, private file storage, and the Edge Function.
- The browser extracts text only from the signed-in student's own file using PDF.js (PDF), Mammoth (DOCX), or browser text handling (TXT).
- The extracted text is sent to the authenticated `peer-similarity` Edge Function. The function verifies the user's session and submission ownership, stores extracted text in a protected table, and compares it server-side with other processed submissions for the same assignment.
- Students never download or receive another student's original file or extracted text. The server returns only the peer's display name, submitted filename, and similarity percentage for the student's own report.
- No Render/Vercel worker or service-role key is used in browser code.

## Processing workflow
1. A student uploads a PDF, DOCX, or TXT file (maximum 15 MB).
2. The student selects **Run / refresh check** beside their submission.
3. The browser extracts text from that student's own file and sends it with the submission ID to the Edge Function.
4. The function verifies the JWT with Supabase Auth, checks that the submission belongs to the caller and that they belong to the assignment's group, then stores the extracted text in `peer_submission_texts`.
5. The function compares the new text with other processed submissions for the same assignment using 5-token shingle Jaccard similarity.
6. The student sees only the comparisons involving their own submission. They can use **View report** later to retrieve it again.
7. Admins can select an assignment to review all generated pairwise reports.

**Important:** Each student needs to run their check at least once. Until another student processes their submission, it is not included in comparisons. The report displays how many submissions have been checked and how many are still pending.

## Free-tier safety limits
- Maximum 30 submissions per assignment.
- Maximum 120,000 extracted characters per submission.
- Maximum upload size 15 MB.
- PDF files must contain selectable text; scanned/image-only PDFs may not produce extractable text.
- Password-protected or damaged files may fail extraction.
- Supabase Edge Functions have platform execution and resource limits. Large groups or very long documents may need smaller assignment groups.
- Supabase Free quotas and project availability rules apply.

## Repository files
- `index.html`, `styles.css`, `app.js`: browser app
- `config.js`: Supabase project URL and publishable key only
- `supabase/functions/peer-similarity/index.ts`: server-side similarity function
- `supabase/migrations/`: protected extracted-text table migration
- `supabase/schema.sql`: base schema and policies
- `supabase/extra.sql`: join-by-code function

## Connected Supabase
Project ref: `jdbxvcbokjijwagmlmkd` · Mumbai `ap-south-1`
Project URL: https://jdbxvcbokjijwagmlmkd.supabase.co

The base schema, RLS policies, private `peer-submissions` bucket, and join-code function are already applied to the connected project. The protected `peer_submission_texts` table and Edge Function are also deployed. The browser config contains only the publishable key.

## Deploy with GitHub Pages
1. Open the repository on GitHub.
2. Go to **Settings → Pages**.
3. Under Build and deployment, choose **Deploy from a branch**.
4. Choose branch `main` and folder `/ (root)`, then save.
5. Wait for GitHub Pages to publish the site. The URL appears on the Pages settings screen.
6. In Supabase Dashboard → Authentication → URL Configuration, set the published site URL as the Site URL and add it to the Redirect URLs list.
7. Open the published site and create your account.

## Promote the admin account
1. Create your account on the website, verify the email, then sign in.
2. Open Supabase Dashboard → Authentication → Users → select your account.
3. Set **App Metadata** (not User Metadata) to `{"role":"admin"}`.
4. Sign out and sign back in to refresh the role claim.

Only trusted `app_metadata.role=admin` authorizes admin actions. Never allow a student to edit their own app metadata.

## Similarity method and interpretation
The checker normalizes extracted text into lowercase alphanumeric tokens, creates sets of 5-token shingles, and calculates Jaccard similarity. It is a lexical screening method: common templates, equations, and standard instructions can raise scores, while paraphrasing can lower them. A percentage is not proof of copying and requires human review. Matched text excerpts are not exposed in student reports.

## Privacy and security
- The storage bucket is private; students can download only their own original files.
- The Edge Function independently verifies the caller's Supabase session and checks submission ownership and group membership.
- Extracted text is stored in `public.peer_submission_texts`, with RLS enabled and all table privileges revoked from `anon` and `authenticated`. Only the server's service-role client can access it.
- The Edge Function never returns original file contents, extracted text, or storage paths.
- The `similarity_reports` table remains admin-only through RLS. Students receive their own report through the authenticated Edge Function.
- The public browser configuration contains only the publishable key. Never put a service-role or secret key in this repository.

## Existing submissions
Submissions uploaded before this server-side workflow was deployed are still available. Each owner must select **Run / refresh check** once to extract and register their text for comparison. The original files are not automatically downloaded by the server.

## Deploying function changes
The deployed function source is in `supabase/functions/peer-similarity/index.ts`. Redeploy it through the Supabase CLI or Dashboard after changing the source. Keep all secret keys in Supabase's managed function environment; never add them to GitHub.
