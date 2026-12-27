# Experience specification

[Plan](../PLAN.md) · [Landing page](mockup.html) · [Dashboard](dashboard.html) · [Interactive example](preview.html) · [Teaching](teaching.md) · [Sharing](trust.md)

## The public entry

**Get Started** opens the setup prompt immediately. **Sign in** opens the account area. **See us on GitHub** links to the public repository. The landing page links to a single setup screen with a choice of assistants.

### Two ways in, one account

1. **From grademy** — After sign-up a student chooses an assistant and copies one prompt. The same screen is available from **Account → AI connections → Connect an AI**. Returning students land on Progress. Invitations, active exams and links to specific work keep their destination.
2. **From a chat** — A student can copy the prompt first. When the assistant requests access, grademy asks the user to sign in and review the requested permissions. Return to the same conversation. If the client requires manual setup, show the server address and host instructions on request.

When setup regains focus, check for a signed-in session and the selected connection. Show approval, a successful read and a confirmed save as separate events. Keep **View progress** available without requiring a connection. A parent or teacher goes to their own workspace. A role alone never gives access to a student's data.

### The copyable prompt

[Setup](../src/web/setup.ts) builds the prompt from the instance origin, selected host and optional teaching example. The lesson link carries only a recognised method. Clearing it restores the default prompt. It contains the public repository link and no account data, query string or credentials. Keep the text behind **View prompt**. Ask one question using the learner’s existing material. Request permission before saving. Use the [teaching brief](../skills/grademy/SKILL.md) for more detail.

**Setup help → Use without connecting** provides a portable lesson and a recap the learner can review. NotebookLM has a separate guide and format prompt.

### Sign-in and recovery

The hosted service offers Google first. **Other sign-in options** reveals the private sign-in key and registered passkey options. Choosing Google verifies identity first. A new learner then confirms a nickname, role and agreement to the terms. A returning learner goes to their previous destination. An existing key user signs in first to link Google in **Sign-in and security**. Creating a key displays it once. Keep credential entry on the sign-in page and keep AI approval separate.

## Native workspace

A named project per subject is optional. A first conversation should work before any folders exist. Use project instructions only for durable teaching preferences, the selected subject and how to fetch current work. Keep changing deadlines, scores and activity in the authorised record.

A student organising Physics could use this layout.

```text
Physics · A level
  Start here       Course scope, specification year and source links
  Lessons          One conversation per useful topic or continued session
  Practice         Short checks, corrections and reattempts
  Papers           Frozen attempts and links to results
  Materials        Selected notes, diagrams and source references
```

This is a logical organisation. If a host lacks folders, provide short conversation names and an index in the subject record. Give the student a copyable project instruction and offer native setup only where the client explicitly supports it. Never assert that a project or file was created without confirmation. Avoid one project per question.

> When I study here, use my linked Physics course. Check the latest saved work before continuing. Preserve the active question unless I ask to switch. Keep my first attempt separate from later help. Use my course sources and show me where to find them. If disconnected, tell me what won’t sync.

## Where each interaction belongs

| Task | In the chat | In grademy |
| --- | --- | --- |
| First lesson | Teach and check one idea immediately. | Store the confirmed course and evidence when authorised. |
| Short question | Ask, wait, give specific feedback and offer a fresh check. | Reopen the exact wording, original response and revision. |
| Visual explanation | Use a native graph, sketch or supported widget. | Preserve the meaningful parameters, units and interpretation. |
| Work on paper | Ask for the relevant page or photo, confirm an uncertain reading. | Preview, crop and attach to the right attempt if selected. |
| Timed mock | Agree the paper specification and open the issued attempt. | Own timing, navigation, drafts, submission and later review. |
| “Why this?” | Give a one-sentence reason tied to a date or attempt. | Show the relevant evidence with correction controls. |
| “Show my last test” | Search authorised history and explain the saved result. | Open the same result by ID without regenerating it. |
| Share progress | Explain the available scopes. | Preview, confirm, invite, inspect access and revoke. |

## A small website with detailed views

**Overview** compares study time, questions, independent accuracy and active days for the selected period. Changing the metric redraws the chart. Each subject has a row of daily squares. Show study habits and the workload due in the next seven days.

**Subjects** is for organising. Search the student's courses. A subject opens on the current topic, with a collapsible outline, source list, deadlines, notes, saved visuals and papers. Show what comes from an official source, what the learner changed and what still needs checking. A material can be replaced without silently rewriting an old question.

**Progress** is the first student screen and the centre tab. Lead with a seven-day record and two recent items. Filter by subject and open the underlying work from a row. With no work yet, show the subjects the tutor has saved or offer account setup and manual subject entry. Keep practice prompts, time budgets and reminder settings folded until requested. Show a due check-in when relevant. A running timed paper takes priority.

| Measure | Definition and display |
| --- | --- |
| Independent checks | Correct eligible attempts over all eligible independent checks in the period. Show count and denominator together. Keep assisted, unknown and pending marks separate. |
| Coverage | Distinct objectives checked over confirmed objectives in that course version. Hide the fraction for an unbounded subject. |
| Retention | Later unaided checks passed over eligible delayed checks. “No follow-up yet” is useful information. |
| Effort | Show planned, timed, self-reported and estimated minutes separately. Deduplicate overlapping intervals. Never use chat age or message count as study time. |
| Next week | Compare remaining activities with available blocks. Show a range, its assumptions and the option to edit availability. |
| Course readiness | Show evidence by topic and exam conditions. Keep grade predictions out until calibrated on comparable papers. |

**History** is for retrieval. Search by phrase, subject, source, date, artifact type, provider and help level. Compact chronological rows expand into the question, source version, original answer, marks, annotations, hints and the next step. Distinguish incomplete, submitted, awaiting review, checked and superseded items. Show **Resume**, **Improve this answer**, **Try a fresh version** or **Ask my AI** according to state. Pins and exports must preserve the original. Completed papers appear in their subject and under History → Papers.

**History → Papers** keeps new practice and submitted papers together. Choose a subject, duration and whether notes are allowed. Preview the question coverage before starting.

**Sharing** shows what a friend, parent, tutor or teacher can see before an invitation goes out. Include the current access list and an action to revoke each grant.

**Account** holds connections, workspace instructions, preferences, data, notification quiet hours and instance status. Show which hosts have access, last successful sync, what was exchanged and how to disconnect. When someone also supports learners, place the workspace switcher here and in the header.

## Visual direction

Use the lowercase grademy wordmark, warm paper (`#FFF8EF`), dark ink (`#241B17`), white work surfaces and Nunito with a rounded system fallback. Use coral for the primary public action, berry for progress, mint for confirmed outcomes and butter for a hint. Label every state in words. Use the existing six-stroke brand asset only after checking redistribution rights.

Aim for an editorial landing page and a precise activity log. One strong typographic heading, thin rules, compact action rows, no grid of unrelated metrics. Keep the key question in view. Use a single bottom bar for Overview, Subjects, Progress, History and Sharing on desktop and mobile. Keep the account switcher beside the wordmark. Separate rows with fine rules and align figures by column. Keep charts and totals directly on the page. Put filters in a sheet, open an attempt full-width on a phone and restore list position on return.

Test at 360, 390 and 1280 pixels, 200% zoom, keyboard only and reduced motion. Aim for 44px touch targets, visible focus, readable equations and a text equivalent for every chart. A resuming user should never have to dismiss a feature tour.
