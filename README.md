# Ind Protection (Telegram channel SaaS)

Sports / news / analysis only. No betting funnels.

**Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)  
**Hostinger VPS:** [deploy/HOSTINGER.md](deploy/HOSTINGER.md)  
**Admin on Vercel:** [deploy/VERCEL.md](deploy/VERCEL.md)  
**Roadmap:** [ROADMAP.md](ROADMAP.md)

## Stack

- **Node.js (Express + TypeScript)** — bot + API (Hostinger VPS — no Docker)
- **Supabase** — one `users` table + `operators`
- **Next.js admin** — Vercel (`admin/`)
- Secrets stay on the VPS / login cookie — never in the browser

## Local run

```bash
cd /Users/chinmay/Developer/telegram
cp .env.example .env   # fill secrets
npm install
./start.sh
# or: npm start
```

- Health: http://127.0.0.1:8000/health  
- Live: http://127.0.0.1:8000/live  

## Bot flow

1. `/start` → pick plan  
2. Send `@channel` or `t.me/...`  
3. Tap **I've paid** (stub until Razorpay)  
4. **Add me to channel** (Post + Delete ON) — auto-connects  
5. Post a short draft in the channel → tagline + delete draft  

## Admin UI (Next.js)

```bash
cd admin
cp .env.example .env.local   # API_BASE_URL=http://127.0.0.1:8000
npm install
npm run dev
```

Open http://127.0.0.1:3000 — sign in with operator `admin` / `admin` (from `supabase/operators.sql`).

### Admin API

Header: `Authorization: Bearer <session>` or machine `X-Admin-Token: <ADMIN_API_TOKEN>`

- `POST /admin/auth/login` — username/password → session  
- `GET /admin/users` — customers  
- `GET /admin/channels` — channels  
- `DELETE /admin/channels/{chat_id}` — revoke + leave  

Create another operator:

```bash
npm run create-operator -- alice secretpass
```

## Telegram modes

| Mode | When |
| --- | --- |
| `TELEGRAM_MODE=polling` | Default local + VPS before domain |
| `TELEGRAM_MODE=webhook` | After HTTPS domain on Hostinger |

## Production

- API: **deploy/HOSTINGER.md** (systemd + nginx + certbot, Node only)
- Admin: **deploy/VERCEL.md** (GitHub → Vercel)

## Security

- Keep bot token / Supabase secret / admin token / AI keys on the server only  
- If a token leaked, revoke in BotFather / Supabase and update `.env`
