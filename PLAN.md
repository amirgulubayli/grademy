# grademy · product and build plan

**Decision for the first release** · Put the lesson in the student's existing chat. Keep a small, private, portable record of their actual work. Give the website the jobs that require durable state, a reliable timer, careful comparison or explicit permission.

[Walkthrough](docs/preview.html) · [Experience](docs/experience.md) · [Teaching](docs/teaching.md) · [Architecture](docs/architecture.md) · [Integrations](docs/integrations.md) · [Trust](docs/trust.md) · [Delivery backlog](docs/delivery.md)

## What success looks like

A returning student can say “I've got twelve minutes” in a fresh conversation. Within one response the tutor retrieves the right unfinished work or picks one useful question, explains its relevance in a sentence and starts. A student can override the choice. After the answer they can check what was saved and why their next lesson changed.

The hardest test is switching AI halfway through a lesson. A polished home page cannot compensate for losing the question, repeating an answer or counting a hint as independent work.

## Decisions to build around

| Decision | Recommendation | Consequence |
| --- | --- | --- |
| Identity | One account can study, support someone and teach. The entry link sets the first view. | A parent following an invitation skips all student setup. A role label grants no access. |
| First use | Let people try the method before signup. Ask to connect when they want memory, or immediately on their explicit request. | No setup form before a useful question. One sign-in can create or recover a hosted account. |
| Where tutoring lives | Native assistant conversation with a compact, on-demand teaching brief. | No home-grown chat, model router or voice stack. |
| Where work lives | One versioned record on the student's chosen instance, shared by all authorised clients. | The student can find work even when they lose a chat or change subscriptions. |
| What survives | Preserve structured questions, answers, feedback, sources, selected artifacts, drafts, resumption and provenance. | Full conversations, whole file libraries and incidental prompts stay out by default. |
| Exam conditions | Casual checks stay in chat. Timed papers run on a dedicated page using a frozen paper and server clock. | A reconnect restores the same question and deadline. A different provider can discuss the result after submission. |
| Planning | A small, testable scheduler produces one reasoned next action. The AI expresses it and teaches it. | Cheap background updates, predictable results across assistants, no continuous inference. |
| Availability | Free hosted option first, identical open-source server for laptop or cloud. Manual handover works before pairing. | No Stripe, premium features, commercial model proxy or host lock-in. Operator still funds infrastructure. |
| Data | Sign in for continuity. Keep optional product measurement separate from private learning data. | Turning analytics off never removes tutoring, history or sync. |
| GPU | Begin with instructions, source quality, rules and evaluations. | No model training or GPU required to ship. |

## What carries over from the original product

These are design decisions informed by previous tutor development. The new repository starts independently. No previous code, conversations, datasets or student records are dependencies.

| Keep the behaviour | Simplify the implementation | First visible proof |
| --- | --- | --- |
| Notes become a real lesson | The assistant reads one selected source, cites its page and teaches from it. | An uploaded course extract leads to one relevant question. Unreadable pages are identified. |
| One continuing notebook | Store small, ordered work items with stable IDs. Host chats are windows onto them. | A phone photo or draft saved before any tutor reply opens in History. |
| Teacher leads the lesson | Short explanation, specific feedback, one next question. Load extra guidance only for the current job. | Returning learners skip greetings, intake and method selection. |
| Diagrams tied to the work | Store the data, units, labels and chosen parameter values. Use native rendering first. | A changed angle and the matching explanation survive a switch. |
| Original answer and revision | Keep the submitted answer, the exact correction and a linked improved attempt. | “Show what I got wrong last week” works in chat and History. |
| Course-aware recommendations | One calculation for chat, Today and the subject page. | A missed paper item changes all three views, once. |
| Delayed checks and uncertainty | Distinguish help, independent performance and later recall. | A delayed miss reopens review without erasing the earlier pass. |
| Plans respect real life | Keep confirmed dates, pinned work and breaks. Recalculate suggestions only. | Missing Tuesday doesn't complete it or duplicate the week. |
| Family and class review | Explicit access to limited summaries or assigned work. | Revoking sharing immediately changes what the recipient can read. |

Leave behind the always-on voice stack, custom drawing engine, sprawling setup wizard, billing, duplicate dashboards, leaderboards and any dependency on a single model. A feature returns only when a concrete learner task fails without it.

## The first useful slice

Use one illustrative physics objective and a competing deadline in another subject. Model both with the same general course format. Do not hard-code subjects in the service.

1. A student starts in ChatGPT or another supported assistant and gives a subject, a deadline and ten minutes. A usable starter lesson is also available by pasting text.
2. The student chooses to remember progress. They approve the connection, confirm the course and answer a question. The first attempt is wrong. A hint makes the second answer correct.
3. The tutor sets an unseen follow-up. The student opens a different authorised client. It reads the pending question and the assistance history, never the entire conversation.
4. The student answers independently. A retry caused by a bad connection makes one record. Today, Progress and History agree, and explain the next delayed check.
5. The student retrieves their original work, corrects a mistake in the record and exports it. A second account sees nothing.

**Ship that slice before expanding the widget library, building class management or training a classifier.** The first private trial should help someone revise for a real upcoming assessment.

## Four additions worth protecting

- **A private practice switch.** Try something without updating your record, plan or shared summaries. The AI provider's own data settings still apply.
- **A reason for every recommendation.** Open the exact previous attempt that triggered it, or correct the deadline that changed the order.
- **A second opinion.** Ask another authorised tutor to assess the original answer without showing it the previous grade first. Preserve uncertainty and resolve disagreement explicitly.
- **A five-minute exit.** When time runs out, save one concrete unfinished question and its state. The next session starts with work, never a generic recap.

## Scope and proof

The [0.6.0 release exercises](docs/tutor-release.md) map the current tutor work to tests, operator switches and the evidence still needed from real hosts, phones and learners. Verify the running service version separately from this source revision.

The free beta is running. The [user guide](docs/guide.md) describes what ships, including separate role views, a local build and a remote MCP server. This plan also contains future work. Browser and protocol tests can establish a saved handover. Measuring how well the tutor teaches still needs evidence from learners.

| Release | What students can actually finish | Expansion waits for |
| --- | --- | --- |
| Offline design preview | Try a teaching prompt, inspect a synthetic handover and explore a local mockup. | No live product claims. |
| Personal alpha | One lesson, a saved attempt, a deadline-aware next action, another client and a portable fallback. | Repeated authenticated handovers and isolation checks. |
| Free beta | Self-hosting, searchable work, a reliable paper runner, source-backed courses and a tested host connection guide. | Install from a clean machine and recover a real interrupted paper. |
| Shared beta | Friends, parents, tutors and classes through revocable grants. | Role-by-role privacy, safety and recovery checks. |
| Broader integrations | Richer visuals, calendars, notebooks, community teaching packs and additional hosts. | Capability tests and measurable learner value per integration. |

The [delivery backlog](docs/delivery.md) defines the build issues, evidence and stop conditions. The [platform matrix](docs/integrations.md) separates documented possibilities from verified product behaviour.
