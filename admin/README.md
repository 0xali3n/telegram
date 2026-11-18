# Ind Protection Admin (Next.js)

Operator console. Talks only to FastAPI — **never** to Supabase with a secret key.

## Local

```bash
# terminal 1 — Python API
cd .. && ./start.sh

# terminal 2 — admin
cp .env.example .env.local
npm install
npm run dev
```

Open http://127.0.0.1:3000 — sign in with **username/password**.

### One-time: create operator

1. Run `supabase/operators.sql` in Supabase SQL Editor  
2. Create login:

```bash
cd ..
.venv/bin/python scripts/create_operator.py yourname
```

Session cookie lasts **30 days**.

## Production (recommended)

Host this app on **Vercel via GitHub** — see `../deploy/VERCEL.md`.  
Python API stays on Hostinger VPS — see `../deploy/HOSTINGER.md`.

Vercel env: `API_BASE_URL=https://api.yourdomain.com`

## Pages

- `/login` — httpOnly cookie auth
- `/dashboard` — runtime + counts
- `/users` — customers
- `/channels` — revoke
