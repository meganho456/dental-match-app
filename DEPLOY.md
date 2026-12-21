# Deploying DentalMatch (pilot)

Target: a closed, invite-only pilot for one clinic. Everything below is
sized for that; revisit before opening registration to other clinics.

## Recommended setup: Render blueprint

`render.yaml` in this repo provisions three things:

| Piece | Render service | Indicative cost* |
|---|---|---|
| API (Express/Prisma) | Web service, Starter | ~$7/month |
| PostgreSQL | Basic 256 MB | ~$6/month |
| Web app (clinic dashboard) | Static site | Free |
| **Total** | | **~$13/month** |

\* Render list prices at time of writing; confirm in the dashboard before
committing. Free tiers exist but sleep/spin down and the free database
expires — not suitable once real shifts depend on it.

Alternatives with the same shape: Railway (~$5–20/month usage-based),
Fly.io, or a small VPS. The blueprint is Render-specific; the env vars
below are not.

## Steps

1. Create a Render account (owner: whoever will pay — this is a business
   expense, keep it off personal cards if possible).
2. Dashboard → **New → Blueprint** → connect the `dental-match-app` repo.
   Render reads `render.yaml` and creates `dentalmatch-api`,
   `dentalmatch-web`, and `dentalmatch-db`.
3. When prompted, set the two `sync: false` values that need each other's
   URLs (deploy once first to learn the URLs, then set and redeploy):
   - On **dentalmatch-api**: `CORS_ORIGIN=https://dentalmatch-web.onrender.com`
   - On **dentalmatch-web**: `VITE_API_URL=https://dentalmatch-api.onrender.com/api`
4. Verify: open `https://dentalmatch-api.onrender.com/health` → `{"status":"ok"}`,
   then the web URL and register with an invite (next step).
5. Create the first admin directly in the database (registration is
   invite-only and ADMIN cannot self-register). Render dashboard →
   dentalmatch-db → Connect → `psql`, then insert an ADMIN user with a
   bcrypt password hash, or temporarily run the demo seed against the
   production `DATABASE_URL` and change every demo password immediately.
   **Never leave demo accounts live.**
6. Optional email: create a Resend account, verify a sending domain, set
   `RESEND_API_KEY` + `EMAIL_FROM` on the API service, then call
   `POST /api/admin/notifications/flush` once to send queued rows.

## iOS app

Build with the production API baked in:

```bash
cd client
VITE_API_URL=https://dentalmatch-api.onrender.com/api npm run ios:sync
```

Signed TestFlight builds additionally need the Apple Developer account,
an App Store Connect app record for `com.dentalmatch.app`, and signing
secrets in GitHub — a separate step from hosting.

## Operations checklist for the pilot

- [ ] Backups: enable Render database backups / point-in-time recovery
      on a paid plan; test one restore before real data matters.
- [ ] Custom domain + HTTPS (Render provisions certificates automatically).
- [ ] Privacy policy + account-deletion path before App Store submission.
- [ ] Rotate `JWT_SECRET` if it ever leaks (invalidates all sessions).
- [ ] Watch `/health` with an uptime monitor; check notification outbox
      for FAILED rows weekly.
- [ ] Demo seed data removed / demo passwords changed (step 5).
