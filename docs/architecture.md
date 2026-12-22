# Architecture and record contract

[Plan](../PLAN.md) · [Supported paths](integrations.md) · [Privacy](trust.md) · [Synthetic test record](../examples/handover.json) · [Learner handover](../examples/continue.md)

The shipped system uses a Worker with D1 or a local Node process with SQLite. Plans are computed when the client reads the record. See [hosting and verification](hosting.md). The remaining sections describe the longer-term design.

**Proposed design.** One application, one relational database and a small scheduled worker using the same code. No AI gateway, vector database, agent swarm or always-running model is required.

```text
Native AI assistant                    Browser
  teaching brief and tools               Progress, History, papers, sharing
         |                                       |
  authenticated MCP                         web endpoints
         +-------------------+-------------------+
                             |
                account and scope checks
                             |
           courses / work / assessment / planner
                             |
           PostgreSQL + private attachment storage
                             |
           deadline and review worker, optional reminders
```

Use TypeScript end to end, a small Nuxt web application with server routes, a maintained MCP SDK and PostgreSQL migrations. Start with one deployable and a scheduled task. Use the same PostgreSQL database in local Compose to avoid testing two persistence engines. Keep storage behind a narrow interface for a local directory or managed private objects. These are initial engineering choices, open to change after the first end-to-end test.

## Future repository layout

| Proposed path | Owns |
| --- | --- |
| `apps/web` | Website, OAuth handoff, dashboard, paper runner, sharing, web endpoints and the remote MCP route |
| `packages/core` | Course types, assessment transitions, evidence and a pure recommendation function |
| `packages/storage` | Migrations, scoped queries, permissions, exports and local storage |
| `packages/mcp` | Tool schemas, permission checks, host capability negotiation and response budgets |
| `skills` | Shared teacher instructions and conditional subject, marking and planning guidance |
| `hosts` | Small, release-specific provider packages, instructions and validation fixtures |
| `widgets` | Accessible renderers shared by web and compatible hosts |
| `evals` | Synthetic tasks, expected decisions, replay fixtures and opt-in provider runs |
| `deploy` | Compose, configuration examples, backup and upgrade instructions |

Add directories only with the first working slice that needs them.

## One record, several views

| Entity | Minimum durable facts |
| --- | --- |
| Account and workspace | Account ID, chosen instance, locale, time zone, active context, export and deletion state |
| Grant and connection | Requesting client, relationship or class membership, allowed actions, subject scope, expiry, revocation and audit reference |
| Course edition | Source version, learner amendments, published or provisional scope, objectives, dependencies and assessment rules |
| Commitment | Linked course, title, date or exact instant, zone, confirmation, duration and lock state |
| Study session | Owner, course edition, current objective, active item, last event sequence, pending question and short resume summary |
| Work item and version | Stable ID, type, immutable content at each revision, author, source reference, rendering parameters and visibility |
| Attempt | Issued item version, original response, conditions, assistance, timestamps, state and optional parent attempt |
| Assessment | Attempt ID, rubric, outcome, criterion evidence, confidence, marker kind, superseded assessment and effective status |
| Recommendation | Policy version, source revision, objective, reason, evidence references, time budget, next review and dismissal |
| Sharing | Explicit scope, recipient, expiry and revocation. Relationship names never substitute for checked grants. |

The model can propose a course, question or interpretation. Server code resolves identity, validates transitions, timestamps accepted events, calculates objective scores and projects progress. A client cannot set its own mastery, verified identity, official-source status or elapsed exam time.

## Small MCP tool surface

Proposed names, subject to host review. Web and MCP use the same application functions. Derive the actor from credentials. No model-supplied user ID may confer access.

| Operation | Permission | What comes back |
| --- | --- | --- |
| `get_study_context` | Read authorised study summary | Last known revision, current task, budget, relevant constraint, resume question and applicable preferences |
| `get_next_action` | Read plan | One action and reason computed from the latest revision and time budget |
| `save_course` | Write course after confirmation | New or updated course edition, scope and unresolved sources |
| `save_commitment` | Write schedule after confirmation | Confirmed date and any conflicts. External calendar writes are separate. |
| `issue_activity` | Create work | Stable question or visual version, candidate content and attempt ID without the answer key |
| `save_checkpoint` | Write active work | Draft or resume receipt with version. No grading side effect. |
| `submit_attempt` | Submit owned work | One sealed answer and either a checked deterministic result or pending assessment |
| `propose_assessment` | Add review to submitted scope | Provisional evidence, uncertainty and discrepancy status. No teacher impersonation. |
| `find_work` / `get_work` | Read personal history | Bounded summaries, then one selected item and allowed versions |
| `prepare_paper` / `open_paper` | Create paper / read candidate link | Validated blueprint or owned launch target. Opening the link never admits a timed attempt. |
| `save_resource` | Save selected source | A provenance record or private attachment reference with visibility |

Start with context, course, commitment, issue, checkpoint, submit and history. Add the others as needed. Keep share approval, deletion, account changes and starting a timed exam in explicit first-party controls. Write tools expose side effects and request confirmation as the host requires. Give supported clients typed results and a useful text equivalent. Host-specific widgets cannot be a dependency of core tools.

## The handover protocol

1. On an explicit study request, call `get_study_context` with an optional subject and budget. Authorise the connection against the selected instance. Return a bounded brief, with large assets fetched only on request. No hidden collection of unrelated chat messages.
2. Prefer one read at the start and one write per meaningful state transition. Don't persist every token or conversation turn. A draft is a draft. If the user changes subject, keep the original session resumable.
3. Each write carries an operation ID and expected version for the affected item. A transaction checks ownership, expiry, state and version, persists the result and returns a receipt. The same actor, operation ID and payload return the original receipt. Reject a different payload with the same ID. A unique constraint also prevents two submissions for one attempt.
4. Derive an effective evidence view from accepted attempts and assessments. Recompute the next action after material changes. Publish the new revision only with a committed change. Store the reason and policy version. A projection behind the record shows **Updating**, never a fabricated result.
5. Refresh browser views after writes, on focus and through a lightweight event stream or polling while open. Another AI reads the current version at session start and before a consequential write. An already open chat doesn't automatically rewrite itself.
6. If two clients edit one draft, reject the stale save, show both versions to the owner and offer to keep either or copy the newer work. Never let an old tab overwrite a submission. Retry a lost acknowledgement with the same operation ID.
7. If connection is lost, keep a recoverable local draft where the client supports it. Otherwise produce a portable summary. Importing text or JSON creates a proposed checkpoint with unverified origins. It cannot create a trusted score, teacher decision or record for someone else.

### Two different types of evidence

An answer checked by a stored key under recorded conditions can support a measured result. A chat assessment or a pasted summary is a useful observation with a different provenance. Record hint exposure from the issued activity and the host's report. When outside help is unknowable, show **No hint recorded** or **Help unknown**. Treat contradictory evidence conservatively. Distinguish later retention from a same-day repeat. A corrected mark replaces the effective mark without deleting the original decision.

**Example.** A learner types 12, then retries with help and gets 9. Two attempts exist, one assisted. A fresh check later receives 8 with no recorded hints. The independent tally is one correct from two eligible checks. Export only the learner-facing checkpoint, never the test record with the evaluator key. The assisted result never enters that denominator. See the [fixture](../examples/handover.json).

## What to retain

| Object | Default | Retrieval |
| --- | --- | --- |
| Check, exam response, marking, hints and revised answer | Save when the learner uses authorised progress tracking | Exact original and version chain, including question-only work |
| Free conversation or live audio | Exclude | Student may explicitly save a note or short excerpt |
| AI-created graph or app | Save approved structured state, units, accessible description and version | Re-render with a supported component or show the saved explanation |
| External artifact or notebook | Keep selected link and source metadata | Flag unavailable or expired links. Never promise to archive provider-only content. |
| Notes or uploaded pages | Only the selected item with permission and source location | Owner-only retrieval. Retain the question if a source is removed, redact dependent private extracts. |
| Private practice | No learning record, plan change, sharing or analytics | Explain the host's independent history settings |

## Running the same software in two places

**Hosted.** One stable HTTPS origin, delegated sign-in, managed database, encrypted private object storage, per-user limits, backups, restoration drills and logs stripped of content. Use separate development, test and production credentials. Keep the existing service and its data outside the new instance.

**Laptop.** A single Compose profile starts the app and database on loopback with durable volumes and a one-time local owner setup. Provide a tested backup, upgrade and restore command before calling this supported. A local adapter can serve a compatible desktop client. Local mode needs no grademy cloud account or central reporting. A cloud assistant may still process the content the learner sends it.

**Self-managed online.** Require an authenticated HTTPS origin for remote clients. Supply registration and redirect instructions for each supported host. External AI clouds usually can't connect to a laptop's localhost. A sleeping laptop cannot run reminders or serve a remote lesson. Read the last confirmed checkpoint after a restart. No automatic public tunnels.

**Moving.** Export a versioned manifest, courses, work, evidence provenance, attachment checksums and portable summaries. Preview the import, deduplicate by origin ID, quarantine unknown types, verify counts and keep the original intact until the student confirms. Never transfer sessions, connection secrets, sharing grants or an inherited verification badge. Reconnect assistants explicitly.

## Operating the free service

- Do not relay chat or borrow a subscription token. Reasoning runs in the chosen host. Background work is ordinary scheduling and projection. No hosted generative fallback is assumed.
- Budget database, attachment storage, egress, transactional email and support. Track aggregate spend and cost per completed study session separately. Set storage limits and soften optional jobs before affecting saved work. No payment prompt.
- Restrict attachments by size and type, scan before distribution, isolate untrusted previews, and treat retrieved text as content, never executable instructions. Never accept arbitrary model-supplied code, secrets or external destinations.
- Back up and test restore. Support connection revocation, scoped audit records, content deletion and incident response. Rate-limit invitation creation, imports and costly writes. Enforce identical access checks for search, exports, attachments, direct URLs and cached reads.
