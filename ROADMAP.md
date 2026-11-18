# Build roadmap (small freelance scope)

## Done
- ✅ Phase A — Manual post + FastAPI server
- ✅ Phase B — Live `/live` push viewer
- ✅ Phase C — Channel admin short post → tagline → delete original
- ✅ Checkpoint tags: `v0.1-channel-echo`, `v0.2-replace-post`
- ✅ Phase D (now) — Bot onboarding + SQLite
  - `/start` → plans → channel → payment stub → add-bot link → verify → `/profile`
  - DB: users, subscriptions, channels, payments
  - Verified paid channels get auto rewrite/delete

## Next (small steps)
1. Real payment QR / UPI deep link (Razorpay or static QR + manual confirm)
2. Per-channel custom tagline in DB
3. Admin list of subscribers (simple `/admin` or JSON page)
4. AI rewrite later

## DB choice
**SQLite** (`data/app.db`) — fastest for a small product, zero extra services.
Can move to Postgres later if needed.

## Rule
One phase at a time. No Docker/Redis until the trial actually needs it.
