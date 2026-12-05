# Hostinger VPS — first-time setup (`api.chinmay.life`)

Node API + Telegram bot only. **No** Next.js on the VPS.  
Frontends stay on Vercel (`*.vercel.app` for CRT).

Prereqs: DNS **A** `api` → this VPS IP already set.

SSH in as root (or sudo user), then run top → bottom.

---

## 0) System update + packages

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx certbot python3-certbot-nginx git curl ufw

# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v    # v22.x
npm -v
```

Firewall (SSH + HTTP/HTTPS only):

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status
```

---

## 1) App directory + GitHub clone

```bash
sudo mkdir -p /opt/ind-protection
sudo chown "$USER":"$USER" /opt/ind-protection
cd /opt/ind-protection
git clone https://github.com/0xali3n/telegram.git .
npm install
```

If the folder already has files: `git pull origin main && npm install`

---

## 2) `.env` (Hostinger secrets live here only)

```bash
cd /opt/ind-protection
cp .env.example .env
nano .env
```

Minimum for CRT (paste real values):

```env
TELEGRAM_BOT_TOKEN=...your_bot_token...
TELEGRAM_MODE=polling
PORT=8000

SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SECRET_KEY=...

ADMIN_API_TOKEN=...long_random...
SESSION_SECRET=...long_random...
BFF_SHARED_SECRET=...same_hex_as_local_or_openssl_rand_hex_32...

AUTO_ECHO=1
ECHO_SUFFIX=\n\n🛡 Ind Protection
ECHO_MARKER=🛡 Ind Protection

# Fill after Vercel exists:
# WEB_BASE_URL=https://YOUR-web.vercel.app
# PORTAL_BASE_URL=https://YOUR-portal.vercel.app
```

Generate secrets on the VPS if needed:

```bash
openssl rand -hex 32   # → BFF_SHARED_SECRET (copy to Vercel web+portal later)
openssl rand -hex 32   # → ADMIN_API_TOKEN
openssl rand -hex 32   # → SESSION_SECRET
```

Save: `Ctrl+O` Enter · exit: `Ctrl+X`

---

## 3) Ownership for systemd (`www-data`)

```bash
sudo chown -R www-data:www-data /opt/ind-protection
sudo chmod 640 /opt/ind-protection/.env
```

---

## 4) systemd (always-on)

```bash
sudo cp /opt/ind-protection/deploy/ind-protection.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ind-protection
sudo systemctl status ind-protection
```

Local health (must work before nginx):

```bash
curl -s http://127.0.0.1:8000/health
```

Logs:

```bash
sudo journalctl -u ind-protection -f
```

Restart after any `.env` edit:

```bash
sudo systemctl restart ind-protection
```

---

## 5) Nginx → `api.chinmay.life`

```bash
sudo cp /opt/ind-protection/deploy/nginx.conf.example /etc/nginx/sites-available/ind-protection
# Confirm server_name is api.chinmay.life
sudo nano /etc/nginx/sites-available/ind-protection

sudo ln -sf /etc/nginx/sites-available/ind-protection /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

---

## 6) SSL (Let’s Encrypt)

```bash
sudo certbot --nginx -d api.chinmay.life
```

Follow prompts (email + agree). Then:

```bash
curl -s https://api.chinmay.life/health
curl -s -X POST https://api.chinmay.life/public/checkout/create \
  -H 'Content-Type: application/json' -d '{}'
# expect: {"ok":false,"error":"Unauthorized"}  ← BFF gate OK
```

---

## 7) Stop here → Vercel next

When health is OK, create the 3 Vercel apps with:

`API_BASE_URL=https://api.chinmay.life`  
+ same `BFF_SHARED_SECRET` / `ADMIN_API_TOKEN` as this `.env`

See `CRT-chinmay-life.md`.

---

## Useful later

```bash
cd /opt/ind-protection
sudo -u www-data git pull origin main
sudo -u www-data npm install
sudo systemctl restart ind-protection
```

Webhook (optional, after SSL stable):

```env
TELEGRAM_MODE=webhook
WEBHOOK_URL=https://api.chinmay.life/telegram/webhook
WEBHOOK_SECRET=...another_openssl_rand...
```

Then `sudo systemctl restart ind-protection`.
