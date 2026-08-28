# Google Cloud Setup — Calendar + Meet Integration (Phase 2)

Manual, one-time configuration. **No secret values belong in source code or `.env`** — everything below is configured in Google Cloud Console and Supabase secrets.

---

## 1. Google Cloud Project
1. Create (or select) a project at <https://console.cloud.google.com>.
2. Note the project ID — you will select it during consent-screen setup.

## 2. Enable the Google Calendar API
- **APIs & Services → Library → "Google Calendar API" → Enable.**
- Meet conferences are provisioned through the Calendar API's `conferenceData`
  (`conferenceDataVersion=1`, solution type `hangoutsMeet`) — no separate Meet
  API enablement is required.

## 3. OAuth Consent Screen
- **APIs & Services → OAuth consent screen.**
- User type:
  - **Internal** — if the workspace is Google Workspace (only org members can consent). Recommended.
  - **External** — otherwise; add each user as a **test user** until the app is published.
- App name: e.g. `Sentio Mind`.
- Scopes (add manually if prompted): `https://www.googleapis.com/auth/calendar.events`.

## 4. OAuth Web Client
- **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application.**
- **Authorized redirect URIs** — add exactly one of:

```
https://<project-ref>.supabase.co/functions/v1/google-integration?action=callback
```

  (This matches the default `GOOGLE_REDIRECT_URI` derived by the Edge Function.
  If you set an explicit `GOOGLE_REDIRECT_URI` secret, that exact URI must be
  registered here instead.)
- Copy the generated **Client ID** and **Client secret**.

## 5. Token Encryption Key
Generate a 32-byte key locally (never commit it):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## 6. Supabase Secrets
From the repo root (requires Supabase CLI linked to the project):

```bash
supabase secrets set GOOGLE_CLIENT_ID=<client-id>
supabase secrets set GOOGLE_CLIENT_SECRET=<client-secret>
supabase secrets set GOOGLE_TOKEN_ENCRYPTION_KEY=<32-byte base64url from step 5>
supabase secrets set APP_URL=http://localhost:5174   # frontend base URL for post-consent redirect
# Optional override only:
# supabase secrets set GOOGLE_REDIRECT_URI=https://<ref>.supabase.co/functions/v1/google-integration?action=callback
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected into Edge Functions automatically.

## 7. Deploy the Edge Function

```bash
supabase functions deploy google-integration
```

## 8. Database Migration
**Antigravity must apply migration `supabase/migrations/014_google_oauth_tokens.sql`.**
It creates the deny-all RLS token vault used by the function.

## 9. Verify
1. Apply the migration, deploy the function, set the secrets.
2. From the app (dev console):

```ts
const { googleIntegrationService } = await import('./src/services/googleIntegrationService.ts');
await googleIntegrationService.connectGoogle();      // -> open authUrl in this tab
// after consenting you land on /meetings?google=connected
await googleIntegrationService.getGoogleConnectionStatus(); // { state: 'connected', googleEmail }
```

3. Real E2E sync test (creates a REAL event + REAL Meet link on your calendar):

```ts
await googleIntegrationService.syncMeetingToGoogle('<meeting-uuid>');
```

The meeting row should now show `integration_status='synced'`, a real
`google_calendar_event_id`, a real `google_meet_conference_id`, and its
`meeting_link` pointing at the genuine `meet.google.com/...` URL.

## Security notes
- The browser never receives `GOOGLE_CLIENT_SECRET`, refresh tokens, access tokens, or the encryption key — they exist only inside the Edge Function runtime and (encrypted) in the vault table.
- The vault table has RLS enabled with zero policies and privileges revoked from `anon`/`authenticated`; only the service role inside the function touches it, always scoped to the JWT-verified user id.
