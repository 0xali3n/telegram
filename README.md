# Telegram channel poster (small start)

Sports / news / analysis only. No betting or gambling funnels.

## Already set up on this machine

- Python **venv** at `.venv/`
- Packages installed (`fastapi`, `uvicorn`, `pydantic`)
- `.env` with bot token + `@ind_protection`
- `start.sh` to run the always-on server
- Manual script + API endpoints working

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