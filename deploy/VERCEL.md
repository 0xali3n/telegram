# Vercel envs (after Hostinger `api.chinmay.life` is healthy)

**Hostinger first** — see `CRT-chinmay-life.md`.

Three Vercel projects, same GitHub repo, different **Root Directory**: `web` | `portal` | `admin`.  
CRT domains = whatever `*.vercel.app` Vercel assigns (no custom domain needed yet).

## All three

| Name | Value |
| --- | --- |
| `API_BASE_URL` | `https://api.chinmay.life` |

## `web`

| Name | Value |
| --- | --- |
| `BFF_SHARED_SECRET` | same as Hostinger |
| `NEXT_PUBLIC_PORTAL_URL` | `https://…-portal….vercel.app` |
| `NEXT_PUBLIC_ADMIN_URL` | optional admin `*.vercel.app` |

## `portal`

| Name | Value |
| --- | --- |
| `BFF_SHARED_SECRET` | same as Hostinger |
| `ADMIN_API_TOKEN` | same as Hostinger |
| `SESSION_SECRET` | long random |
| `NEXT_PUBLIC_LANDING_URL` | web `*.vercel.app` |
| `NEXT_PUBLIC_PORTAL_URL` | portal `*.vercel.app` |

## `admin`

| Name | Value |
| --- | --- |
| `ADMIN_API_TOKEN` | same as Hostinger |
| `SESSION_SECRET` | long random |
| `NEXT_PUBLIC_LANDING_URL` | web `*.vercel.app` |
| `NEXT_PUBLIC_PORTAL_URL` | portal `*.vercel.app` |
| `NEXT_PUBLIC_ADMIN_URL` | admin `*.vercel.app` |

### Never on Vercel

`SUPABASE_*` · `TELEGRAM_BOT_TOKEN` · `OPENAI_API_KEY`
