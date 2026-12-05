# Hostinger VPS — Node API only

No Docker. No Next.js on the VPS.  
Admin UI goes to **Vercel** (GitHub). This server only runs the Node API + bot.

## What you need

- Hostinger VPS (Ubuntu 22.04/24.04, root)
- Domain A record for API — **CRT:** `api.chinmay.life` → VPS IP (see `CRT-chinmay-life.md`)
- Repo + `.env` secrets on the server
- Node.js 20+ (`node -v`)

## 1. Packages

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx git curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

## 2. App

```bash
sudo mkdir -p /opt/ind-protection
sudo chown $USER:$USER /opt/ind-protection
cd /opt/ind-protection
git clone YOUR_REPO_URL .
# or scp/rsync the project (you can omit uploading admin/ if you want)

npm install
cp .env.example .env
nano .env
```

Required `.env`:

```
TELEGRAM_BOT_TOKEN=...
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...
ADMIN_API_TOKEN=...
TELEGRAM_MODE=polling
# After SSL:
# TELEGRAM_MODE=webhook
# WEBHOOK_URL=https://api.yourdomain.com/telegram/webhook
# WEBHOOK_SECRET=long-random
```

## 3. systemd (always-on)

```bash
sudo cp deploy/ind-protection.service /etc/systemd/system/
# If app user is not www-data, edit User=/Group= in the unit first
sudo systemctl daemon-reload
sudo systemctl enable --now ind-protection
sudo systemctl status ind-protection
curl http://127.0.0.1:8000/health
```

Logs: `journalctl -u ind-protection -f`

## 4. Nginx + SSL (API domain only)

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/ind-protection
sudo nano /etc/nginx/sites-available/ind-protection   # CRT: api.chinmay.life
sudo ln -sf /etc/nginx/sites-available/ind-protection /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.chinmay.life
```

Also set on the VPS `.env`:

```
BFF_SHARED_SECRET=...   # openssl rand -hex 32 — same on Vercel web+portal
ADMIN_API_TOKEN=...
# After Vercel deploy, set to real *.vercel.app URLs:
WEB_BASE_URL=https://YOUR-web.vercel.app
PORTAL_BASE_URL=https://YOUR-portal.vercel.app
```

Keep `TELEGRAM_MODE=polling` for CRT; webhook optional later.

## 5. Point Vercel apps at this API

All three Vercel projects:

```
API_BASE_URL=https://api.chinmay.life
```

(See `CRT-chinmay-life.md` for full env tables.)

Sign in with an `operators` username/password (seed: `admin` / `admin`).

## 6. Before cutover checklist

On your laptop (with `.env` filled):

```bash
npx tsx scripts/verify-deploy-ready.ts
```

In Supabase → SQL Editor, run once:

```text
supabase/phase1_foundation.sql
```

That creates `channel_tips` + `app_settings` and grants `service_role`.

## 7. Webhook smoke (after SSL)

```bash
# on VPS
sudo systemctl restart ind-protection
curl -s https://api.yourdomain.com/health | jq .
# poller.mode should be "webhook", running true

# tip path
# Admin → Settings → change tip teaser → post in channel → Open button
```

Switch `.env` on VPS:

```
TELEGRAM_MODE=webhook
WEBHOOK_URL=https://api.yourdomain.com/telegram/webhook
WEBHOOK_SECRET=long-random
```

Then `sudo systemctl restart ind-protection`.
