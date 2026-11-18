# Ind Protection (Telegram channel SaaS)

Sports / news / analysis only. No betting funnels.

**Locked architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)  
**Hostinger VPS steps:** [deploy/HOSTINGER.md](deploy/HOSTINGER.md)  
**Roadmap:** [ROADMAP.md](ROADMAP.md)

## Stack (final)

- **Python FastAPI** — bot + API (Hostinger VPS only — no Docker)  
- **Supabase** — one `users` table  
- **Next.js admin** — Vercel + GitHub (`admin/`)  
- Secrets stay on the VPS / login cookie — never in the browser

## Local run

```bash
cd /Users/chinmay/Developer/telegram
./start.sh
```

- Health: http://127.0.0.1:8000/health  
- Docs: http://127.0.0.1:8000/docs  
- Live: http://127.0.0.1:8000/live  

Copy `.env.example` → `.env` and fill secrets (never commit `.env`).

## Bot flow

1. `/start` → pick plan  
2. Send `@channel` or `t.me/...`  
3. Tap **I've paid** (stub until Razorpay)  
4. **Add me to channel** (all admin toggles ON) — auto-connects  
5. Post a short draft in the channel → tagline + delete draft  

## Admin UI (Next.js)

```bash
cd admin
cp .env.example .env.local   # API_BASE_URL=http://127.0.0.1:8000
npm install
npm run dev
```

Open http://127.0.0.1:3000 — sign in with `ADMIN_API_TOKEN` from root `.env`.

### Admin API (what the UI calls)

Header: `X-Admin-Token: <ADMIN_API_TOKEN>`

- `GET /admin/users` — customers  
- `GET /admin/channels` — channels  
- `DELETE /admin/channels/{chat_id}` — revoke + leave  

## Telegram modes

| Mode | When |
| --- | --- |
| `TELEGRAM_MODE=polling` | Default local + VPS before domain |
| `TELEGRAM_MODE=webhook` | After HTTPS domain on Hostinger |

## Production

- API: **deploy/HOSTINGER.md** (systemd + nginx + certbot, Python only)  
- Admin: **deploy/VERCEL.md** (GitHub → Vercel)  
- Architecture: **ARCHITECTURE.md**

## Security

- Keep bot token / Supabase secret / admin token / AI keys on the server only  
- If a token leaked in chat, revoke in BotFather / Supabase and update `.env`
