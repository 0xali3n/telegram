# Telegram channel poster (small start)

Sports / news / analysis only. No betting or gambling funnels.

## Already set up on this machine

- Python **venv** at `.venv/`
- Packages installed (`fastapi`, `uvicorn`, `pydantic`)
- `.env` with bot token + `@ind_protection`
- `start.sh` to run the always-on server
- SQLite DB at `data/app.db` (users, plans, channels, payments)
- Bot onboarding in private chat + channel auto-echo

## Bot user flow (private chat with the bot)

1. Open **@Ind_ProtectionBot** → **Start**
2. Choose a plan (1 / 3 / 5 channels)
3. Send channel `@username` or `t.me/...`
4. Tap **I've paid** (payment stub for now)
5. Tap **Add bot to my channel** → grant Post + Delete
6. Tap **Verify**
7. `/profile` anytime

Automation runs on verified channels (and still on `.env` channel).

## Start the server (Terminal 1)

```bash
cd /Users/chinmay/Developer/telegram
./start.sh
```

Open docs: http://127.0.0.1:8000/docs  
Open live fetch page: http://127.0.0.1:8000/live

### See group/channel messages live

1. Keep `./start.sh` running  
2. Open http://127.0.0.1:8000/live (auto-refreshes every 2s)  
3. Add the bot to your **group** (or post in the channel where it is admin)  
4. For groups: @BotFather → your bot → **Bot Settings → Group Privacy → Turn off**  
5. Type a message in the group — it should appear on `/live` and in `data/incoming.json`

JSON feed: http://127.0.0.1:8000/incoming

## Call it (Terminal 2)

```bash
cd /Users/chinmay/Developer/telegram
./scripts/smoke_test.sh

# or manually:
curl http://127.0.0.1:8000/health
curl http://127.0.0.1:8000/bot
curl -X POST http://127.0.0.1:8000/post \
  -H "Content-Type: application/json" \
  -d '{"text":"Hello from API"}'
curl -X POST http://127.0.0.1:8000/post-draft
```

## One-shot post (no server)

```bash
cd /Users/chinmay/Developer/telegram
.venv/bin/python scripts/post_manual.py
```

## Reinstall deps (only if needed)

```bash
cd /Users/chinmay/Developer/telegram
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Files

| Path | Purpose |
| --- | --- |
| `start.sh` | Start always-on server |
| `server.py` | FastAPI app |
| `tg.py` | Telegram helpers |
| `scripts/post_manual.py` | One-shot poster |
| `scripts/smoke_test.sh` | Quick API test |
| `posts/draft.txt` | Draft message |
| `.env` | Secrets (not committed) |
| `ROADMAP.md` | Next phases |

## Security

If the bot token was ever pasted in chat, revoke/regenerate it in @BotFather and update `.env`.