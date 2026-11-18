# Hostinger VPS — Python API only

No Docker. No Next.js on the VPS.  
Admin UI goes to **Vercel** (GitHub). This server only runs FastAPI + bot.

## What you need

- Hostinger VPS (Ubuntu 22.04/24.04, root)
- Domain A record for API (e.g. `api.yourdomain.com` → VPS IP)
- Repo + `.env` secrets on the server

## 1. Packages

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip nginx certbot python3-certbot-nginx git
```

## 2. App

```bash
sudo mkdir -p /opt/ind-protection
sudo chown $USER:$USER /opt/ind-protection
cd /opt/ind-protection
git clone YOUR_REPO_URL .
# or scp/rsync the project (you can omit uploading admin/ if you want)

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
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
sudo nano /etc/nginx/sites-available/ind-protection   # set api.yourdomain.com
sudo ln -sf /etc/nginx/sites-available/ind-protection /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.yourdomain.com
```

Then set webhook env vars and `sudo systemctl restart ind-protection`.

## 5. Point Vercel admin at this API

In Vercel project env:

```
API_BASE_URL=https://api.yourdomain.com
```

Sign-in still uses `ADMIN_API_TOKEN` (pasted in login UI → httpOnly cookie). That token never needs to be in Vercel env.

## Checklist

- [ ] VPS SSH works
- [ ] `systemctl status ind-protection` active
- [ ] `https://api.yourdomain.com/health` OK
- [ ] Bot replies in Telegram
- [ ] Vercel admin loads and can list users
