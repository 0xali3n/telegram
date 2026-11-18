# Hostinger VPS deploy (Ind Protection bot)

Use a **VPS** (root), not shared hosting.

## What you need

- Hostinger VPS (Ubuntu 22.04/24.04)
- Domain pointed to the VPS IP (A record)
- Repo on the server + `.env` secrets

## 1. Server packages

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip nginx certbot python3-certbot-nginx git
```

## 2. App install

```bash
sudo mkdir -p /opt/ind-protection
sudo chown $USER:$USER /opt/ind-protection
cd /opt/ind-protection
git clone YOUR_REPO_URL .
# or upload/scp the project

python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
nano .env   # fill real secrets
```

`.env` on VPS must include at least:

```
TELEGRAM_BOT_TOKEN=...
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...
ADMIN_API_TOKEN=...   # long random
TELEGRAM_MODE=polling
# After SSL + domain:
# TELEGRAM_MODE=webhook
# WEBHOOK_URL=https://api.yourdomain.com/telegram/webhook
# WEBHOOK_SECRET=long-random-string
```

## 3. systemd (keeps bot alive after reboot)

```bash
sudo cp deploy/ind-protection.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ind-protection
sudo systemctl status ind-protection
curl http://127.0.0.1:8000/health
```

Logs:

```bash
journalctl -u ind-protection -f
```

## 4. Nginx + domain + SSL

1. DNS: `api.yourdomain.com` → VPS IP  
2. Copy nginx site:

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/ind-protection
sudo nano /etc/nginx/sites-available/ind-protection   # set your domain
sudo ln -sf /etc/nginx/sites-available/ind-protection /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d api.yourdomain.com
```

## 5. Switch to Telegram webhook (after HTTPS works)

In `.env`:

```
TELEGRAM_MODE=webhook
WEBHOOK_URL=https://api.yourdomain.com/telegram/webhook
WEBHOOK_SECRET=pick-a-long-random-secret
```

```bash
sudo systemctl restart ind-protection
curl https://api.yourdomain.com/health
# Optional: confirm webhook with Bot API getWebhookInfo
```

## 6. Later: Next.js admin on same VPS

- Run Next on `127.0.0.1:3000`
- Nginx: `/` → Next, `/api/` or `api.` subdomain → FastAPI
- Next calls FastAPI with admin token — **never** Supabase secret in the browser

## Checklist

- [ ] VPS created, SSH works
- [ ] App in `/opt/ind-protection`, `.env` filled
- [ ] `systemctl status ind-protection` active
- [ ] Domain A record → VPS
- [ ] Certbot HTTPS OK
- [ ] `/health` public HTTPS OK
- [ ] Bot replies in Telegram
- [ ] (Optional) `TELEGRAM_MODE=webhook`
