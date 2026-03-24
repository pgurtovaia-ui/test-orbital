- The current logic has some flaws. Although there is a 25 MB upload size limit, the full extracted text of each document is passed to the LLM context without any truncation or token management. This may pollute the context with excessively long content. Alternatively, we can store a short summary of the documents and include the full document text only if needed.

- No mobile version so far.

- It would be good to have a more robust way to store and evaluate documents. For example, if multiple users upload the same document, we could decode it only once.

- There is no auth layer (check the above security audit for potential risks)

- It would be good to allow using better models, ideally guessing the best use case or allowing users to choose.

- Probably more attention should be paid to parsing. Documents might not be very well scanned, so ensuring the proper parsing quality is key. Two-phase processing might be a good idea.

- The ability to share the chat with other users would be good, when the auth layer is implemented.

- The token limit usage would be good to track and put some warning when the limit is close.

---

## Security Audit Findings

### Critical

- **Exposed API key in `.env`** — The Anthropic API key (`sk-ant-api03-...`) is present in plaintext in the `.env` file. Although `.gitignore` lists `.env`, the file already exists on disk with world-readable permissions (644). The key must be rotated immediately and the file removed from any git history if it was ever committed.

- **Hardcoded database credentials in multiple files** — The username/password `orbital`/`orbital` appear in `docker-compose.yml` (lines 5–7, 32), `alembic.ini` (line 3), and as a default in `backend/src/takehome/config.py` (line 9). These should be sourced exclusively from environment variables with no defaults, and strong random passwords should be used per environment.

### High

- **No authentication or authorization** — All API endpoints (`/api/conversations`, `/api/documents`, `/api/messages`) are completely unauthenticated. Any client can list, read, create, and delete any conversation or document. User authentication (JWT/OAuth2) and per-resource ownership checks are needed.

- **Overly permissive CORS** — `backend/src/takehome/web/app.py` (lines 29–35) sets `allow_origins=["*"]` combined with `allow_credentials=True`. This allows any website to make cross-origin requests to the API, enabling CSRF-style attacks. Origins should be restricted to known frontends.

- **Path traversal risk in file download** — `backend/src/takehome/web/routers/documents.py` (lines 78–95) serves files using `document.file_path` from the database without verifying the resolved path is within the uploads directory. A path canonicalization check (`Path.resolve()` + prefix check) should be added.

- **Path traversal risk in file upload** — `backend/src/takehome/services/document.py` (lines 43–53) uses the original filename (which could contain `../`) when constructing the save path. Although a UUID is prepended, the filename should be sanitized to remove path separators.

- **Database port exposed to host** — `docker-compose.yml` (lines 8–9) maps `5432:5432`, making PostgreSQL accessible from the host and potentially the network. The database should only be reachable via Docker's internal network.

- **Containers run as root** — Neither `backend/Dockerfile` nor `frontend/Dockerfile` includes a `USER` directive. A container escape or application vulnerability would grant root-level access. A non-root user should be created and used.

- **Debug/reload mode in container config** — `docker-compose.yml` (line 36) and `backend/Dockerfile` (line 27) use `--reload`, which is development-only. Separate dev and production configurations are needed.

### Medium

- **No rate limiting** — Upload and message endpoints have no per-IP or global rate limits. An attacker can exhaust storage with repeated uploads or drive up Anthropic API costs by spamming messages. A middleware like `slowapi` should be added.

- **No input length limits on user messages** — `MessageCreate` in `backend/src/takehome/web/routers/messages.py` accepts arbitrarily long `content` strings. A max length (e.g., 10,000 chars) should be enforced.

- **Verbose error messages leak internals** — `backend/src/takehome/web/routers/documents.py` (lines 59–60) passes `str(e)` directly to the HTTP response. The frontend (`frontend/src/lib/api.ts`, lines 12–13) also renders full server error text. Generic messages should be returned to clients.

- **Missing security headers** — The API does not set `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`, or `Content-Security-Policy`. These should be added via middleware.

- **`.env.example` contains real-looking defaults** — `POSTGRES_PASSWORD=orbital` in the example file encourages copy-paste without changing credentials. Placeholder values like `your_secure_password_here` should be used instead.

- **No container security options** — The `docker-compose.yml` services lack `security_opt: [no-new-privileges:true]` and `cap_drop: [ALL]`, giving containers more privileges than necessary.

### Low

- **Client-side-only file type validation** — `frontend/src/components/ChatInput.tsx` and `DocumentUpload.tsx` rely on HTML `accept=".pdf"` and `file.type` checks, which are trivially bypassed. Backend validation (already partially present via PyMuPDF) is the real gate, but the frontend check gives a false sense of security.

- **npm dependency vulnerability** — `npm audit` reports a HIGH-severity path traversal issue in Rollup 4.0.0–4.58.0 (GHSA-mw96-cpmx-2vgc). Running `npm audit fix` should resolve it.

- **No Content Security Policy on frontend** — `frontend/index.html` lacks a CSP `<meta>` tag, leaving the app more exposed to XSS if a vulnerability is introduced.

---

## Privacy & GDPR Compliance Audit Findings

### Critical

- **No consent mechanism (GDPR Art. 6, 7)** — The application collects user messages, uploaded documents, and extracted text without any consent flow, privacy policy, or terms of service. Users are never informed about what data is collected, how it is processed, or that it is sent to a third-party API. A consent gate and privacy notice must be presented before any data collection begins.

- **Undisclosed data sharing with Anthropic (GDPR Art. 13, 14, 28)** — Full document text, user messages, and conversation history are sent to Anthropic's API (`backend/src/takehome/services/llm.py`, lines 59–87) with no user disclosure and no Data Processing Agreement (DPA) in place. Users uploading legal, financial, or medical documents have no idea their content leaves the system. A DPA must be executed with Anthropic and users must be clearly informed before data is transmitted.

- **Cross-border data transfer without safeguards (GDPR Art. 44–49)** — Data is sent to Anthropic (US-based) without Standard Contractual Clauses, adequacy decisions, or a Transfer Impact Assessment. If EU residents use the application, this is a direct violation of GDPR Chapter V.

- **No privacy policy (GDPR Art. 13, 14)** — There is no privacy policy anywhere in the application — no link in the UI, no document served by the backend. GDPR requires disclosure of: identity of the controller, processing purposes, legal basis, recipients, retention periods, data subject rights, and right to lodge complaints.

### High

- **Incomplete right to erasure (GDPR Art. 17)** — When a conversation is deleted (`backend/src/takehome/services/conversation.py`, lines 54–63), database records cascade-delete but **uploaded PDF files remain on disk indefinitely**. No code exists to remove files from the `uploads/` directory. This means a user cannot fully exercise their right to be forgotten. File deletion must be added to the conversation deletion flow.

- **No right to data portability (GDPR Art. 20)** — There is no endpoint or UI to export user data in a machine-readable format. Users cannot retrieve their conversations, messages, or uploaded documents for transfer to another service. An `/api/export` endpoint returning JSON (or similar) is needed.

- **No right of access UI (GDPR Art. 15)** — Users have no way to view what personal data the system holds about them. There is no "My Data" page, no data summary endpoint, and no way to request a copy of stored data.

- **No breach detection or incident response (GDPR Art. 33, 34)** — There is no audit logging of data access, no monitoring for unauthorized access patterns, and no documented incident response procedure. GDPR requires notification to authorities within 72 hours and to affected individuals without undue delay.

- **PII in extracted document text sent to LLM without redaction (GDPR Art. 5(1)(c))** — Full PDF text is extracted (`backend/src/takehome/services/document.py`, lines 58–80) and stored verbatim, then forwarded to Anthropic. Documents like loan applications, resumes, or medical records may contain SSNs, addresses, financial data, and other PII. No PII detection or redaction is performed before storage or transmission. At minimum, users should be warned; ideally, a PII scanner (e.g., Presidio) should flag or redact sensitive entities.

- **No encryption at rest (GDPR Art. 25, 32)** — Sensitive columns (`extracted_text`, `content`) are stored as plaintext in PostgreSQL. Database credentials are weak (`orbital`/`orbital`). If the database is compromised, all user data is immediately readable. Column-level encryption or full-disk encryption should be used for sensitive data.

### Medium

- **No data retention policy (GDPR Art. 5(1)(e))** — Conversations, messages, documents, and extracted text are retained indefinitely with no TTL or automatic cleanup. GDPR requires data to be kept "no longer than necessary." A retention policy (e.g., 90 days after last activity) with automated cleanup should be implemented.

- **PII may leak into logs (GDPR Art. 5(1)(f))** — Structlog calls in `backend/src/takehome/services/document.py` (lines 55, 75) log the original filename, which may contain PII (e.g., `Sarah_Johnson_Medical_Records.pdf`). Filenames should be replaced with document IDs in log output.

- **No age verification (GDPR Art. 8)** — There is no age gate or terms stating the service is for users 16+ (or 13+ in some jurisdictions). If children use the application, enhanced protections and parental consent are required.

- **Undisclosed automated decision-making (GDPR Art. 22)** — The LLM automatically generates conversation titles (`backend/src/takehome/services/llm.py`, lines 32–42) and responses without disclosing that processing is automated. Users should be informed that AI generates responses and given the option to opt out of automatic title generation.

- **No referrer policy** — The frontend does not set a `Referrer-Policy` header, meaning conversation and document IDs in URLs could leak to external sites via the Referer header. Setting `Referrer-Policy: strict-origin-when-cross-origin` (or `no-referrer`) would prevent this.

### Low

- **No secure file deletion** — Even if file deletion is implemented, standard `os.remove()` only unlinks the file; data remains on disk until overwritten. For documents containing sensitive PII, cryptographic erasure (encrypt files at rest, destroy the key on deletion) or overwrite-before-delete should be considered.

- **Conversation/document IDs in URLs** — UUIDs in API paths (`/api/conversations/{id}`) are not PII by themselves, but if correlated with other data they could identify users. This is low risk given UUIDs are random, but worth noting for defense-in-depth.
