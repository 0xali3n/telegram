# Deploy Next.js apps on Vercel (from GitHub)

Three separate Vercel projects — one folder each. Same GitHub repo, **different Root Directory** so routes never collide.

| App | Root Directory | Suggested subdomain |
| --- | --- | --- |
| Landing / checkout | `web` | `www` / apex |
| Customer portal | `portal` | `portal.` |
| Admin | `admin` | `admin.` |

Bot/API stays on **Hostinger** (`api.`). Never put `TELEGRAM_BOT_TOKEN` or Supabase **secret** keys on Vercel.

## GitHub

1. Push this monorepo to GitHub.
2. Each Vercel project → Import repo → set **Root Directory** as above.

## Env vars (per project)

### All three (server)

- `API_BASE_URL` = `https://api.YOURDOMAIN.com`

### Public cross-links (so nav never hits the wrong app)

| Project | Vars |
| --- | --- |
| `web` | `NEXT_PUBLIC_PORTAL_URL=https://portal.YOURDOMAIN.com` · `NEXT_PUBLIC_ADMIN_URL` optional |
| `portal` | `NEXT_PUBLIC_LANDING_URL=https://YOURDOMAIN.com` · `NEXT_PUBLIC_PORTAL_URL=https://portal.YOURDOMAIN.com` |
| `admin` | `NEXT_PUBLIC_LANDING_URL=https://YOURDOMAIN.com` · `NEXT_PUBLIC_PORTAL_URL=https://portal.YOURDOMAIN.com` · `NEXT_PUBLIC_ADMIN_URL=https://admin.YOURDOMAIN.com` |

Portal/web may also need `SUPABASE_URL` + **service** key only if those routes use Supabase server-side (never `NEXT_PUBLIC_` for secrets).

## Custom domains in Vercel

- Apex + `www` → project **web**
- `portal.YOURDOMAIN.com` → project **portal**
- `admin.YOURDOMAIN.com` → project **admin**

DNS: add records Vercel shows (usually CNAME to `cname.vercel-dns.com`).

## Do not

- Deploy the repo root as one Vercel app (would mix apps / break builds)
- Put Next.js on the Hostinger VPS
- Share one Vercel URL for admin + portal (path collisions / cookie mess)
