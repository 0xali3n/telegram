# Final architecture (locked — do not pivot)

Sports / news channel SaaS. No betting funnels. No more “temporary then rewrite.”

## End product

1. Telegram bot: plan → pay → connect channel → auto-format posts (tagline + delete draft)
2. Always-on API on a VPS (not a laptop terminal)
3. One cloud DB (Supabase) for all customers
4. Next.js admin / site later (UI only)
5. Razorpay + optional AI rewrite later (via API, not browser)

## Locked stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Bot + API | **Python FastAPI** | Keep. Do not rewrite to Node. |
| Database | **Supabase Postgres — single `users` table** | Final. No SQLite. No extra tables unless product truly needs them. |
| Host | **Hostinger VPS** (root) | Always-on. Not shared PHP hosting. |
| Domain / SSL | Your domain + Let’s Encrypt / Hostinger SSL | Needed for Telegram webhook. |
| Admin UI (later) | **Next.js** | Calls FastAPI only. Never holds secret keys. |
| Payments (later) | Razorpay | Writes into same `users` row. |
| AI (later) | OpenAI/etc via FastAPI | Keys stay on server. |
| Telegram mode | Long-poll now → **webhook after domain** | Same Python app; env switch. |

## What runs where

```
Internet / Telegram / Admin browser
              │
              ▼
     yourdomain.com  (Nginx + HTTPS on Hostinger VPS)
              │
     ┌────────┴────────┐
     ▼                 ▼
  Next.js           FastAPI (Python)
  (admin UI)        bot · webhook/poll · /admin · AI proxy
                       │
                       ▼
                  Supabase cloud
                  (public.users)
```

**On Hostinger VPS:** FastAPI, Next.js (later), Nginx, SSL, systemd/Docker.  
**Not on VPS:** Supabase DB (stays Supabase), Telegram, AI providers.

## Security rules (do not break)

- `TELEGRAM_BOT_TOKEN`, `SUPABASE_SECRET_KEY`, `ADMIN_API_TOKEN`, AI keys → **server `.env` only**
- Next.js browser must **never** use the Supabase secret key
- Admin UI → `Authorization` / `X-Admin-Token` → FastAPI → Supabase
- Prefer webhook `secret_token` header when webhook is enabled

## Single table: `public.users`

One row = one customer: identity, plan, payment, primary channel + `channels` JSONB for multi-channel plans.

Schema: `supabase/schema.sql`  
Migrate old 4-table layout: `supabase/migrate_to_one_table.sql`

## Modes

| Env | Behavior |
| --- | --- |
| `TELEGRAM_MODE=polling` (default) | `getUpdates` long-poll. Good for local + VPS before domain. |
| `TELEGRAM_MODE=webhook` | Telegram POSTs to `https://domain/telegram/webhook`. Needs HTTPS domain. |

## Build order (only this)

1. ✅ Bot + Supabase + access gate + UX (done locally)
2. ✅ Next.js admin → FastAPI (`admin/` app)
3. ▶ Deploy FastAPI + admin to Hostinger VPS (24/7)
4. Point domain + SSL
5. Flip `TELEGRAM_MODE=webhook`
6. Razorpay
7. Optional AI rewrite endpoint

## Explicit non-goals

- Do not rewrite bot in Node “for the website”
- Do not move DB off Supabase onto the VPS
- Do not put secret keys in `NEXT_PUBLIC_*`
- Do not use Cursor/laptop as production host
