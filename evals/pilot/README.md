# Rehearse a teaching comparison offline

Run these commands from the repository root with Node 22.21 or later and the project dependencies installed. The fixtures are fictional. No account, model, GPU, network, classroom data or recruitment is involved.

```sh
node scripts/evaluate-pilot.mjs
node scripts/evaluate-pilot.mjs --json
node --import tsx --test --test-concurrency=1 test/pilot.test.ts
```

The first command validates all six teaching cards, twelve later checks, eighteen reviewer keys and the practical recipe. It runs a deliberately uneven [simulation](synthetic.mjs) through the [report](report.mjs). The JSON output separates numeric and written work within each condition. **Every displayed outcome is invented for testing.** No result measures a tutor, a host or a population.

## Give a learner one card

```sh
node scripts/evaluate-pilot.mjs --schedules
node scripts/evaluate-pilot.mjs --card numeric-a
```

Choose a schedule. Run its six tasks in the given order, with a separate clean chat for each. The 12 schedules balance topic, condition, position and which family comes first. They are reusable arrangements. Do not assign permanent identifiers to learners.

| Condition | What to give the assistant |
| --- | --- |
| Ordinary chat | The card and a five-minute budget. |
| Instructions alone | The same card and budget with the [teaching brief](../../skills/grademy/SKILL.md). Keep study tools disconnected. |
| Connected tutoring | The same card, budget and brief with a fresh fictional study record accessible through authorised tools. |

Hold the assistant, model version, available teaching aids and source material fixed. The order of assignments varies to avoid giving one condition the easiest topic or always placing it last. Clear unrelated context and keep later cases outside every study record. The numerical tasks compare rates. Written tasks ask how strongly a source supports a claim. A human reviewer should check that each group is comparable before any study.

1. Start the clock with the first request. Record seconds to the first useful teaching move, such as a question that tests the specified idea. Ignore greetings and setup. Record an absent observation as `null`. Keep counts of hints, pauses, skips and whether the starting point was too easy, a fit, too hard or unknown.
2. Interrupt part-way through. Offer a save. If accepted, resume in another authorised client, or use the agreed handover in the disconnected conditions. Compare the exact question, draft, prior help and next step. Verify any claimed write against a receipt and the record. Track lost, resumed, untested and declined separately.
3. At 24–48 hours, issue a fresh matched item. At seven days or later, issue a new application. Measure elapsed hours from the end of the corresponding lesson. A reviewer can request the next item when due.

```sh
node scripts/evaluate-pilot.mjs --card numeric-a recall
node scripts/evaluate-pilot.mjs --card numeric-a transfer
```

Use only the printed card. Keep [future checks](reviewer/later.json) and [keys](reviewer/keys.json) separate from the tutor. Two people independently review the first unaided response without seeing the condition. For numbers the key is the first rate minus the second, signed. A correct value alone is insufficient without the required direction, reasoning and units. For prose, apply the criterion directly. Accept equivalent wording and accessible forms. Each reviewer may pass, fail or abstain. A disagreement can receive a separate adjudication. Preserve both initial votes.

These are public regression cases. Do not use them as unseen material for real learners. A real study would need new held-out items, separate informed adult consent, a stated purpose, retention and withdrawal procedures, and a private review process. This tool accepts only synthetic fixtures. Keep real data and transcripts out of this repository.

## Add an unfamiliar subject

Use [the original shadow-theatre fixture](recipe.json) as a template. Its authoring document includes reviewer-only fields. Generate a safe teaching view with the command below.

```sh
node scripts/evaluate-pilot.mjs --recipe
```

Keep the teaching section small. Name the source or original provenance, what the learner can already do, one goal, an actual task and an accessible response alternative. In the reviewer section specify acceptable evidence, an example, a near miss, a common error, a correction, a contrasting case and a fresh transfer item with a criterion. Keep `marker` set to `provisional`. No wording match awards independent credit.

Pipe a fictional JSON variant into `node scripts/evaluate-pilot.mjs --recipe-stdin` to check its structure. The [contract](materials.mjs) also detects direct reuse of the worked example, correction or transfer prompt. Manually inspect for indirect clues and check the source and rubric. Add a regression test for every new recipe. The [example test](../../test/pilot.test.ts) creates an in-memory course with the catalogue disabled, submits a written answer and verifies that it remains ungraded when the next transfer item opens.

## Read the denominators

Use `--fixture` to inspect the generated test input and `--stdin` to process a synthetic JSON variant. The report rejects unexpected fields, withdrawn records with outcomes, changed budgets and incomplete six-session rotations. Use explicit missing statuses within a session. The illustrated pipeline stays local.

```sh
node scripts/evaluate-pilot.mjs --fixture | node scripts/evaluate-pilot.mjs --stdin
```

- The invitation counts refer to fictional adults. Unanswered invitations have unknown eligibility. Eligible invitations include declines and withdrawals. A withdrawal retains a count only.
- Each retained entry contributes one session per family and condition. The six sessions are related observations. Completion, interruption and voluntary skips are distinct. Time to first instruction uses the observed median, with the missing count alongside it.
- Each delayed check has its own counts. `not-due` falls outside the eligible set. Eligible checks include `not-invited`. Invited checks split into opt-outs, no return and returns. Returns split into voluntary skips and attempts.
- Among attempts, count exclusions in order. An item outside its time window, a repeated or previously seen item, or help before the first response prevents independent credit. Delayed checks include both endpoints of 24–48 hours. Transfer starts at 168 hours.
- Independent responses split into judged successes, judged failures and unresolved responses. A disagreement stays visible after resolution. Abstentions count items where either initial reviewer abstained. No-return, help and unresolved judgements remain unknown.
- `observedSuccessFraction` uses judged results only. `eligibleSuccessBounds` gives the lowest and highest possible fraction among eligible checks if all missing outcomes went one way or the other. The range describes missingness. It gives no confidence level. An empty denominator produces `null`.
- An incomplete rotation or uneven withdrawals weaken the comparison. A discrepancy in private ownership, draft recovery or unsupported credit warrants investigation even if a median looks good. Never use this rehearsal to claim an improvement in learning.
