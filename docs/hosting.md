# Hosting and verification

[Back to grademy](../README.md) · [User guide](guide.md) · [Report a problem](../SECURITY.md)

## Updating to 0.8.0

Apply [0017](../migrations/0017_feeds.sql) and [0018](../migrations/0018_consent.sql) in order before updating the Worker. Both are additive. Keep them on rollback. Earlier versions cannot manage new subscriptions or temporary permissions.

Calendar subscriptions and Moodle imports are optional. Set GRADEMY_FEED_HOSTS and GRADEMY_MOODLE_HOSTS separately to comma-separated lists of trusted, exact public HTTPS hostnames. Only enable Moodle for root installations permitting core_webservice_get_site_info, core_enrol_get_users_courses and core_course_get_contents. Avoid wildcards, untrusted hosting or private network destinations. The Worker restricts global fetches to public addresses and refuses redirects. Self-hosters should restrict outbound network access too.

For subscriptions supply GRADEMY_FEED_KEY as a private 32-byte random value encoded as 64 hex characters. Retain the same key across releases. Losing it requires reconnecting feeds. Node reads these variables at runtime. For Cloudflare set the host lists before building and provision the key via a Worker secret. Never commit it. On-open checks run at most once per 15 minutes. Learners can separately opt into [background Moodle checks](moodle.md). Configuring feeds enables a scheduled Worker even without push. Reviews expire after ten minutes. Limits are eight feeds per person, 110 KB and 160 events per feed.

## Updating to 0.7.1

The hosted prompt sends learners to your own `/setup` page with a public AI choice and `step=connect`. Serve that route with its query string intact. It contains no proof of access. Real access still requires authorisation and a successful tool call. The laptop edition keeps its local connection instructions. No database change is needed from 0.7.0.

## Updating to 0.7.0

This release adds optional fields to the course outline and work details. An installation on 0.6.3 needs no database migration, new model key or scheduled job. Update the app, server and skill together. Export a backup before changing versions and use the current reader for backups that contain practice preferences. An older build may not recognise new fields.

## Laptop edition

Extract the [laptop ZIP](https://github.com/amirgulubayli/grademy/releases/latest/download/grademy-local.zip), then run `node start.mjs` with Node.js 22.21 or newer. This starts the compiled website and MCP service at `http://127.0.0.1:4173`. Source builds use `npm ci`, `npm run build` and `npm start`. No external model, telemetry collector or Cloudflare login is required.

| Setting | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | Local HTTP port |
| `GRADEMY_BIND` | `127.0.0.1` | Interface to bind |
| `GRADEMY_ORIGIN` | Address derived from bind and port | Exact web origin, including non-default port |
| `GRADEMY_DATABASE` | `data/grademy.sqlite` in source, `.grademy/study.sqlite` under your home folder for the ZIP | SQLite file path |

Use an absolute path for a custom database. Local migrations run transactionally at startup. The laptop service supports connection keys. Keep the default loopback binding unless you operate a secure reverse proxy. The hosted Worker includes OAuth for remote AI clients.

Stop the server before copying the database directory. Store backups outside the checkout with the same access protections as the original. To restore, point a stopped instance at the restored copy, start it and verify the account and a known item. The [content transfer format](guide.md#moving-your-record) has different semantics from a full database backup.

## Cloudflare Workers and D1

The optional hosted build uses [cloudflare.config.ts](../cloudflare.config.ts) and the project-local `cf` CLI. Your deployment, database, origin and any provider charges belong to your account. Use a separate development database. Review the privacy, age, contact and service terms for your deployment before accepting users.

1. Run `npm ci` and sign in with `npx cf auth login`. Choose a Worker name and a **new** D1 database. Use `npx cf d1 create --name my-study-records`, then `npx cf d1 list` to identify its UUID.
2. Set `GRADEMY_DB_ID` to that database UUID and `GRADEMY_WORKER` to your Worker name. Set `GRADEMY_PLUGIN_ORIGIN` to the canonical public HTTPS origin, without a path. The package builder derives MCP, authorisation, registration and token URLs from this value. The unmodified package points to the project beta.
3. Run `npx cf d1 migrations list DATABASE_UUID`, check the target, then `npx cf d1 migrations apply DATABASE_UUID`. Substitute the new database UUID in both commands. Schema files are ordered under [migrations](../migrations/0001_core.sql).
4. Run `npm run worker:build` and `npx cf deploy --prebuilt --dry-run`. Check the displayed database binding and assets, then deploy that build with `npx cf deploy --prebuilt`. For repeat deployments, `npm run deploy` builds first.
5. Visit `/api/health` and confirm `ready` and `oauth` are true. Check `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/mcp`. The issuer and resource must use your canonical origin. Unauthenticated requests to `/mcp` should receive 401.
6. Check the login and consent flow, approve and revoke a test connection, and verify the downloaded `/grademy.zip` before distributing it. Keep the last known good Worker version and a database recovery point. Test restores on a separate database. Rolling the code back does not reverse a schema migration.

### Example environment

Replace each value with your own. Use these settings in the same terminal as the build and deployment commands. Keep your Cloudflare credentials outside the checkout.

PowerShell

```powershell
$env:GRADEMY_DB_ID = 'your-new-database-uuid'
$env:GRADEMY_WORKER = 'my-study-worker'
$env:GRADEMY_PLUGIN_ORIGIN = 'https://study.example.org'
```

Bash or zsh

```sh
export GRADEMY_DB_ID='your-new-database-uuid'
export GRADEMY_WORKER='my-study-worker'
export GRADEMY_PLUGIN_ORIGIN='https://study.example.org'
```

Use the same origin consistently. If you move hosts, keep a recovery sign-in method, rebuild the package, reconnect assistants and register new passkeys where necessary. A different origin can affect cookies, issuer checks and passkeys.

## Optional Google sign-in

The laptop edition and unconfigured Workers use sign-in keys and passkeys. To offer Google on an HTTPS Worker, first apply [0016_google_signins.sql](../migrations/0016_google_signins.sql). It adds an empty table. Existing learners sign in normally and explicitly link Google. No study records are imported or matched by email.

1. Configure [Google in Supabase Auth](https://supabase.com/docs/guides/auth/social-login/auth-google) on a project you control. Register its `https://PROJECT.supabase.co/auth/v1/callback` URL with Google. Keep the Google client secret in Supabase.
2. Add exactly `https://study.example.org/auth/callback` to Supabase Auth’s allowed redirect URLs, substituting the public site. Permit signups if new Google users should be able to join. Route that path and `/api/auth/*` to the Worker. Avoid logging authorization query strings, cookies and response bodies.
3. Set all three values below in the untracked `.env.worker.local` file before building. Configure a single HTTPS origin without a trailing slash. Use only the **publishable** key. Never put service-role credentials in the build.

```dotenv
GRADEMY_GOOGLE_ORIGIN=https://study.example.org
GRADEMY_GOOGLE_URL=https://example.supabase.co
GRADEMY_GOOGLE_PUBLISHABLE_KEY=sb_publishable_REPLACE_WITH_YOUR_PUBLIC_KEY
```

4. Rebuild and deploy. Verify that **Continue with Google** appears on the configured origin. Check cancellation, signup, returning sign-in and linking from a key account. Have Google users save a backup sign-in key before disabling this method or switching origins.

The Worker exchanges a [single-use code with PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow). It checks the Google subject against the provider response, expires the temporary broker session where possible and issues a separate grademy session. The email and suggested first name appear only in the confirmation flow unless the learner saves that name. Authentication providers maintain their own identity records. Review your privacy notice and retention settings before launch.

## Optional HTTPS reverse proxy

The default Worker uses the request origin. With an external TLS proxy, configure a fixed public origin so that discovery, consent, passkeys and dashboard links all agree. Put `GRADEMY_EDGE_ORIGIN` (the exact public HTTPS origin) and `GRADEMY_EDGE_DIGEST` (base64url SHA-256 of a random 32-byte base64url token string, without padding) in a private `.env.worker.local` before building. Set `GRADEMY_PLUGIN_ORIGIN` to the same public origin for downloads. Keep the raw token only on the proxy.

Forward to the Worker over TLS with its own upstream host. Overwrite `X-Grademy-Edge` with the proxy token and `X-Grademy-Visitor` with the actual remote address. Strip caller-supplied proxy headers. Exclude headers, bodies, cookies and authorisation parameters from logs. Keep request bodies, query strings and multiple Set-Cookie headers intact. Test OAuth and a passkey from the public origin and confirm the original Worker address still works independently. Keep the private build profile for subsequent deployments.

The homepage, setup guide, policy pages and public files load directly from the static bundle on GET and HEAD. These reads omit cookies, credentials, gateway headers and query parameters. The browser keeps its address so setup choices and section links still work. The dashboard, sign-in, session API, OAuth, MCP and all writes still reject invalid gateway credentials. Check `/api/health` and the OAuth issuer to verify your gateway. The homepage alone only verifies static delivery.

Use a single IP address for `X-Grademy-Visitor`. The Worker also accepts `192.0.2.8:49152`, `[2001:db8::1]` and `[2001:db8::1]:49152`. It drops the port before applying rate limits. When a **verified** gateway omits the address, those requests share one rate limit per operation. If users encounter unexpected limits, check that the gateway is supplying an address. Malformed values and lists of addresses are rejected. The Worker never uses `X-Forwarded-For` as a fallback.

## Verify a release

```sh
npm ci
npm run check
npm test
npm run evaluate:pilot
npm run test:delivery
npm run package:local
npm run test:local
npm run test:browser
npm run worker:build
npm run test:worker
git diff --check
```

### Upgrade to 0.6.2

This update uses the same database and provider settings as 0.6.1. Deploy the web client and Worker together. Check that **Get Started** opens `/setup` before sign-in. If Google is configured, verify both the Google button and **Other sign-in options** on `/app`. Key-only installations still go straight to the key form.

### Upgrade to 0.6.1

Apply migration **0016** before deploying this build, including on key-only installations. Check `/api/health` after migration and check that an existing sign-in key opens the original work. An older build cannot sign in a Google-only account. Keep the new table and prepare recovery keys before reverting.

### Upgrade to 0.6.0

Take a recovery point before any migration. Start from a disposable copy and check two existing accounts, a draft and a submitted paper. From 0.5.0 apply each pending migration in order. The six additions are [placement](../migrations/0010_placement.sql), [academic plans](../migrations/0011_academic.sql), [check-ins](../migrations/0012_checkins.sql), [study periods](../migrations/0013_effort.sql), [private feedback goals](../migrations/0014_classroom.sql) and [paper reviews](../migrations/0015_paper_reviews.sql). Local startup applies them automatically. On D1 use the migration commands above against the intended database.

Keep delivery disabled. Check `/api/health` for HTTP 200, `ready: true` and the intended version. An incomplete schema returns 503. Verify the saved answers, deadlines and account boundaries again. No placement, timetable, evidence of study or notification consent should be inferred from an older record. See [release exercises](tutor-release.md).

### Disable a feature

1. Stop outgoing notifications first. Follow the [dispatch shutdown and recovery steps](checkins.md#stop-delivery-or-roll-back). A restored device registration must never reactivate by accident.
2. Set the affected option to `off`. `GRADEMY_DECISIONS` disables the new decision ordering. `GRADEMY_PLACEMENT` pauses placement. `GRADEMY_ACADEMIC` pauses the timetable and assessment planner. `GRADEMY_CLASSROOM` pauses private practice goals from teacher feedback. These switches retain the underlying rows. Restart the local server or set them at build time for the Worker, rebuild, verify bindings and release the build.
3. Retain the migrated schema and preserve new writes. Verify a saved draft, submitted answers, manual handover, and an unrelated account before restoring the feature. Keep unsafe paths disabled until the failing test is reproducible and passes again. Rebuild with delivery disabled unless a separate, consented pilot is planned.

### Earlier releases

For **0.5.0**, take a recovery point and apply [0009_courses.sql](../migrations/0009_courses.sql) after all earlier migrations. It backfills permanent objective IDs, adds optional work and submission details, and creates a per-account schedule. It retains the flat topic list for existing clients. Test the migration on an isolated instance first. Run `node scripts/verify-worker.mjs` with the intended environment before deploying any prebuilt output. The build command also runs this check to catch a stale Worker or D1 target.

To disable local examples set `GRADEMY_CATALOGUE=off`. To switch off new provisional follow-ups and adaptive ranking changes independently, set `GRADEMY_ADAPTIVE=off`. Restart a local server or rebuild and deploy the Worker. These switches leave saved courses and work intact. Prefer the flags for a teaching rollback. Older Workers do not know about stable labels, sections or newer schedules. Avoid editing migrated courses on an older build. Retain the additive schema when reverting the Worker.

Apply the [study sync migration](../migrations/0008_study_sync.sql) before deploying 0.4.0. It adds one last-update row per active account on the first new study save and two fields for sharing. Existing family links default to counts only. The health check requires the table and both columns. The preceding Worker tolerates these additions. A rollback to 0.3.0 hides weekly views and will not advance the study cursor. Reload the dashboard after restoring the newer Worker.

The [teaching feedback migration](../migrations/0007_teaching_feedback.sql) adds two nullable fields to work. Existing lessons stay unlabelled. Apply it before updating the service. Health checks require both fields. Rolling back the Worker leaves these optional fields in place.

The [learning evidence migration](../migrations/0006_learning_evidence.sql) adds columns and connection status timestamps. Existing keys default to `legacy`. Previous marks remain stored and lose independent credit where their origin cannot be established. Apply migrations before switching the Worker. [The upgrade test](../test/upgrade.test.ts) covers an existing record and a write using the older column set.

`npm run test:worker` loads the prebuilt Worker into Miniflare on loopback with disposable D1 databases. It checks an upgrade from populated 0009, MCP clients, OAuth and browser journeys. To run one suite, append `-- upgrade`, `-- sdk`, `-- oauth` or `-- browser`. Tests that manipulate the SQLite fixture directly stay in `npm test`. No provider account is needed.

The browser suite needs installed Chrome or `npx playwright install chromium`. By default it runs against an isolated, in-memory server. `npm run test:local` extracts the packaged app to a temporary directory, creates a fictional account, restarts it and checks persistence. The test cleans up its own temporary instance. `npx tsx scripts/gallery.mjs` regenerates the screenshots from fictional in-memory records.

For a hosted test that you operate, set `GRADEMY_TEST_ORIGIN` to its HTTPS origin. This opt-in run creates synthetic accounts in the selected instance and removes them after the tests. Avoid running it against other deployments. Run `npx tsx --test test/journey.test.ts`, `npm run test:oauth` and `npm run test:browser`. Clear the variable afterwards. Repeated signups in a short window may encounter rate limits.

The release files are `public/grademy.zip`, `build/grademy-local.zip` and `build/SHA256SUMS`. Check both archives against their SHA-256 values. Generated packages, private study records and platform credentials do not belong in Git.
