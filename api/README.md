# Similarity API

## Local start
Install `requirements.txt`, set the environment variables shown in `.env.example` in your shell, then run:

```bash
uvicorn main:app --reload --port 8000
```

Health check: `GET /health`
Admin similarity run: `POST /admin/run/{assignment_id}` with `Authorization: Bearer <Supabase user access token>`.

The service-role key is privileged. It must remain on the backend and must never be added to `config.js`, frontend code, commits, or chat messages. The API verifies the user session with Supabase Auth and requires trusted `app_metadata.role=admin` before processing. In production, configure `ALLOWED_ORIGINS` to the frontend's exact origin(s), not `*`.

Text extraction supports PDF, DOCX, and TXT. PDF scans with no selectable text will produce little or no comparison text; OCR is not integrated in this version.