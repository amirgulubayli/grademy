# Experience specification

[Plan](../PLAN.md) · [Landing page](mockup.html) · [Dashboard](dashboard.html) · [Interactive example](preview.html) · [Teaching](teaching.md) · [Sharing](trust.md)

## The public entry

Keep the first screen focused on one promise, one demonstration and two choices. Use the following launch copy once hosted access exists.

> **Studying with AI optimized for free**
>
> Start a lesson in ChatGPT. Pick it up in Claude. Keep your subjects, past papers and next steps together.
>
> **Get Started**　 **See us on GitHub**

Get Started scrolls to the guide on the same page. The second action opens the canonical public repository. Keep Sign in in the header. It leads to a separate dashboard. Keep student statistics off the public page. The next section demonstrates the same question across two hosts with a visible saved timestamp. Follow with supported connections, what stays private and self-hosting. Publish availability per tested plan and region. Until verified, label the demonstration and keep the launch claims out of public copy.

### Two ways in, one account

**Starting on the website**

1. Ask “Where do you study?” Show ChatGPT, Claude, Gemini, another tool and “Run it myself”. Remember this choice on this device. Never ask a visitor to understand MCP.
2. Offer **Connect** when an approved installation path exists. Beside it offer **Copy setup prompt**. Show what it copies, including the public source link and a manual alternative. The hosted option never asks anyone to clone code.
3. Open the chosen host's official listing or instructions. After the host asks permission, send the user to the grademy sign-in and authorisation page. Return them to that same host. A waiting browser tab checks connection status with its own authenticated session.
4. On success show “Connected to Claude. Continue there to start your lesson.” The secondary action is **View progress**. First-time empty state explains what the first saved check will look like.

**Starting inside ChatGPT or another AI**

1. The learner asks to set up grademy or selects the installed plugin. An available public guide can explain setup without account access.
2. If no plugin is installed, offer the verified directory link or platform instructions. Natural language alone cannot grant permissions. If the tool is unavailable, start a portable lesson now.
3. A protected action triggers authorisation. Use the same consent page as the website. Return to the unfinished request. Only report success after the host can read its authorised profile.
4. If the learner declines, continue without sync. Offer a handover at the end.

**Starting with an invitation** bypasses learning setup. The recipient sees who invited them, what would be shared and when it expires. Acceptance never silently enrols them in a subject.

### The copyable prompt

Build the source link from the verified release repository and tag. Never guess the owner, prompt a model to execute arbitrary repository scripts, or include private credentials. Hide the link until configured. Copy the following self-contained text with a final source line when available.

> Help me study with grademy in this chat. If you have an authorised grademy connection, check my current work and continue it. Otherwise show the official connection option if you have it. Let me decide whether to sign in. If you can't connect, start a portable lesson here. Ask only for the subject or material you need, teach one idea, then wait for my answer. Keep hints separate from independent work. End with a short handover if nothing was saved. Never ask me for a password or API key.

Use the [teaching brief](../skills/grademy/SKILL.md) when a host accepts longer instructions. A prompt must still be useful without browsing, directory search or external tools.

### Sign-in and recovery

- Offer a familiar identity provider and an email sign-in link with one account-creation and return flow. Returning users with a valid session can go straight to consent. Do not promise a single click when the host requires another approval.
- Show the instance, signed-in account, requesting app, requested permissions and a switch-account action. Separate optional analytics from connection approval. Ask for only the needed permissions.
- Default to studying when a lesson brought the person here. Offer “I’m here to help someone” with parent, tutor or teacher choices. Roles can coexist. A friend starts from an invitation.
- Preserve the specific return destination through authorisation. Denied, expired, signed into the wrong account, already connected, blocked by an administrator and waiting for the first sync each get a distinct remedy.
- Confirm **Connected** with a read probe. Confirm **Saved** with a server receipt. If the sign-in succeeds but the host callback fails, show **Retry connection** and retain the portable route. Never discard a draft to restart authentication.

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

**Overview** combines progress and what to do next. Show study time, questions, independent accuracy and active days above one chart. Changing the selected metric redraws the chart for the same period. Give each subject a row of daily squares, then show one recommended activity, its reason, expected duration and the nearest real deadline. Offer **Continue**, **Something else** and **Why this?**. If a timed paper is running, show the live deadline and resume it. Under that, show today's other commitments as a short agenda. Never manufacture urgency. Opening Overview has no side effects.

**Subjects** is for organising. Search the student's courses. A subject opens on the current topic, with a collapsible outline, source list, deadlines, notes, saved visuals and papers. Show what comes from an official source, what the learner changed and what still needs checking. A material can be replaced without silently rewriting an old question.

**Progress** occupies the centre of the bottom bar. Lead with suggested practice, a reason and a copyable prompt for every choice. Include the quick-start tutorial and the available time. Show later reviews below. Open detailed statistics from Overview or a subject. Default to a recent period. Offer date, objective and evidence filters. Use a chart with actual counts and a matching accessible table. Clicking any value opens the underlying attempts in History.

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
