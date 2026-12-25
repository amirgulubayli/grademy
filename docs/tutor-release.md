# Tutor release exercises · 0.6.0

[Use the tutor](guide.md) · [Connect an assistant](mcp.md) · [Upgrade or roll back](hosting.md#upgrade-to-060) · [Check-ins](checkins.md)

Use a disposable account. Keep real names, private papers, account keys and notification endpoints out of examples and test reports. The local test suite supplies its own fictional records. A learner can use a text-only client, a supported interactive client or a manual handover.

For a self-contained run, extract the laptop ZIP and run `node start.mjs` with Node 22.21 or later. Open `http://127.0.0.1:4173`. A local MCP client can connect to `http://127.0.0.1:4173/mcp` with a separate connection key in its credential settings. The default plugin ZIP targets the hosted HTTPS endpoint. It cannot see the laptop database. Check the intended instance's `/api/health` before relying on newer tools.

## Try one week

1. Create a course with two topics. Tell the tutor where class has reached. Choose **Teach me now** or try one starting question. Ask for another format or stop halfway through a draft.
2. On a second authorised client, ask “I have five minutes. Where were we?” Check that the learner can continue the right step. A previous hint stays visible as help. Compare the same focus, time budget and account in Progress.
3. Set an exam for Friday at 09:00, a 120-minute preparation target and a 30-minute closed-book mock. Enter 30 minutes free on each of the four preceding days. Preview and confirm. Verify four blocks and zero minutes studied.
4. Make one slot busy. Check the shortfall before accepting the change. Report 20 minutes spent and ten remaining on an assignment. Check that a completed draft is separate from submission. Return it for revision from a test teacher account.
5. Choose **Plan mock**. Confirm the topics, permitted materials and mark distribution. Start the paper in History. Reload it, then ask a second connected tutor for help. Check the return link and the unchanged deadline. Submit a written response and record one concern against its actual criterion. Prepare a fresh repair set.
6. Set after-class check-ins on a day with a class. Save the class notes, add homework, then switch clients. A response alone adds no study time. Skip or pause the next check-in. Device delivery is optional and disabled by default.
7. Approve a single piece of class feedback for private practice. Check the teacher and family views separately. Revoke the grant. Export and import into a clean account twice. A restored schedule requires review and never restores a notification destination.

## Automated checks

Run `npm ci`, then `npm run check`, `npm test` and `npm run evaluate:pilot`. The shorter `npm run test:tutor` runs the targeted domain and server cases. For packaged, browser and emulated Worker runs, follow [Verify a release](hosting.md#verify-a-release). The examples below are regression cases. They show what each implementation protects.

| Phase | Exercise | Test files |
| --- | --- | --- |
| A · G01 | Compare the current action across dashboard and MCP. Honour a direct choice and one active paper. | [Decisions](../test/decisions.test.ts), [timer exclusion](../test/papers.test.ts) |
| A · G02 | Check prerequisites after a guess, correction, source change or later independent evidence. | [Decisions](../test/decisions.test.ts), [evidence](../test/evidence.test.ts) |
| A · G03 | Reuse an operation on retry. Reject stale saves. Recover the draft on a second connection. | [Two clients](../test/journey.test.ts), [personal papers](../test/personal.test.ts) |
| B · G04 | Offer a brief check, recent work, immediate teaching or a longer optional survey. | [Placement](../test/placement.test.ts) |
| B · G05 | Keep confidence, supported corrections and provisional judgements separate from independent credit. | [Placement](../test/placement.test.ts), [learning examples](../test/universal.test.ts) |
| B · G06 | Keep class position separate from the learner’s own checkpoint and prior work. | [Placement](../test/placement.test.ts), [classroom](../test/classroom.test.ts) |
| B · G07 | Inspect topic evidence and resume across viewport changes in the existing navigation. | [Placement browser journey](../test/placement.e2e.mjs) |
| C · G08 | Import or enter times, change an occurrence, handle holidays and read without booking. | [Timetable](../test/academic.test.ts) |
| C · G09 | Allocate before the cutoff. Protect pins, contiguous mocks and other deadlines. | [Reservations](../test/pins.test.ts), [browser plan](../test/academic.e2e.mjs) |
| C · G10 | Reconcile effort without double counting. Track draft, submission and revision independently. | [Time](../test/effort.test.ts), [assignment](../test/academic.test.ts) |
| C · G11 | Verify paper balance and provenance. Recover a timed attempt and practise a missed step. | [Personal papers](../test/personal.test.ts), [narrow screens](../test/tutor-plan.e2e.mjs) |
| D · G12 | Ask one relevant question. Respect a direct request, dismissals and a short visit. | [Check-ins](../test/checkins.test.ts), [class follow-up](../test/checkins.e2e.mjs) |
| D · G13 | Suppress obsolete prompts, duplicate deliveries and unapproved retries. | [Dispatch](../test/reminders.test.ts), [local load fixture](../test/checkin-load.mjs) |
| D · G14 | Check permission denial, opt-in, revocation and calendar fallback with a test browser. | [Check-in browser journey](../test/checkins.e2e.mjs), [device checks](checkins.md) |
| E · G15 | Count reviewed work separately from missing work. Revoke family access. Reuse only approved feedback. | [Classroom](../test/classroom.test.ts), [invitation](../test/sharing.e2e.mjs), [feedback](../test/classroom.e2e.mjs) |
| E · G16 | Upgrade existing data. Reimport without restoring permissions. Exercise operator switches. | [Upgrade](../test/tutor-upgrade.test.ts), [rollback](../test/rollout.test.ts), [Worker](../scripts/test-worker.mjs) |
| E · G17 | Validate new teaching examples, reviewer separation, balanced schedules, missing outcomes and withdrawals. | [Offline rehearsal](../evals/pilot/README.md), [evaluation tests](../test/pilot.test.ts) |

## Evidence still needed for wider claims

- **Native clients.** Run each host, plan and permission combination separately. Record the date, build revision, login method, host version where visible, read and write scope, declined save, direct question, placement and restart from a second authorised client. Confirm that an unconnected host returns an editable handover. A passing SDK test only exercises the protocol. See [earlier host observations](verification.md).
- **Phone delivery.** Use a consenting tester and an isolated service. Test denial, opt-in, a locked phone, account switching, quiet hours, an expired destination and a stale return link. Broker acceptance and on-device receipt are different measurements. Follow the [operator guide](checkins.md#operator-setup).
- **Learning.** A passing fixture cannot show a gain. For an approved adult pilot, compare ordinary chat, instructions and a connected tutor. Collect independent checks after 24–48 hours and a new application at seven days. Report invitations, opt-outs, each denominator, missing responses and disagreement. Keep identifying records out of this repository.
- **Release decision.** Hold an affected path if it leaks private work, awards unsupported credit, sends twice, loses work or fails a promised host journey. Disable delivery first where relevant. Fix the case and rerun it before making a public claim.
