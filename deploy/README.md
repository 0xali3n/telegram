# Deploy overview

## CRT now (personal domain)

```
GitHub (https://github.com/0xali3n/telegram)
 ├── Hostinger VPS  → https://api.chinmay.life     ← do this FIRST
 └── Vercel ×3      → *.vercel.app (web / portal / admin)
```

Full checklist: **`CRT-chinmay-life.md`**

## Later (company domain)

```
 ├── Vercel root=web     → https://company.com
 ├── Vercel root=portal  → https://portal.company.com
 ├── Vercel root=admin   → https://admin.company.com
 └── Hostinger          → https://api.company.com
```

Also see `HOSTINGER.md` + `VERCEL.md`.
