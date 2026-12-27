# Experience specification

[Plan](../PLAN.md) · [Landing page](mockup.html) · [Dashboard](dashboard.html) · [Interactive example](preview.html) · [Teaching](teaching.md) · [Sharing](trust.md)

## The public entry

**Get Started** leads straight to a choice of assistants and one prompt. The page explains where to send it before the visitor copies it. The lesson example lets visitors try a teaching method before taking it into their own chat. **Sign in** opens the account area and **See us on GitHub** links to the public repository.

### Two ways in, one account

1. **From Grademy** — A student signing in from setup returns to the same assistant and prompt. The journey preserves a recognised teaching method, a NotebookLM format or a choice to study without connecting. It carries no example answers, credentials or arbitrary return address. A new student can also open setup from **Account → AI connections → Connect an AI**.
2. **From a chat** — The student can copy the prompt first. When the assistant requests access, Grademy asks the student to sign in and review the permissions. Setup help provides the server address and instructions if the client needs them.

On returning to setup, the student sees what the selected connection has actually done. Having permission, reading work and confirming a save are separate events. If saving is paused or the assistant has read-only access, the page explains how to keep the next lesson. A student can always view Progress without a connection.

Ordinary return visits open Progress for students and the relevant workspace for a parent or teacher. Invitations, active exams and links to specific work take priority. A role alone never gives access to a student's data.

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

**Progress** is the first student screen and the centre tab. The seven-day record and two recent items come first. A student with no lessons yet sees saved subjects as they arrive, with the option to add the first one by hand. Links from a subject or saved answer open and focus the relevant practice suggestions. Other visits leave practice and reminder settings folded. A due check-in appears when relevant, and a timed paper in progress takes priority.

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
