# Final architecture (locked — do not pivot)

Sports / news channel SaaS. No betting funnels. No more “temporary then rewrite.”

## End product

1. Telegram bot: plan → pay → connect channel → auto-format posts (tagline + delete draft)
2. Always-on Python API on a VPS (not a laptop terminal)
3. One cloud DB (Supabase) for all customers
4. Next.js admin on **Vercel** (UI only)
5. Razorpay + optional AI rewrite later (via API, not browser)

## Locked stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Bot + API | **Python FastAPI** | Hostinger VPS only. No Docker required. |
| Database | **Supabase Postgres — single `users` table** | Final. |
| Admin UI | **Next.js on Vercel** (GitHub deploy) | Calls FastAPI only. Never holds secret keys. |
| Domain / SSL (API) | `api.yourdomain.com` → VPS | Needed for Telegram webhook. |
| Payments (later) | Razorpay | Via FastAPI → same `users` row. |
| AI (later) | Via FastAPI | Keys on VPS `.env` only. |
| Telegram mode | polling → webhook after API domain | Same Python app. |

## What runs where

```
Admin browser                Telegram
     │                           │
     ▼                           ▼
 Vercel (Next.js admin)     api.yourdomain.com
     │                      (Nginx + FastAPI on Hostinger VPS)
     │                           │
     └──────────► FastAPI ◄──────┘
                     │
                     ▼
                Supabase cloud
```

**Hostinger VPS:** Python FastAPI + systemd + Nginx/SSL only.  
**Vercel:** Next.js admin.  
**Not on VPS:** Next.js, Docker, Supabase DB.

## Security rules (do not break)

- `TELEGRAM_BOT_TOKEN`, `SUPABASE_SECRET_KEY`, `ADMIN_API_TOKEN`, AI keys → **VPS `.env` only**
- On Vercel set only `API_BASE_URL=https://api.yourdomain.com` (server-side)
- Next.js browser must **never** use the Supabase secret key
- Admin operators live in Supabase `operators` (hashed passwords) — not in customer `users`
- Admin UI → username/password → FastAPI session → httpOnly cookie (30 days) → BFF → Supabase
- Never store plain-text passwords

## Build order

1. ✅ Bot + Supabase + UX
2. ✅ Next.js admin (`admin/`)
3. ▶ Hostinger VPS = Python API only (`deploy/HOSTINGER.md`)
4. ▶ Vercel = admin (GitHub)
5. Domain + SSL on API → webhook
6. Razorpay / AI later

## Explicit non-goals

- Do not rewrite bot in Node
- Do not require Docker
- Do not host Next.js on the VPS unless you later choose to
- Do not put secrets in `NEXT_PUBLIC_*`
