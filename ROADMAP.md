# Roadmap (locked stack — see ARCHITECTURE.md)

## Done
- ✅ FastAPI bot API + live `/live` viewer
- ✅ Channel draft → tagline → delete original
- ✅ Multi-tenant onboarding + access gate
- ✅ Single Supabase `users` table
- ✅ Webhook-ready Python API
- ✅ Next.js admin (`admin/`) → FastAPI only
- ✅ Split hosting: Vercel (admin) + Hostinger VPS (Python only)
- ✅ Removed Docker extras

## Now
1. ▶ Hostinger VPS — `deploy/HOSTINGER.md` (Python only)
2. ▶ Vercel — `deploy/VERCEL.md` (admin)
3. Domain + SSL on API → `TELEGRAM_MODE=webhook`

## Next product
4. Razorpay / UPI
5. Per-channel custom tagline
6. Optional AI rewrite on FastAPI
