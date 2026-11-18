# Roadmap (locked stack — see ARCHITECTURE.md)

## Done
- ✅ FastAPI bot API + live `/live` viewer
- ✅ Channel draft → tagline → delete original
- ✅ Multi-tenant onboarding (plans → pay stub → add bot → auto-verify)
- ✅ Unpaid channel gate (bot leaves)
- ✅ Single Supabase `users` table
- ✅ Fast UX (few taps, `/menu`, auto-connect)
- ✅ Webhook-ready code (`TELEGRAM_MODE=webhook`)
- ✅ Hostinger deploy files (`deploy/`)
- ✅ Next.js admin (`admin/`) → FastAPI only

## Now (you + VPS)
1. ▶ **Hostinger VPS** — follow `deploy/HOSTINGER.md`
2. Domain + SSL → public `/health` + admin site
3. Flip `TELEGRAM_MODE=webhook` + `WEBHOOK_URL`

## Next product
4. Razorpay / UPI (replace “I've paid” stub)
5. Per-channel custom tagline on `users`
6. Optional AI rewrite endpoint on FastAPI

## Do not do
- Rewrite bot in Node
- Move DB off Supabase onto VPS
- Run production from Cursor laptop terminal
