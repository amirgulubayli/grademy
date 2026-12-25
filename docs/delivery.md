# Delivery backlog

[Plan](../PLAN.md) · [Experience](experience.md) · [Teaching](teaching.md) · [Architecture](architecture.md) · [Trust](trust.md)

Use [the release guide](guide.md) for current functionality. This backlog includes proposed work beyond the running beta. Each row is small enough to open as a focused issue. Sequence is a recommendation. Release gates are based on what a learner can finish. They are not a claim that a client has already passed.

For the 0.6.0 candidate, follow the [five-phase release exercises](tutor-release.md). The list below also contains older planning notes.

## 0 · Get a useful lesson before building infrastructure

**Available for review here.** Plain-text teaching brief, fictional handover, interactive walkthrough, provider constraints, repository checks and product decisions.

- Use the [evaluation cards](../evals/README.md) and the same brief in two fresh chats with a real revision topic and no sensitive data. Compare with the learner's usual unassisted prompting on a similar task. Note how often they had to redirect the teacher.
- Test an ambiguous course, an uploaded page, an incorrect answer, an explicit request for help and an interrupted session. Repeat with an essay or language task.
- Keep a small anonymised problem list outside the public repository. Convert recurring failures into original synthetic examples. If the brief itself makes studying harder, simplify it first.

## 1 · Personal alpha

| Issue | Depends on | Deliverable and acceptance |
| --- | --- | --- |
| A1 · Define the record | — | Implement course edition, objective, question version, answer, assessment, assistance and checkpoint. Replay the example into one independent miss, one supported revision and one pending question. |
| A2 · Run privately | A1 | One local database, explicit owner, migrations, seed fixtures and a clean restore. Two test learners cannot discover each other's work. |
| A3 · Connect the first host | A2 | Stable test endpoint, least-privilege OAuth, connection probe, context retrieval and revocation. Verify the host can read only the intended account. Test ChatGPT first, keep a portable route if access is gated. |
| A4 · Start from a source | A3 | Create a provisional course from a name or selected document, confirm a source and one deadline, start a relevant question. Unavailable browsing still yields a useful lesson. |
| A5 · Save one answer | A4 | Issue an item, save a draft, submit, give a correction and ask an unseen variation. Distinguish a real key from a model assessment. Retry a lost response with one result. |
| A6 · Recommend one action | A5 | Add a competing commitment, due recall and available minutes. Same recommendation in chat and Today. Editing a deadline changes the reason. A passive read never changes the plan. |
| A7 · Find and resume | A5 | Search History, see the original answer and help received, resume the exact next question at phone width. Wrong account and stale tab fail safely. |
| A8 · Switch AI | A6, A7 | Attach a second real host, initially Claude. Read the first host's question, answer once, then inspect the result in the first. Losing tools halfway offers a manual export. |
| A9 · Finish onboarding | A8 | Landing, copyable prompt, connection, invalid-return recovery and signed-in dashboard. Confirm the student gets a useful question before any long intake. Publish an honest compatibility matrix. |

**The release demonstration** uses one real user-controlled account, two actual clients and a second isolated test identity. Record consented, redacted interaction steps and matching server receipts privately. A mock client passing the same tests does not prove a provider connection.

### The first five working sessions

1. Run the portable lesson on the student's real topic. Choose three failures to observe. Build the A1 data example around them.
2. Implement A2 and the read side of A3. Try the actual host connection immediately. Treat provider eligibility as an early product risk.
3. Finish A3–A5 for one short-answer check. Exercise a duplicated write and an unreadable source.
4. Implement A6–A7 and resume from a second device. Confirm one decision owner for Today and chat.
5. Attempt A8 with a live second host, then revise A9 based on where a first-time tester gets stuck. Carry unfinished work forward. Do not start a new feature to disguise a failed handover.

## 2 · Free beta

| Issue | Depends on | Deliverable and acceptance |
| --- | --- | --- |
| B1 · Subject library | A9 | Editable source versions, notes, outlines, deadlines, history filters. Replace a source without rewriting earlier answers. |
| B2 · Practice and visuals | B1 | MCQ, written answer, graph and labelled diagram. Persist changed parameters. A missing renderer gets an equivalent text check. |
| B3 · Prepare a paper | B1 | Generate a blueprint and validate questions, marks, source labels and conditions. A preview doesn't start time or reveal the key. |
| B4 · Sit and mark | B3 | Start, draft, refresh, expire or submit, mark deterministic items, queue uncertain work and reopen. Two tabs cannot double-submit. |
| B5 · Explain progress | B2, B4 | Independent and assisted counts, coverage, due recall, time categories and uncertain workloads. Drill down to matching work. No false grade estimate. |
| B6 · Take your data with you | A9 | Export, import, deduplicate, disconnect and delete. Restore onto a fresh laptop without grants or credentials. |
| B7 · Open distribution | B5, B6 | Reproducible Compose release, official setup links, install and rollback guide, reviewed plugin submissions, accessibility checks, published privacy and support routes. |
| B8 · Operate sustainably | A9, before broad hosting | Backup restore, quotas, rate limits, outage copy, spend alerts and optional aggregate analytics with an off test. No billable model fallback. |

## 3 · Sharing and classes

| Issue | Depends on | Deliverable and acceptance |
| --- | --- | --- |
| C1 · Share safely | B5, B6 | Snapshot preview, device share and copy fallback. Test forwarded links, crawlers, wrong account, expiry, revocation and two simultaneous redemptions. |
| C2 · Family | C1, privacy review | Separate child links, restricted summaries, consent, withdrawal and recovery. A parent with two links sees only each approved subset. |
| C3 · Tutor | C1 | Opted-in learner list, selected attempts, proposed next steps and visible authorship. No silent schedule rewrite. |
| C4 · Class | C1, school review | Create two classes, enrol, assign, submit, review, publish and archive. A teacher of class A cannot read class B or private revision. |
| C5 · Safeguarding review | Before any applicable younger-user pilot | Verify age eligibility, guardian authority, accessibility, reporting and exit paths for each host. Keep unsupported flows unavailable. |

## 4 · Expand only after the core holds

Evaluate Gemini publication and Notebook source exchange separately. Add calendar imports, carefully scoped reminders, explicit notes export, optional desktop tools and community subject packs one at a time. A new integration needs a narrow permission set, a no-tools fallback, a withdrawal path and one useful task the existing product cannot complete.

## Acceptance script for each release

| Journey | Expected visible result | Failure that stops expansion |
| --- | --- | --- |
| New learner on phone | One useful question, ideally within two minutes, no technical vocabulary required | Connection loop, false success or lost input |
| One miss, one hint, later transfer | First answer preserved. Supported and independent counts differ. | A hint, passive read or retry earns new independent credit |
| Today versus History | Reason points to the exact item and correct course | Different clients recommend contradictory tasks from the same revision |
| Late deadline edit | One updated plan around pinned commitments | Dropped task, duplicate or invented appointment |
| No tools or quota left | A portable next question without the answer | Claims of background or saved work without a receipt |
| Two devices | Same item, conflict handling and one submission | Silent overwrite, reset clock or repeated mark |
| Revoke a person or client | Access ends, including search and links | Any cross-account or post-revocation disclosure |
| Clean installation | Documented install, export, restore and undo on a fresh instance | Dependency on a private service or an unlisted secret |

Use a real physics calculation, a source-based essay and an informal learning goal for coverage. Try 360px, 390px and desktop layouts, keyboard and screen reader navigation, reduced motion, offline recovery, missing tools and a slow callback. Label evidence separately as design, local, authenticated, provider-backed or released. Keep adoption claims separate from demonstrated learning outcomes.

## PC and training decision

The first useful PC workload is local evaluation. No fine-tune is required to ship the plugin.

1. Using approved read-only snapshots outside this repository, extract recurring situations, intent, corrections, counterexamples and desired behaviour. Track private source pointers separately. Exclude secrets, personal details, student records, material without reuse rights and unrelated implementation chatter.
2. Author synthetic test cases grouped by concept and source. Keep complete course families out of the development set to avoid near-duplicate tests. Record expected decisions and critical failures. Use human review for correctness and helpfulness.
3. Compare the ordinary assistant, a compact skill, and the skill plus structured context on the same tasks. Blind reviewers to the configuration. Track source fidelity, answer leakage, correct marking, unnecessary questions, handover fidelity, interventions and later unaided performance.
4. Improve the simplest failing component first. If a persistent task such as mapping an answer to a misconception defeats the rules, compare a small local classifier against retrieval and rules. Benchmark inference cost, latency, calibration and errors on held-out cases.
5. Train only with appropriate rights and purpose-specific permission, a documented baseline, sufficient clean examples, an explicit improvement target and a rollback path. A GPU is optional. A trained component would be a separate service or local tool, never an alteration of ChatGPT or Claude.

**Stop rule.** If a model cannot reliably beat the simpler approach on unseen material without increasing harmful errors or operational burden, keep the simpler approach.

## Public launch checklist

- Confirm the intended public repository owner, licence, brand rights, public safety contact and supported host list. Check the entire outgoing history for secrets and private artifacts.
- Publish the actual instance origin and tagged setup instructions. Keep a separate, synthetic reviewer workspace. Verify dates, regional eligibility, distribution policies and review status.
- Run clean installs and the actual cross-client journey. Record how to recover from a broken plugin release. A published repository and a directory approval are separate events.
- Keep cloud analytics optional. Verify a self-hosted instance makes no unsanctioned calls home. Provide account deletion and documented backup retention.
- Publish a concise compatibility table, known limitations and a short recorded walkthrough with made-up data. Remove unverified claims.
