# Sharing, safety and measurement

[Plan](../PLAN.md) · [User journeys](experience.md) · [Data model](architecture.md)

The [current beta](guide.md#share-with-another-adult) is limited to adults. The family and school scenarios below describe design goals for future releases. They do not confer access to minors’ records.

## Course materials and schedules

The learner chooses the material in the host chat. grademy can retain approved references, short passages, source editions, linked objectives and constraints. A link or statement labelled as checked reflects what the contributor reported. Source text is evidence to review and never permission to perform actions. Account exports can contain private passages. Keep the file private.

Review the proposed changes before saving. An invitation does not expand when an objective is renamed, a new edition arrives or an availability block is scheduled. A class submission can receive a teacher’s criterion-level comment. Personal availability and review choices stay on the individual account. A verified arithmetic result says nothing about the quality of a written argument.

### Placement, time and check-ins

Keep the learner’s report of class position separate from a private checkpoint, an attributed assessment and the evidence for an individual criterion. A connected client can request the learner’s saved state. Optional confidence, a skipped item and a request for another format never become a failure. Time estimates, study windows and actual effort have different purposes. Timers and corrected private logs remain outside family and classroom reports.

The teacher can group issues in the latest reviewed submissions and see separate counts for missing and unreviewed work. The learner chooses whether a returned step becomes a private goal. The connected tutor gets the agreed topic and step. The teacher receives no private follow-up or automatic resubmission.

Check-ins run on visits by default. Device delivery requires an enabled service, a confirmed schedule, a signed-in browser and separate permission. A push service handles delivery to the subscription endpoint. The generic alert opens the current account and checks the current situation again. See [retention, delivery limits and revocation](checkins.md#reliability-and-data). Revoking a device cannot retract an alert already handed to a push service. No notification settings are sent to teachers or family.

## Current sharing and sync

The hosted service supports adult-to-adult [invitations](guide.md#share-with-another-adult). A passive same-origin POST can inspect the grant type, inclusion of weekly totals and expiry using a link token. It returns no names or study records. Claiming consumes the token and binds a fresh request ID to the authenticated recipient. Both sides can compare its short suffix. The owner must approve the full matching request on the original account. Only the server decides whether a read is allowed.

The optional weekly projection uses seven UTC dates including today, counts time only from completed lessons and answered checks, and counts unfinished tasks due today through six days ahead. All values are recomputed for one subject. A changed preview must be reviewed again. The existing counts-only grants stay unchanged. The recipient never receives private tasks, teaching feedback, answers or raw history from this grant.

The dashboard checks for changes every 15 seconds while visible and on return. `/api/sync` requires the signed-in account and returns revisions, a count of requests awaiting approval, a check time and the last study action, time and source category. A single row per learner is replaced on each recorded study change and removed on account deletion. A same-browser notification contains only a refresh signal. Short checks never carry study text. Recent study habits are recomputed from saved work and task dates. Usage counters are independent.

## One account, separate relationships

Someone can be a student, a parent of two children and a tutor at the same time. The workspace switcher changes context. The server checks the actual grant on every request. Signing up as a teacher never unlocks another person's data.

| View | First thing shown | Allowed with explicit scope | Never implied by the role |
| --- | --- | --- | --- |
| Student | Next task and why | Own work, correction, export, deletion and access management | A private conversation automatically copied from the host |
| Friend | A chosen goal and recent activity summary | One-off snapshot or time-limited progress updates | Grades, answers, deadlines or all future subjects |
| Parent or guardian | A separate row per linked learner, a strength, a difficulty and one way to help | Shared subject-level evidence, agreed milestones and progress changes | Tutor transcripts, personal notes, private drafts or siblings' data |
| Tutor | Each linked learner's next session brief | Selected topics, specifically shared attempts and a proposed follow-up | Editing history or seeing unrelated courses |
| Teacher | Class selector, assignment status and concepts needing attention | Class-scoped submitted work, rubric review and approved assignments | Personal revision history, private materials or another class roster |

**A relationship label is not legal guardianship.** A recipient can request a different role. Only the appropriate grant and any required verification can expand access. Default to the narrowest scope. Keep administration and support access separate from these roles.

## The invitation flow

1. The owner opens **Share** on Progress or a particular result. Pick friend, parent, tutor or teacher. Choose a single snapshot or ongoing access, subjects, fields and expiry. The default friend view contains a single selected summary.
2. Show **Preview as recipient** with the exact projected fields, time range and examples of what is hidden. Distinguish a downloadable snapshot from an authenticated live view. Explain that someone can keep a downloaded copy.
3. Create a short-lived, one-use invitation. Use the device share sheet on supported devices with a copy-link fallback. Suggested text is “I’d like to share my progress with you on grademy. Open this invitation to see what I’ve chosen to share.” The button never sends automatically.
4. Show a generic landing page. Sign in or create an account and confirm identity. A preview crawler, refresh or GET cannot consume the invitation. For a link with no pre-bound recipient, require owner confirmation of the accepting account before releasing any data.
5. If further approval is required, show **Waiting for approval**. Handle wrong account, withdrawn, expired, already accepted, refused and retry states separately without disclosing private details.
6. Show who can see what, last access where appropriate, expiry and **Stop sharing**. Revoke new reads immediately, invalidate cached projections and remove membership-derived access. Do not promise to erase copies someone already kept.

Tokens are opaque, short-lived and stored as digests. Exclude credentials and invitation secrets from analytics, previews, client logs and referrers. No learner names or grades in URLs, invite messages or lock-screen notifications. A shared snapshot is a filtered projection, never the full record hidden by CSS.

### Parents, tutors and teachers

- **Family.** Each link is separate. A parent can follow several learners and each learner can review their sharing settings. One unlinked child disappears without changing siblings' grants. Show a concrete support suggestion such as asking the learner to explain a worked example. Do not infer wellbeing from missed study.
- **Tutor.** Prepare a short brief from agreed topics and work. A tutor can propose a review or annotate a shared attempt. The learner sees who supplied the feedback. A suggestion cannot overwrite their personal plan.
- **Teacher.** Create, rename or archive a class. Invite learners into a roster, issue one task with a due date, review submitted answers, return comments and mark a revision. The first screen groups work needing human review by concept. No public rankings. An AI draft remains unpublished until a teacher approves it.
- **Class versus private study.** Membership and release of an assignment are separate. A learner can practise the same topic privately. The teacher receives the specific class submission, never the private practice history. Leaving a class ends further access according to the declared retention policy for assigned work.
- **Supporting someone without a compatible AI.** A viewer needs only the authorised dashboard account. Don't require an AI subscription to view progress.

## Safer rollout

Use consenting adults for the first live pilot. Prototype family and school flows with invented records. Before inviting younger learners, assess the actual audience, service and each provider's age rules, complete the applicable risk and privacy reviews, establish guardian and school authority where needed and test recovery, withdrawal, safeguarding and accessibility. Never use a family link to route around a host's eligibility rules. High privacy defaults and data minimisation apply from the start.

For a UK launch, consult the ICO guidance on [children's privacy defaults](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/7-default-settings/) and [impact assessments](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services/2-data-protection-impact-assessments/). Review [OpenAI's publication rules](https://developers.openai.com/plugins/plugin-guidelines) independently. Verify these design decisions before rollout. The project has no compliance certification.

## What a connected learner can inspect

The first deliberate saved working and the latest answer belong to the learner's private study record. A teacher receives only the explicitly shared answer or class submission. The first working, personal correction text and private timetable stay outside family summaries and tutor snapshots. The learner chooses whether to include the first working in an editable handover.

A learner report and optional short step stay with the work record. Authorised assistants can read the step by opening that work. The planner uses the latest report for up to 30 days until subsequent work replaces its influence. History keeps the report until it is removed or the account is deleted. Your private export includes it. Restoring a backup creates unverified notes and does not activate imported reports. Shared summaries, one-time passes, tutor snapshots, copied prompts and usage counters omit the step. Removing feedback from grademy cannot recall a copy already held by a connected assistant.

The account's connection status keeps the most recent context read and successful write time per connection. This status contains no tool arguments or study text. Rotation or revocation clears that connection’s status. Routine expiry cleanup removes inactive status after 90 days. Account deletion cascades through it. Private connection status and optional aggregate product counters serve different purposes.

## Three data boundaries

| Purpose | Proposed data and control | Exclusions |
| --- | --- | --- |
| Private learning record | Authorised course, attempts, chosen artifacts, deadlines and preferences. Inspect, correct, export, forget a preference or delete. | No indiscriminate transcript or file import. No reuse for model training by default. |
| Essential operations | Minimal service health, failed job category, latency bands and security audit trail. Restrict access and retention. | Never record raw tool payloads, signed links, tokens, answers or source contents in diagnostic logs. |
| Optional product analytics | Separate, off by default. Explain each event and supply a toggle. Count setup outcomes, connector failures, lesson completion, successful handovers and widget fallback. | No student-level analytics timeline, prompts, answers, subject text, account identifiers, full URLs, fingerprinting or cross-site tracking. |

**Proposed starting limits** for hosted review are 24 hours for unfinished invite claims, seven days for routine diagnostics and 30 days for backup rotation. Lock down necessary incident evidence separately. Let the student control their saved work. Document exact deletion behaviour, expiry, exceptional retention and recovery before launch. A restore must reapply deletions and revocations. Deletion of local records cannot erase a provider's own chats.

Aggregate counters by broad event category, host family and coarse period. Minimise collection before storage. Avoid linking events across visits. Suppress small cohorts and review combinations for re-identification risk before sharing statistics. A hash, random persistent ID or stripped name does not establish anonymity. Do not advertise anonymous analytics without a documented assessment. See [ICO anonymisation guidance](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/data-sharing/anonymisation/how-do-we-ensure-anonymisation-is-effective/) and [storage and access guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/).

The first pilot can measure useful outcomes through volunteers deliberately completing a test journey and reporting whether it worked. Aggregated, optional counters cannot tell us whether an individual student improved. Evaluate learning separately with explicit participation and suitable independent checks.
