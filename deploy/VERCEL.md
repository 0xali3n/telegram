# Deploy Next.js admin on Vercel (GitHub)

Independent from the VPS. Only the Python API stays on Hostinger.

## Steps

1. Push this repo to GitHub (or a repo that includes `admin/`)
2. [vercel.com](https://vercel.com) → New Project → import the repo
3. **Root Directory:** `admin`
4. Framework: Next.js (auto)
5. Environment variable:
   - `API_BASE_URL` = `https://api.yourdomain.com`  
     (local default is `http://127.0.0.1:8000`)
6. Deploy

Open the Vercel URL → login with the same `ADMIN_API_TOKEN` from the bot `.env`.

## Notes

- Do **not** add Supabase secret keys or `TELEGRAM_BOT_TOKEN` to Vercel
- Do **not** add `NEXT_PUBLIC_ADMIN_API_TOKEN`
- CORS: FastAPI is called from the **Next server** (BFF), not the browser, so CORS is fine
