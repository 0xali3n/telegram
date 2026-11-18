# Ind Protection Admin (Next.js)

Operator console. Talks only to FastAPI — **never** to Supabase with a secret key.

## Run locally

1. Bot API must be up: `cd .. && ./start.sh`
2. Copy env: `cp .env.example .env.local` (already points at `http://127.0.0.1:8000`)
3. Start admin:

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000  
Sign in with `ADMIN_API_TOKEN` from the bot `.env`.

## Pages

- `/login` — httpOnly cookie auth
- `/dashboard` — runtime + counts
- `/users` — customers from `GET /admin/users`
- `/channels` — revoke via `DELETE /admin/channels/{chat_id}`

## Security

- Browser → Next BFF → FastAPI (`X-Admin-Token`) → Supabase  
- Token stored in httpOnly cookie `ip_admin_token`  
- Do not add `NEXT_PUBLIC_ADMIN_API_TOKEN` or Supabase secret keys here
