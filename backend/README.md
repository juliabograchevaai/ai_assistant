# Family Assistant Backend

Node.js backend for AI analysis and translation.

## Endpoints

- `GET /health`
- `POST /v1/translate`
- `POST /v1/analyze`
- `GET /v1/records?phone=+15551234567`
- `POST /v1/profile/upsert`
- `GET /webhook` (WhatsApp verification)
- `POST /webhook` (WhatsApp incoming messages)

## Run

1. Copy `.env.example` to `.env`.
2. Set `OPENAI_API_KEY`.
3. For WhatsApp integration, also set:
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_VERIFY_TOKEN`
   - optional: `WHATSAPP_APP_SECRET`
3. Start server:

```bash
cd "/Users/julia/Documents/New project/backend"
export $(grep -v '^#' .env | xargs)
npm run start
```

Server runs on `http://localhost:8787` by default.

## Deploy to Render (free static URL)

Use this repo blueprint file: `/Users/julia/Documents/New project/render.yaml`.

1. Push repo to GitHub.
2. In Render: `New` -> `Blueprint`.
3. Select this repo and apply `render.yaml`.
4. In Render service settings, fill required env vars:
   - `OPENAI_API_KEY`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_VERIFY_TOKEN`
   - optional: `WHATSAPP_APP_SECRET`
5. Wait for deploy. Your static URL will be:
   - `https://<service-name>.onrender.com`
6. Verify health:
   - `GET https://<service-name>.onrender.com/health`
7. Update Meta webhook:
   - Callback URL: `https://<service-name>.onrender.com/webhook`
   - Verify token: same as `WHATSAPP_VERIFY_TOKEN`
   - Subscribe field: `messages`

Notes:
- Render free tier may sleep. First request can be slower (cold start).
- After switching Meta webhook to Render URL, local tunnels are no longer needed for production flow.

## Deploy to Vercel (no GitHub required)

This backend is now Vercel-compatible via:
- `/Users/julia/Documents/New project/backend/api/index.mjs`
- `/Users/julia/Documents/New project/backend/vercel.json`

### Option A: deploy directly from local folder (recommended for your setup)

1. Install Vercel CLI (once):
```bash
npm i -g vercel
```
2. Login:
```bash
vercel login
```
3. Deploy backend folder:
```bash
cd "/Users/julia/Documents/New project/backend"
vercel --prod
```
4. In Vercel dashboard, set env vars for the project:
   - `OPENAI_API_KEY`
   - `WHATSAPP_ACCESS_TOKEN`
   - `WHATSAPP_PHONE_NUMBER_ID`
   - `WHATSAPP_VERIFY_TOKEN`
   - optional: `WHATSAPP_APP_SECRET`
   - optional: `WHATSAPP_DEFAULT_LANGUAGE`
5. Redeploy:
```bash
vercel --prod
```
6. Verify:
```bash
curl -s https://<your-vercel-domain>/health
```

### Option B: Vercel + GitHub

If you later connect a repo, you can import it in Vercel and keep auto-deploys on push.

## WhatsApp flow

1. Configure webhook in Meta App:
   - Callback URL: `https://<your-public-host>/webhook`
   - Verify token: must match `WHATSAPP_VERIFY_TOKEN`
2. Subscribe to `messages` webhook field.
3. Parent sends text or forwarded block to your WhatsApp business number.
4. Backend receives event on `POST /webhook`, runs `/v1/analyze` logic internally, sends summary reply to parent, and stores the digest by sender phone.
5. Language defaults to `WHATSAPP_DEFAULT_LANGUAGE` (`Russian` if unset). Parent can send `/lang en`, `/lang ru`, `/lang he` inline.

## Phone-linked records

- If iOS app calls `POST /v1/analyze` with `ownerPhone`, backend also stores that digest.
- WhatsApp webhook digests are stored with sender phone automatically.
- If iOS app calls `POST /v1/profile/upsert`, backend stores preferred language per phone.
- WhatsApp replies resolve language by: `/lang` command -> phone profile language -> backend default language.
- iOS client can fetch combined history via `GET /v1/records?phone=<normalized phone>`.
- Storage is local JSON file: `backend/data/records.json` (MVP only).

## Test

```bash
curl -s http://localhost:8787/health | jq
curl -s -X POST http://localhost:8787/v1/translate \
  -H "Content-Type: application/json" \
  --data @examples/translate.json | jq
curl -s -X POST http://localhost:8787/v1/analyze \
  -H "Content-Type: application/json" \
  --data @examples/analyze.json | jq
```

## Notes

- This service keeps OpenAI keys on backend side (not in iOS app).
- No DB yet; stateless API.
- Add authentication/rate limits before production use.
- For production webhook security, set `WHATSAPP_APP_SECRET` so incoming signatures are validated.
