# PeerSimilarity Checker

A private peer-wide coursework similarity checker. Students sign in, join a group using an admin-issued code, and upload their own work. Students cannot browse or download peers' submissions or see similarity results. Admins manage groups and assignments and run a full pairwise check for an assignment.

## Free architecture
- **GitHub Pages** hosts the static website.
- **Supabase Free** provides authentication, the database, and private file storage.
- Similarity processing runs in the admin's browser using PDF.js (PDF), Mammoth (DOCX), and browser text handling (TXT).
- No hosted Python API, Render service, server-side worker, or service-role key is used by the website.

## Repository files
- index.html, styles.css, app.js: browser app
- config.js: Supabase project URL and publishable key only
- supabase/schema.sql: reference schema/policies for a fresh project
- supabase/extra.sql: join-by-code function already installed on the connected project

## Connected Supabase
Project ref: jdbxvcbokjijwagmlmkd · Mumbai ap-south-1
Project URL: https://jdbxvcbokjijwagmlmkd.supabase.co

The schema, RLS policies, private peer-submissions bucket, and join-code function are already applied to the connected project. The browser config contains only the publishable key. Never put a service-role or secret key in this repository.

## Deploy with GitHub Pages
1. Open the repository on GitHub.
2. Go to Settings → Pages.
3. Under Build and deployment, choose Deploy from a branch.
4. Choose the default branch and folder / (root), then save.
5. Wait for GitHub Pages to publish the site. The URL will appear on the Pages settings screen.
6. In Supabase Dashboard → Authentication → URL Configuration, set the published site URL as the Site URL and add it to the Redirect URLs list.
7. Open the published site and create your account.

GitHub Pages is available for public repositories on GitHub Free. Supabase usage remains subject to Free plan quotas and project availability rules.

## Promote the admin account
1. Create your account on the website, verify the email, then sign in.
2. Open Supabase Dashboard → Authentication → Users → select your account.
3. Set App Metadata (not User Metadata) to {"role":"admin"}.
4. Sign out and sign back in to refresh the JWT claim.

Only trusted app_metadata.role=admin authorizes admin actions. Never allow a student to edit their own app metadata.

## How browser-side comparison works
1. The admin selects an assignment and starts a check.
2. Supabase RLS verifies the admin role before allowing access to all submission rows and private files.
3. The admin's browser downloads each file using their authenticated session and extracts text locally.
4. Text is normalized into tokens and compared as sets of 5-token shingles using Jaccard similarity.
5. Pairwise scores and short matched-text samples are written to the admin-only similarity_reports table.

The current browser limit is 60 submissions per assignment per run (up to 1,770 pair comparisons). Very large PDFs or groups can use substantial browser memory and time. PDF files must contain selectable text; scanned/image-only PDFs may yield little or no extractable text. Password-protected or damaged files may fail extraction. The admin's browser must remain open while processing.

Similarity scores are only an initial lexical signal. Paraphrasing, common boilerplate, equations, and short submissions can produce false negatives or positives. A score is not proof of copying and requires human review.

## Privacy and security
- The storage bucket is private; student storage paths start with their authenticated UUID.
- RLS limits students to their own submission rows and files. Admin access is based on trusted app_metadata.role, not editable user metadata.
- Similarity reports are admin-only.
- The public browser configuration contains only the Supabase publishable key. Never commit a service-role or secret key.
- The browser downloads peers' work only after Supabase verifies the admin's JWT against database and storage policies.

## Supported files and limits
- PDF, DOCX, and TXT
- Maximum upload size: 15 MB per file
- Maximum 60 submissions in one browser-based comparison run
