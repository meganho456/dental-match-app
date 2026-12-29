# DentalMatch TestFlight setup (one-time)

DentalMatch ships under the same Apple Developer team as the pickleball
app, with the **same App Store Connect API key**. No second key, no
Fastlane needed: `.github/workflows/testflight.yml` mirrors the
pickleball pipeline (unsigned archive, distribution signing at export
via Xcode cloud signing).

**Gate: do not run the first upload until the pickleball TestFlight
upload passes** (that proves the Admin-role key works end to end).

## 1. Register the App ID

[developer.apple.com/account](https://developer.apple.com/account) →
Certificates, Identifiers & Profiles → Identifiers → **+** →
App IDs → App → Description `DentalMatch`, Bundle ID **Explicit**:
`com.dentalmatch.app`. No special capabilities needed for the pilot
(no HealthKit, no push yet).

## 2. Create the App Store Connect record

[appstoreconnect.apple.com](https://appstoreconnect.apple.com) →
My Apps → **+** → New App:

- Platform: iOS
- Name: `DentalMatch` (if taken, add a suffix, e.g. `DentalMatch Staffing`)
- Primary language: English (U.S.)
- Bundle ID: `com.dentalmatch.app`
- SKU: `dentalmatch-app`

## 3. Add the four GitHub secrets (same values as pickleball)

In **this** repo: Settings → Secrets and variables → Actions →
New repository secret, four times. Copy the values from wherever the
pickleball secrets were sourced (the .p8 file kept safely offline) —
GitHub never shows existing secret values back. Never paste them into
chat, issues, or commits.

| Secret | Value |
|---|---|
| `ASC_API_KEY_ID` | API key ID of the Admin team key |
| `ASC_API_ISSUER_ID` | Issuer ID (App Store Connect → Users and Access → Integrations) |
| `ASC_API_KEY_P8` | Base64 of the `AuthKey_XXXX.p8` file contents |
| `APPLE_TEAM_ID` | 10-character Team ID |

The key **must be a team key with the Admin role** — an App Manager
key cannot create the distribution certificate during export.

## 4. Run the upload (only after the gate above)

The app needs the production API URL baked in at build time, so deploy
hosting first (see `DEPLOY.md`) or point at a staging API.

GitHub → Actions → **TestFlight** → Run workflow → enter the API base
URL including `/api` (e.g. `https://dentalmatch-api.onrender.com/api`).
Build number defaults to the run number.

## 5. Invite testers

App Store Connect → DentalMatch → TestFlight → create an internal
tester group (up to 100, no Beta review) for the pilot; external
testers need a Beta App Review first. Testers install via the
TestFlight app.

## Notes

- Export compliance: `ITSAppUsesNonExemptEncryption = false` is set in
  `Info.plist` (standard HTTPS only), so uploads skip that question.
- Privacy policy URL + account-deletion path are required before
  **App Store** submission, not for internal TestFlight.
- Demo seed accounts must never be live in the production database the
  TestFlight build points at.
