# CRT deploy — `api.chinmay.life` + Vercel `*.vercel.app`

Temporary (≈1 day) until company domain OTP works.  
**Main site `chinmay.life` stays untouched.** Only add subdomain **`api`**.

```
GitHub ──► Hostinger VPS ──► https://api.chinmay.life     (bot + API + Supabase keys)
       └─► Vercel ×3
             web/    → https://….vercel.app   (landing)
             portal/ → https://….vercel.app   (customer)
             admin/  → https://….vercel.app   (ops)
```

---

## Order (do not swap)

1. **DNS** for `api.chinmay.life`  
2. **Hostinger** API up + SSL + env  
3. **Vercel** three projects + env pointing at `https://api.chinmay.life`  
4. Paste real `*.vercel.app` URLs back into Hostinger `WEB_BASE_URL` / `PORTAL_BASE_URL` + Vercel `NEXT_PUBLIC_*` → redeploy  

---

## Step 1 — DNS (wherever `chinmay.life` is managed)

| Type | Name | Value |
| --- | --- | --- |
| **A** | `api` | your Hostinger **VPS public IP** |

(Or CNAME if Hostinger gives you a hostname — A to IP is usual.)

Wait until `dig +short api.chinmay.life` shows the VPS IP.

---

## Step 2 — Hostinger first

On the VPS (see `HOSTINGER.md` for full install):

```bash
cd /opt/ind-protection   # or your app path
git clone https://github.com/0xali3n/telegram.git .   # or git pull
npm install
cp .env.example .env && nano .env
```

### Hostinger `.env` (CRT)

```env
TELEGRAM_BOT_TOKEN=...
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...
ADMIN_API_TOKEN=...          # generate once; reuse on Vercel portal+admin
BFF_SHARED_SECRET=...        # openssl rand -hex 32 — same on Vercel web+portal
SESSION_SECRET=...

TELEGRAM_MODE=polling
PORT=8000

# After you create Vercel projects, set these to the real *.vercel.app URLs:
WEB_BASE_URL=https://REPLACE-web.vercel.app
PORTAL_BASE_URL=https://REPLACE-portal.vercel.app
```

Nginx `server_name` = **`api.chinmay.life`** (see `nginx.conf.example`), then:

```bash
sudo certbot --nginx -d api.chinmay.life
sudo systemctl enable --now ind-protection
curl -s https://api.chinmay.life/health
```

Must return `"ok": true`.  
Direct `/public/checkout/create` without secret must return **401**.

---

## Step 3 — Vercel (three projects)

Import **same** GitHub repo three times:

| Vercel project name (suggestion) | Root Directory | Use the URL Vercel gives you |
| --- | --- | --- |
| `tgp-web` | `web` | landing `*.vercel.app` |
| `tgp-portal` | `portal` | portal `*.vercel.app` |
| `tgp-admin` | `admin` | admin `*.vercel.app` |

### Env — all three

| Name | Value |
| --- | --- |
| `API_BASE_URL` | `https://api.chinmay.life` |

### Env — `web` only

| Name | Value |
| --- | --- |
| `BFF_SHARED_SECRET` | *same as Hostinger* |
| `NEXT_PUBLIC_PORTAL_URL` | `https://YOUR-portal.vercel.app` |
| `NEXT_PUBLIC_ADMIN_URL` | `https://YOUR-admin.vercel.app` (optional) |

### Env — `portal` only

| Name | Value |
| --- | --- |
| `BFF_SHARED_SECRET` | *same as Hostinger* |
| `ADMIN_API_TOKEN` | *same as Hostinger* |
| `SESSION_SECRET` | long random |
| `NEXT_PUBLIC_LANDING_URL` | `https://YOUR-web.vercel.app` |
| `NEXT_PUBLIC_PORTAL_URL` | `https://YOUR-portal.vercel.app` |

### Env — `admin` only

| Name | Value |
| --- | --- |
| `ADMIN_API_TOKEN` | *same as Hostinger* |
| `SESSION_SECRET` | long random |
| `NEXT_PUBLIC_LANDING_URL` | `https://YOUR-web.vercel.app` |
| `NEXT_PUBLIC_PORTAL_URL` | `https://YOUR-portal.vercel.app` |
| `NEXT_PUBLIC_ADMIN_URL` | `https://YOUR-admin.vercel.app` |

**Never** put Supabase or Telegram token on Vercel.

Deploy → open landing `*.vercel.app/register` → create a test order.

---

## Step 4 — Cross-link fix (2 minutes)

After you have the three Vercel URLs:

1. Hostinger `.env` → set `WEB_BASE_URL` + `PORTAL_BASE_URL` → `sudo systemctl restart ind-protection`  
2. Vercel → set all `NEXT_PUBLIC_*` → **Redeploy** each project  

Bot DMs / “open portal” links then point at the Vercel portal, not localhost.

---

## Later → company domain

1. Point `api.company…` at same VPS; new cert  
2. Change `API_BASE_URL` on all Vercel apps  
3. Attach custom domains on Vercel (or keep vercel.app)  
4. Update `WEB_BASE_URL` / `PORTAL_BASE_URL` / `NEXT_PUBLIC_*`  
5. Remove `api.chinmay.life` DNS when done  

No code rewrite required.
