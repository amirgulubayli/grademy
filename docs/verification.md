# How we tested the universal tutor

These are checks on a software release and a small number of teaching interactions. They use fictional learners, courses and assignments. They do not measure learning gains.

## 0.7.0 practice and feedback

The [practice guide](practice.md) gives an example you can try. The following checks used fictional work.

| Check | What we observed |
| --- | --- |
| MCP and Progress | [Two tutors and a read-only client](../test/journey.test.ts) agreed on the selected objective, recovered a draft and kept the original hint after a revision. The dashboard showed the same decision. |
| Starting point | [Course tests](../test/coaching.test.ts) check priority topics, prerequisites, deadlines, overrides and changing direction. An approved priority can affect where to start. It cannot add marks. |
| Feedback | [Language cases](../test/universal.test.ts) cover alternative phrasing, unfinished feedback, skipping to a requested activity, a retry after a lost receipt, backup preview and a later check without hints. |

We also used the Gemini API with Grademy's MCP instructions and a small selection of read-only tools. The bridge called a local MCP server with synthetic data. In a first exercise the model had to request a lesson plan. Gemini 2.5 Flash Lite started exchanges in Portuguese, Japanese, Turkish and Spanish without supplying the learner's reply. In separate feedback trials it sometimes missed a Spanish plural error. With Gemini 3.1 Flash Lite, the same review guidance elicited a request for self-correction, acceptance of an alternative and a refusal to grade pronunciation from text. We also checked a debugging task, a historical source, a travel calculation and a prediction about shadows.

In a second exercise the model was free to call tools or answer directly. We offered `get_study_context`, `get_lesson_plan` and `get_work`. Gemini 3.1 Flash Lite retrieved the saved goal before the first question. In a fresh conversation after a submission it retrieved the answer and asked about the plural before giving a correction. These are individual observations from a test client. The tools and instructions available in a native app may differ. No live provider is called in CI.

### Try it across two chats

1. Connect a test account. Approve a Spanish goal of ordering two coffees in Madrid with help in English. Choose conversation practice.
2. Ask to begin. Check that the tutor gives you the first turn. Submit *Quiero dos café, por favor* as an open reply. Save it and leave before the feedback is recorded.
3. In a new connected chat say *I have five minutes. Pick up where we left off in Grademy. Go.* Check that the saved reply is reviewed. A useful response identifies what was clear and invites one repair.
4. Try another natural wording such as *¿Me pone dos cafés, por favor?* Check that it is considered on its merits. Make sure the first effort and any help remain visible in History. Ask for a fresh exchange later without the original cue.

## 0.6.2 first visit and teaching examples

[Public browser checks](../test/public.e2e.mjs) exercise the route from Get Started to a copyable prompt, including when the optional account check fails. They cover independent and hinted recall, changing teaching technique, resetting the prompt, downloading a guide and selecting all six NotebookLM outputs. [Prompt tests](../test/setup.test.ts) check the allowed lesson choices, chat-only fallback and exclusion of private URL values. [Sign-in tests](../test/google.e2e.mjs) exercise Google first and the alternative sign-in screen with a simulated provider.

## 0.6.1 account and setup checks

The [Google account tests](../test/google.test.ts) use disposable SQLite and Cloudflare D1 databases with simulated identity responses. They cover code exchange, browser and session binding, one-time confirmation, duplicate signups, key recovery, unlinking and account deletion. The [browser tests](../test/google.e2e.mjs) use the application’s account handlers and a simulated provider. They cover signup, returning to Progress, invitations, existing accounts, the assistant consent screen and rejecting an external return destination.

Run these checks with `npm test` and `npm run test:browser` after building. The [Worker suite](../scripts/test-worker.mjs) separately exercises an upgrade from a populated database, real OAuth grants to a test client and the connection indicators. To verify your provider settings, use an account you control on the exact configured HTTPS origin. Confirm the Google account chooser, check the first sign-in and return through a second sign-in. A redirect to the chooser alone only proves the first step.

## 0.6.0 release candidate

Use the [release exercises and evidence boundaries](tutor-release.md) for placement, schedules, effort, private classroom goals and reminders. Run the [offline evaluation](../evals/pilot/README.md) to rehearse the comparison and missing-outcome rules. Its numbers are fictional. Native signed-in host journeys, physical phone delivery and retention in consenting learners each require their own dated evidence. The earlier observations below do not certify this candidate.

## What was exercised

| Route | Observed | Limit |
| --- | --- | --- |
| MCP | Two SDK clients on one account resumed work across a draft, a hint and a submission. An isolated identity had its own study record. The browser tests exercised OAuth, consent, refresh and revocation. | A successful protocol test cannot establish availability in a particular consumer account. |
| ChatGPT and Claude | Both native web checks reached sign-in. The prompt, server, OAuth and fallback paths can be tested independently. | No authenticated native handoff was observed. |
| Gemini | The signed-in web interface tested did not expose Custom apps. Fresh temporary chats exercised the copy-prompt path. | A manual recap has to be brought back by the learner. No direct Gemini MCP session was tested. |
| NotebookLM | A corrected learning guide was added as text to a temporary notebook. A separate Studio prompt produced a quiz. The first answer and feedback were checked. An attempt was brought back manually. | The notebook generated four items after a request for three. There was no automatic sync or test of a second Google connector. |
| Web and self-hosting | The test suite covers role boundaries, course changes, narrow layouts, keyboard controls, draft recovery, weekly planning, papers, export, import and deletion. | The widget runs in a test bridge. Hosts may choose a text display. |

## A repeatable manual exercise

Give a fresh chat this fictional slide and ask for a choice of how to begin.

> New customers saw checkout A and made 20 purchases. Returning customers saw checkout B and made 30 purchases. The number of visitors is unknown. I need to write a short critique and have 12 minutes.

The plain Gemini response opened with the conclusion and explained both limitations. With the revised tutor prompt, the same request produced three timed choices. “Go” led to a single question. After an incorrect conclusion based on raw totals, the tutor asked for the missing quantity. The final recap separated the initial claim, the hint, the revision and an unanswered question.

An earlier prompt had revealed the solution too soon. A draft learning guide also used hypothetical numbers that **failed to reverse** the ranking it described. The counterexample was corrected before the notebook test. With hypothetical visitor totals of 50 and 150 the rates are 40% and 20%. The actual slide supplies no such totals. The server can check arithmetic through `check_worked_example`. The assistant must still use it appropriately and verify the source.

The notebook answer was rephrased as an equivalent question for a second chat. A first return prompt asked for details already provided. The revised prompt used them and asked about a changed case. Saving the attempt twice with one operation ID on the isolated Cloudflare installation created one unverified record and one next-day review. The temporary notebook and study account were removed.

## Reproduce the checks

Run [the release suite](hosting.md#verify-a-release). [Seven fictional courses](../evals/unseen.json) cover different kinds of work with the catalogue disabled. Tests advance a simulated clock for review eligibility. For a real comparison, use [the reviewer instructions](../evals/README.md) and separately collect opt-in results after a day and after a week. No such learner outcomes were collected for this release.
