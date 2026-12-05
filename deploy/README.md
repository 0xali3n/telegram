# Deploy overview

```
GitHub (this repo)
 ├── Vercel project root=web     → https://YOURDOMAIN.com
 ├── Vercel project root=portal  → https://portal.YOURDOMAIN.com
 ├── Vercel project root=admin   → https://admin.YOURDOMAIN.com
 └── Hostinger VPS (Node bot)   → https://api.YOURDOMAIN.com
         └── Supabase (DB)
```

1. Push to GitHub  
2. Three Vercel apps — see `VERCEL.md`  
3. Hostinger API — see `HOSTINGER.md`  

Cross-links use `NEXT_PUBLIC_*_URL` so Website / Portal / Admin never share one origin.
