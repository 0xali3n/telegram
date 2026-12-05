# Deploy order + env (Hostinger → Vercel)

**Do Hostinger first**, then Vercel. Frontends call the API; if Vercel goes live before the API has `BFF_SHARED_SECRET`, checkout/login return 401.

## 1) Hostinger (API + bot) — first

Upload/pull this repo on the VPS, install, set `.env`, restart the Node process (`PORT=8000` or your proxy → `api.`).

### Hostinger `.env` (required)

```
TELEGRAM_BOT_TOKEN=...
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...
ADMIN_API_TOKEN=long-random
BFF_SHARED_SECRET=long-random-same-as-vercel
SESSION_SECRET=long-random
WEB_BASE_URL=https://YOURDOMAIN.com
PORTAL_BASE_URL=https://portal.YOURDOMAIN.com
PORT=8000
```

Optional: `PAYMENT_*` fallbacks (live wallet prefers Supabase `payment_settings`).

Point DNS `api.YOURDOMAIN.com` → VPS. Confirm: `https://api.YOURDOMAIN.com/health`

## 2) Vercel — three projects (after API is up)

Same GitHub repo, **different Root Directory**.

| Project | Root Directory | Domain |
| --- | --- | --- |
| Landing | `web` | apex + `www` |
| Portal | `portal` | `portal.` |
| Admin | `admin` | `admin.` |

Push to `main` → Vercel auto-deploys each project.

### Env vars (Vercel dashboard → Settings → Environment Variables)

**All three (Production + Preview):**

| Name | Example | Notes |
| --- | --- | --- |
| `API_BASE_URL` | `https://api.YOURDOMAIN.com` | Server only — **not** `NEXT_PUBLIC_` |

**Landing (`web`) also:**

| Name | Example |
| --- | --- |
| `BFF_SHARED_SECRET` | *same value as Hostinger* |
| `NEXT_PUBLIC_PORTAL_URL` | `https://portal.YOURDOMAIN.com` |
| `NEXT_PUBLIC_ADMIN_URL` | `https://admin.YOURDOMAIN.com` (optional) |

Optional display-only: `NEXT_PUBLIC_PAYMENT_TRC20_ADDRESS`, `NEXT_PUBLIC_PAYMENT_NETWORK` (live wallet still from API).

**Portal also:**

| Name | Example |
| --- | --- |
| `BFF_SHARED_SECRET` | *same as Hostinger* |
| `ADMIN_API_TOKEN` | *same as Hostinger* |
| `SESSION_SECRET` | long random (cookie signing) |
| `NEXT_PUBLIC_LANDING_URL` | `https://YOURDOMAIN.com` |
| `NEXT_PUBLIC_PORTAL_URL` | `https://portal.YOURDOMAIN.com` |

**Admin also:**

| Name | Example |
| --- | --- |
| `ADMIN_API_TOKEN` | *same as Hostinger* |
| `SESSION_SECRET` | long random |
| `NEXT_PUBLIC_LANDING_URL` | `https://YOURDOMAIN.com` |
| `NEXT_PUBLIC_PORTAL_URL` | `https://portal.YOURDOMAIN.com` |
| `NEXT_PUBLIC_ADMIN_URL` | `https://admin.YOURDOMAIN.com` |

### Never on Vercel

- `SUPABASE_URL` / `SUPABASE_SECRET_KEY`
- `TELEGRAM_BOT_TOKEN`
- `OPENAI_API_KEY`

## 3) Quick checks

```bash
# Direct API public call without secret → 401
curl -s -X POST https://api.YOURDOMAIN.com/public/checkout/create \
  -H 'Content-Type: application/json' -d '{}'
# → {"ok":false,"error":"Unauthorized"}

# Landing checkout still works via site (BFF adds secret)
# Open https://YOURDOMAIN.com/register and create an order
```

## Local CRT

Put the **same** `BFF_SHARED_SECRET` in repo `.env`, `web/.env.local`, and `portal/.env.local`.
