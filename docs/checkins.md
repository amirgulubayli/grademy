# Study check-ins

[Study guide](guide.md) · [Hosting](hosting.md) · [Contributing](../CONTRIBUTING.md)

A learner can open Progress, answer one question and pick up in a different connected tutor. This works with **Only when I visit**, the default. No notification permission, scheduled worker or background model is required. The hosted Grademy service supports opt-in Web Push. Self-hosted delivery is disabled by default. The automated checks below use a local collector. Physical phone delivery, locked-screen behaviour and hosted limits still require a consenting pilot.

## Set up a schedule

1. Sign in and open **Account and settings → Study check-ins**. After your first saved lesson you can also choose **Choose when** on Progress.
2. Choose **After my final class**, a few days and a time, a daily check-in or a weekly review. Add your timetable first for class reminders. For the after-class option, choose the weekdays when you want a prompt. The system waits five minutes after the last class and respects travel buffers. Without a class that day there is no class reminder.
3. Check your timezone and quiet hours. Preview the next two eligible times, then confirm. Previewing leaves your existing schedule unchanged. Editing a confirmed schedule also changes the times for a linked device. Saving a schedule alone never enrols a device.
4. Choose how to return. Progress and a connected tutor can show the question on a visit. **Download calendar times** exports up to two generic five-minute events. Your calendar controls alerts. This is a snapshot, so remove stale entries yourself after changes. Each link opens your current, signed-in Progress.
5. If the operator enabled delivery, **Enable on this device** will ask for permission on a compatible secure browser. You can decline and keep using Progress and the calendar. A new device replaces the old one. A device belongs to the current signed-in session. Signing out, changing accounts or revoking that session ends delivery to it.

On a compatible iPhone or iPad, [add the site to your Home Screen](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) and open it there before signing in. If the browser blocks permission, change its settings only if you want alerts. A compatible browser needs a secure context, a service worker, notifications and [PushManager](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe).

Use **Send a test** on the linked device outside quiet hours. The result reports what the push service accepted. It cannot prove delivery or that a person read an alert. **Pause check-ins** offers a return date or an indefinite pause. **Remove device** revokes the destination while preserving your on-visit schedule. A request already handed off may still arrive.

## What a check-in can do

A direct study request takes priority. An active timed paper, a running study timer, class or unavailable time holds routine prompts. When a question is useful, Progress favours a deadline that no longer fits, then a planned study block, a class follow-up or a review. A class with saved notes can ask only about homework. **Nothing set** resolves that class. **Five minutes** asks for a fresh short plan. If two recent sessions went by without work, the learner can restart or reconsider the plan.

**In 30 minutes** and **Next free slot** appear only within the useful window. A free slot needs a confirmed timetable opening. **Skip today** ends at local midnight. A weekly review can be skipped for that occurrence. A reply records a choice. Recording work, applying a plan, grading an answer and submitting an assignment are separate actions.

Connected clients read `get_check_in` or the check-in supplied on an unrestricted study opening. If the learner chooses, send `respond_check_in` with `id`, `revision`, the exact offered `answer` and a fresh UUID in `operationId`. Retry a lost acknowledgement with the same body and ID. Refresh a stale choice. A read-only connection can display the question. Only the signed-in browser manages consent, devices and delivery settings.

## Operator setup

Run the normal [installation and migration steps](hosting.md). The additive [0012 migration](../migrations/0012_checkins.sql) depends on the academic plan in 0011. Local startup applies migrations in order. Always use a disposable database for tests.

- Keep `GRADEMY_PUSH_ENABLED` unset for the ordinary deployment. This leaves delivery off and omits the Cloudflare trigger. No VAPID keys are needed for visits or the calendar.
- Use a private VAPID key pair dedicated to each instance. Keep the same keys across releases. For example, the [web-push CLI](https://github.com/web-push-libs/web-push#command-line) supports `web-push generate-vapid-keys --json`. Run it privately outside the checkout. Never paste keys, cookies or push endpoints in a tutor, public ticket or fixture.
- Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` to the base64url strings. Set `VAPID_SUBJECT` to the operator’s monitored `mailto:` address or HTTPS contact URL. The subject is visible to the push broker. Only the public key goes to the signed-in browser. Key rotation requires enrolling devices again.
- For Node, inject those three values and `GRADEMY_PUSH_ENABLED=on` into the server process at startup. The single process runs one bounded check per minute while awake. Keep the server running. A phone connecting to a laptop needs a trusted HTTPS origin. Loopback addresses on a phone refer to that phone.
- For Cloudflare, supply the three VAPID values as [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) on the isolated target. Set `GRADEMY_PUSH_ENABLED=on` in the build process before `npm run worker:build`. Inspect the prebuilt configuration for the right DB, three secret bindings and one [UTC Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) every minute. Follow the dry run and deployment steps in the hosting guide. The source config contains no key values. Trigger changes can take time to propagate.

Both runtimes require an explicit switch and complete configuration. A configured server still needs a learner-confirmed schedule, a direct permission tap and a live device session. The transport uses [Web Crypto Web Push](https://github.com/block65/webcrypto-web-push) with HTTPS broker restrictions and no redirects. Browser push providers may differ. A broker outside the allowlist cannot receive a message from this server.

## Reliability and data

- Quiet hours default to 20:30 through 08:00 local time. A missing clock minute advances to the first valid minute only for reminders. A repeated hour uses the earlier instant. An account timezone change holds delivery until the learner reviews the times again. Academic deadlines keep their source timezone.
- One routine handoff per local day across schedules and devices, plus at most one requested snooze. A deliberate test is separately rate-limited. Holidays, expired windows, current work, an answered occurrence or an active exam suppress queued prompts. Three expired, unanswered routine acceptances pause check-ins. A visit alone cannot renew them.
- The database holds up to seven upcoming routine slots per active rule. It refreshes after confirmed changes and on a bounded six-hour refill. Each tick checks recently changed timetables and claims at most eight ready jobs by default. Only jobs in the useful window and within 15 minutes of their original time can start. A two-minute lease protects preparation. The last conditional write rechecks consent, revisions, session and paper status. A lost pre-handoff lease can be reclaimed. A timeout after possible handoff remains ambiguous and consumes the daily allowance. Invalid or gone destinations are removed.
- The lock screen contains only the grademy name and **Your study check-in is ready.** The click opens `/app?from=checkin#progress`. The app checks current access and content again. The service worker has no fetch handler or study cache.
- SQLite or D1 stores the confirmed rule and timezone, reply and operational state, plus the session-bound subscription and label for a linked browser. Treat full database backups as sensitive. The learner export includes only a dormant rule template. A restored template requires review and separate consent. No subscriptions, delivery attempts or check-in answers go into family, friend or classroom views.
- Normal cleanup prunes responses seven days after their useful window and dispatch rows after 45 days, in batches of up to 100. Existing retry receipts expire after 90 days. A deleted account cascades through the reminder tables. No reminder contributes minutes, a grade or independent evidence.

### Stop delivery or roll back

Stop the Node process or disable the trigger and rebuild the Worker with the switch unset. Verify the resulting deployment has no trigger and no public delivery key on the signed-in settings page. Before re-enabling a restored or rolled-back instance, invalidate pending and leased jobs and remove previous opt-ins. On the isolated target, run these statements together using the database’s transactional batch facility.

```sql
UPDATE checkin_dispatch SET state='suppressed',ready_at=NULL WHERE state IN ('pending','leased');
UPDATE checkin_dispatch SET state='ambiguous',ready_at=NULL WHERE state='sending';
UPDATE checkin_settings SET revision=revision+1,schedule_version=schedule_version+1,refill_at=NULL;
DELETE FROM checkin_devices;
```

These statements intentionally remove all notification destinations for that instance. Preserve study records and the additive schema. Recheck a known lesson, the manual handover and a stale reminder link before resuming the pilot. Learners must opt in again.

## Reproduce the checks

```sh
node --import tsx --test test/checkins.test.ts test/reminders.test.ts
node --import tsx test/checkin-load.mjs
npm run build
npm run test:browser
```

The [load fixture](../test/checkin-load.mjs) uses ephemeral keys, eight fictional learners with one course each, 2,500 future jobs and a local collector that accepts encrypted requests. It exercises the actual scheduler with SQLite, then bundles the same path in workerd with disposable local D1. No external endpoint is contacted. The adapter counts one database call per batch and measures single-row reads with metadata. An example run on 25 December 2026 measured the following.

| Runtime | Due jobs | Elapsed | DB calls | SQL statements | Changed records | D1 reads / writes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Node and SQLite | 8 | 206 ms | 114 | 167 | 24 | n/a |
| Node and SQLite | 0 | 1 ms | 2 | 7 | 0 | n/a |
| workerd and local D1 | 8 | 820 ms | 114 | 167 | 24 | 219 / 80 |
| workerd and local D1 | 0 | 18 ms | 2 | 7 | 0 | 13 / 0 |

Each busy run handed the collector eight 4,096-byte payloads. One idle tick per minute at the observed row count would use roughly 18,720 D1 row reads per day. Refill, cleanup, longer histories, provider latency, account traffic and retries add work. Local elapsed time is a wall-clock measurement. Check actual CPU, invocation and row metrics against [Worker limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before sizing a pilot. These tests establish no hosted throughput, free-tier capacity or real delivery guarantee.

Before advertising any device, verify permission denial, an explicit opt-in, foreground and locked-screen receipt, an already answered return link, logout, account switching, revocation, a sleeping host and an expired endpoint with a consenting tester. Record browser, OS, revision and observed outcome. Leave the affected combination disabled if a privacy, stale-work or duplicate-send check fails.
