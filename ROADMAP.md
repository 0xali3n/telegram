# Build roadmap (small freelance scope)

Do **one phase at a time**. Do not jump ahead until the current phase works for real.

## Phase 1 — Manual post + tiny API server ✅ DONE
- Create bot with @BotFather
- Add bot as channel admin (Post Messages)
- Paste a post into a text file
- Run a script → message appears in the channel
- Always-on FastAPI server (`./start.sh`) with `/post` and `/post-draft`

**Done when:** you can post any text to the channel from your laptop in under 1 minute.

## Phase 2 — Manual branded template
- Fixed header / footer / signature
- Simple placeholders: `{title}`, `{body}`, `{source}`
- Still manual: you write body, script formats + posts

**Done when:** every post looks on-brand without rewriting footer each time.

## Phase 3 — Semi-auto ingest
- Paste a raw news URL or text into `posts/inbox/`
- Script formats with template and posts
- Optional: simple “approve” step before send

**Done when:** news → file → post is a repeatable habit.

## Phase 4 — Auto post
- Cron / watcher on inbox folder
- Or a tiny webhook that accepts JSON and posts
- Still no fancy dashboard

**Done when:** you can trigger a post without babysitting the script every time.

## Phase 5 — AI rewrite
- Raw news in → AI rephrases in your voice → template → post
- Keep a human approve mode first
- Log originals vs posted text

**Done when:** AI drafts are usable and you trust the approve/post loop.

## Phase 6 — Multi-channel (1–3 friends)
- Store channel list + brand settings in a simple JSON/YAML
- Same news → N branded variants → N channels
- Still no full admin SaaS

**Done when:** two different channels get two different branded posts from one news item.

## Phase 7 — Billing + light dashboard (only if Phase 6 works)
- Who is active, which channels, last post time
- Stripe/Razorpay if money is real
- Then analytics

---

Rule: if the client only wants a trial, **stop at Phase 5 or 6**. Do not build enterprise.