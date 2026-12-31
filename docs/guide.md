# Study with grademy

[Get started](https://grademy.io/setup) · [Dashboard](https://grademy.io/app) · [Run locally](../README.md#run-locally) · [Host your own](hosting.md)

## Interactive questions in chat

Start a study thread with Grademy and name the topic. For example, “Start Methods 3 with a quick check on symmetry.” On hosts that support MCP Apps, the tutor can present choices, a classification grid or a written response. Use **Get a hint** for a cue or **Explain first** for a worked example. **Send answer to tutor** sends your response to the current chat. If the host declines the message, copy the prepared text instead. The quick check does not create an attempt in Grademy.

For tracked practice, approve a saved question. **Review with my tutor** asks the tutor to read the existing submission before moving on. You can still reply in plain chat. A host controls tool selection on each turn and can require a fresh mention or tool refresh. The server cannot pin itself to a conversation.

## Catch up across several courses

Tell your connected tutor which courses you’re taking and where you’ve fallen behind. Share a syllabus if you have one. It can review up to 20 new modules together, show dependencies and ask before adding them. A month such as April stays an exam window until you confirm a date. Your degree and year are optional and appear in the approved course sources.

Open **Progress → Timetable and assessments**. **Moodle and university calendars** accepts a private iCalendar export URL on supported sites. Keep the URL out of chat. Review busy times before adding them. For Moodle deadlines, select the course and estimate the work. Refresh manually or allow checks when opening the timetable. Changes to saved homework need separate review. Disconnecting stops checks and keeps approved entries.

**[Moodle sync](moodle.md)** checks selected courses in the background. Enable hourly deadline checks separately on a Moodle calendar. You can also [bring an outline from your browser](extension.md).

**Import a Moodle course** works where your school permits web service access. Use a school-authorised token in the dashboard only. Review section names before adding a subject. Grades, files and submissions stay in Moodle. If access is unavailable, share selected materials with your tutor or import a calendar file.

Under **AI connections** you can allow short lesson notes for up to an hour. This applies to every chat using that connection. Stop it there or pause AI saves. Your assistant still needs approval for changes to courses, plans and answers. A connected assistant needs to call the tools to sync. Check History to see what was saved.

## A first session

Start with one thing you want to do. [See a five-minute language lesson and other examples](practice.md). For an existing course you can change a topic’s practice approach in **Subjects → Update course → How to practise**.

1. [Get started](https://grademy.io/setup), choose your AI and select **Copy this prompt**. Paste it into the chat where you want to study. If you [try a lesson](https://grademy.io/#try) first, **Try on my topic** brings the teaching method into your prompt without copying your example answers.
2. If you’re connected, the tutor can start straight away. Otherwise, follow the steps beneath the prompt. The link in your chat opens the same page, so you can skip straight to **Copy address**. To try a lesson without saving, tell the tutor what you’re studying. Keep sign-in keys out of chat.
3. Sign in to Grademy and review the permissions before approving. You can choose Google or open **Use a saved key** for a passkey or private sign-in key. New users confirm their name, role and agreement to the terms. If you create a sign-in key, store it in a password manager while it’s visible.
4. Tell the tutor what you’re studying, share a worksheet or pick up an unfinished question. For a new course, check the suggested subject, topics and any dates before agreeing to save them.

**Already studying here?** Sign in with your existing method. Open **Account → Sign-in and security → Link Google** and confirm which account to use. This keeps your work together. You can add a passkey, create a backup key or remove Google after saving a key. Google sign-in does not grant your AI access.

**Access approved** means the assistant has permission. **Connected** means it has read the study record. **Saved** includes the time of the last confirmed write. Use **Account → AI connections** to check or revoke access, or choose **Connect an AI** to add another assistant.

**View progress** shows one next step, why it matters and your most recent work. Open **Last 7 days** for totals or **Overview** for trends. Before your first lesson, copy the first question prompt for your approved tutor or add a subject yourself. To practise a particular subject, open it in **Subjects** and select **Suggested practice**. You can also follow **See suggested practice** from a saved answer in History.

If your assistant can’t connect, choose **Use without connecting**. When you finish, ask your tutor for a recap and review it in **History → Paste a recap** before saving. Add a subject first if you don’t have one yet.

In Subjects, open **AI workspace prompt** for a course. Ask the assistant to use a project for that subject, with chats for lessons, practice and revision if useful. Some products only let you create those folders or chats yourself. The tutor can give you text to paste.

### Study from today’s materials

Say **“I just got back from class”**. The tutor can ask what you covered. A spoken recap, one clear page, a photo of a diagram or a reading list is enough to begin. Choose a short check, work through the difficult step or ask for an explanation directly. “Go” picks the recommendation. Ask for a new example if you remember an old answer.

For a new syllabus, ask the tutor to check the publisher and edition. If the file is unreadable, send just the relevant passage. If dates disagree, choose the right one before saving. You can study privately while the outline is undecided. A source label describes where someone found the material. It does not independently validate the claim.

To make a change yourself, open **Subjects → your subject → Update course**. Select an existing objective to rename it without losing earlier attempts. You can add a module, a confirmed assessment percentage, a prerequisite, a short source extract or an assignment. Select the earlier source when revising an edition. Choose **Preview changes**, then **Edit selection** or **Save approved changes**. Previous attempts keep their original references. A changed course or task requires a fresh preview.

## Connect an assistant

Use the hosted MCP endpoint below or your own deployment. Add each assistant separately. Sign in to the same grademy account to share the study record.

```text
https://grademy.io/mcp
```

**ChatGPT.** [Open the connection steps](https://grademy.io/setup?ai=ChatGPT&step=connect) and copy the address. Where supported, open [Plugins](https://chatgpt.com/plugins), choose **+** and **Add custom MCP server**. Name it Grademy and paste the address. Choose OAuth and, if asked, dynamic registration. Review the warning and select **Create as a plugin**. Inspect the tools and install it. When prompted, sign in to Grademy and review access. Start a new chat, type **@**, select **Grademy** and ask “What should I practise today?” You can skip installation if Grademy is already in the list. [OpenAI connection guide](https://developers.openai.com/plugins/deploy/connect-chatgpt).

**Claude.** Where available, open **Connectors → + Add → Add custom connector**. Paste the hosted address, select OAuth with automatic registration (DCR) and sign in when prompted. The MCP server supplies a tutoring brief and a study prompt. If the client supports skills, the [skill directory](../skills/grademy/SKILL.md) contains the additional teaching and workspace guidance. [Claude connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

**Check access.** Ask “Use grademy to check my subjects.” Look for a successful `get_study_context` call. An empty subject list is a valid result for a new account. If there is no tool call, the assistant has yet to verify access. You can still study and save a summary yourself.

**Gemini.** On the [Gemini setup page](https://grademy.io/setup?ai=Gemini), choose **Copy this prompt**. If available, use the Gemini website’s **Settings → Connected Apps → Custom apps** with the server URL above. Approve access, then select grademy with @. Google currently limits custom apps to the US, English, personal accounts aged 18 or over with History enabled. On other accounts select **Use without connecting**. [Google’s eligibility and setup instructions](https://support.google.com/gemini/answer/17209137?hl=en)

**NotebookLM / Gemini Notebook.** Start in ChatGPT or Claude, or use Gemini. Choose a format on the [NotebookLM setup page](https://grademy.io/setup?ai=NotebookLM). Copy the prompt into your usual tutor chat and provide materials for one course. With your approval a connected tutor can use the course outline and recent work. For a plain chat, include only what you choose from **Subjects → a subject → Study summary**.

Review the full learning guide and check its examples against your materials. In NotebookLM, choose **Add sources** and paste the guide. In **Studio**, customise the chosen format with the separate prompt. Keep the original readings available as sources where possible. Quiz results stay in NotebookLM. Bring back any questions, attempts and hints you want to discuss or record in History.

If your assistant is already connected to both services, **Copy transfer prompt** can help it add the guide using [Google’s separate Notebook MCP server](https://developers.google.com/notebook/docs/mcp). Check the guide and selected notebook before approving the transfer. Each export is a snapshot.

**Returning from an unconnected chat.** Ask for the topic, your attempt, hints and the next question. In **History → Sessions → Paste a recap**, select the subject and source and review the text before saving. grademy records the recap as a lesson. To continue one exact question, open the saved entry and choose **Continue in a different AI**.

**Desktop and local clients.** In the laptop app choose **Account → AI connections**, create a separate read-only or read-and-save connection key and store it in your client's credential settings. Select Streamable HTTP at `http://127.0.0.1:4173/mcp` with bearer authentication. Keep both kinds of key out of chat. A cloud assistant cannot reach a laptop’s loopback address. Use a hosted instance for that case.

**Other clients.** For a tool that supports a private HTTPS POST, choose [One-time study pass](https://grademy.io/app#study-pass). Review the subject summary, create the pass and copy the one-time prompt. It expires after one read or ten minutes. Replacing it invalidates the old one. For a standard chat that cannot make such requests, use **Copy summary instead**. [Connection options](mcp.md#without-oauth)

**Moving from the beta address.** The new hosted service and its workers.dev beta address use the same study database. Use your existing sign-in key on the new domain and add a passkey there. Passkeys and browser cookies are specific to their original site. Keep existing connections or add the new MCP address in each client. The previous standalone product used a separate account system.

## Check the connection

1. Ask “Which subjects can you see in grademy?” Compare the result with Subjects. A new record is empty.
2. Ask the tutor to prepare one question. Give a partial answer, then say “Save this draft and wait.” Wait for confirmation and look under History.
3. In a fresh connected chat, say “Go, let’s get started. Continue my unfinished question.” Confirm the prompt, draft and help state before submitting.
4. If saving fails, ask for a short written handover. If you only want to practise, tell the assistant to leave the work in the conversation. **Teaching preferences → Pause saves** enforces this for new AI writes across connections. **AI connections → Revoke** ends read access too.

**Account → AI connections** shows the permissions you granted. Refresh after a context check to see **Connected** and its time. **Can save** describes permission. **Saved** appears with a time only after a successful save. Older connections may show only their permissions.

Open the **cloud icon → Sync status**. **Last checked** tells you when the page last reached the server. **Last study update** shows the latest recorded study action, its time and whether it came from grademy or an assistant. Earlier work stays in History. The page checks for changes every 15 seconds while visible and when you return. Use **Check now** for an immediate refresh. If the check fails, treat the displayed record as an older copy. Keep unsaved work until you have a receipt.

At the end of a lesson, choose **Copy end-of-session prompt**. Paste it into your connected chat, review the proposed changes and approve what to keep. In another connected chat, say “Check my grademy record and continue where I stopped.” Both connections must use the same account on the same instance. A copied prompt on its own, a read-only connection or a paused assistant cannot save a lesson. Save a recap yourself under **History → Sessions** when needed. Chats see updates on their next read. grademy cannot monitor an open conversation.

## Tell your tutor what you need

Say “I know the formula, but I don’t know when to use it. Remember that for next time.” A connected tutor can save that request on your last completed lesson, question or diagram and try two contrasting examples. It should wait for you to choose before explaining the difference.

In **History**, open the item and select **Tell my tutor**. Choose one response, optionally name the exact step and save. You can edit or remove it here. Connected assistants can read the note. The recommendation uses the latest work on that topic for up to 30 days. Feedback never changes a mark or adds study time.

After a lesson in another app, use **History → Sessions → Paste a recap** and choose **How did you practise?** if you know. Check **Progress → Looking ahead** for a follow-up. When you get a fresh question, try it before asking for a hint. In the prompt view, **How we’ll practise** shows the reason for this approach.

## Find your starting point

Open **Progress → Starting point and lesson progress**. Choose one subject. Tell your tutor “We reached the second topic at school. Can we start with my last answer?” You can record where your class reached, start with an example, request a short check or ask to be taught straight away. The longer survey is optional. A short visit can cover one part and leave the rest for later.

If the question is unfamiliar, open **Other ways to continue**. Pick **We haven’t covered this**, **I need another format** or **Skip for now**. The draft stays available. If you guessed, say so. A correct guess still deserves another try. Open **What this answer shows** to inspect the evidence. Your class position, personal lesson step and evidence for each skill can all differ.

In **Overview → Skills by subject**, compare the coverage of your subjects. Under **Starting point and lesson progress**, open the evidence and change **Evidence scope** to focus on one assessment. An unchecked topic means there is no usable evidence yet. Review the individual skill before drawing conclusions from the whole subject. A tutor can work on a missing prerequisite and then return to your original question.

## Sessions and deadlines

The Sessions filter groups recent saves for one subject on the same local day when successive saves are at most 30 minutes apart. Time shown is the sum of the recorded minutes. Opening a chat never starts a timer. Practice papers have their own history.

Saving a draft, asking for a hint with a draft or submitting keeps your first non-blank working alongside the latest answer. Once you ask for a hint, you can see it again in History or resume the question in a connected chat. A hint you haven’t requested stays hidden. If you disagree with a completed check, open **History → the question → Correct this result**. A correction keeps the original feedback and removes that result from verified accuracy. To switch chats without connecting, open **Continue in a different AI**, edit the handover and choose whether to include the earlier working.

For an assignment, open **Subjects → a subject → Add deadline**. Choose a topic or let the tutor check the title. Ambiguous tasks stay general. Enter the minutes left, then update them in Progress. Overdue tasks stay visible until you finish or reschedule. You can copy a class assignment’s topic and date into a private plan using **Add to my plan**. The teacher cannot read that plan.

**Subjects → a subject → Export to calendar** appears after you add a target date or an open deadline. Download the all-day events as an iCalendar file and [import them once](https://support.google.com/calendar/answer/37118?hl=en). Reimporting may create duplicates. You can also choose **Copy for Gemini** if [Google Calendar is connected to Gemini](https://support.google.com/gemini/answer/15305236?hl=en). Neither route keeps an ongoing calendar connection in grademy.

### Make time for due work

Go to **Progress → Looking ahead → Plan my week**. Enter minutes remaining for each local day. Pin a task to reserve time. The planner fits work by deadline and puts a short recall check into a matching task where possible. It shows any time you still need. Adjust a pin if the deadline moves. A proposed block leaves your recorded minutes and the time remaining on a task unchanged.

Defer a review to a date that suits you, dismiss it or restore it from **Dismissed reviews**. A new attempt can change the next review. A reminder makes no claim about your mark.

### Plan an assessment

In **Progress → Timetable and assessments**, choose **Add time** to enter classes, busy periods or free study windows. Use **Import timetable** for an iCalendar snapshot. For a photo, ask your assistant to read it and check uncertain times before approving any changes. Review repeats, travel, exceptions and timezones. A snapshot cannot follow changes in the original calendar.

Choose **Add assessment**. Confirm what is assessed, when it is due, what materials are allowed and how much work remains. If you know the mark distribution, enter the complete set of weights. Preview the proposed sessions, any reservations that would move and any minutes that still need a home. Only confirm a plan you can use. Open it again to preview a revised plan when your week changes.

For example, reserve 25 minutes to draft a paragraph. If you spend 20 minutes and still need ten, log **20** in **Progress → Study timer and time log** and update the task to **10** remaining. The reservation adds no effort. A completed draft and a hand-in are separate events. If you use the timer, pause it during a break and skip logging the same time on the answer.

### Choose when to check in

After your first session, open **Progress → Study reminders** or **Account and settings → Study check-ins**. Choose after class, selected days, daily or weekly and preview the next times. You can stay with visits only, pause, snooze or skip. When the tutor asks what you covered, share notes if useful. It can then ask about homework. A direct question takes priority. See [device permission, quiet hours and calendar options](checkins.md).

## Read the numbers

Select a metric in Overview to change the chart. The dashed line shows the preceding period. Open **How these figures work** for daily figures and the split between timed, reported and estimated minutes. An open chat never counts as study by itself.

**Study habits** compares active days across the selected period and the preceding period for active subjects. Saves for the same subject on one local day with gaps of up to 30 minutes form a session. The typical length is the median of at least three sessions where every item has a positive reported time. Paper timers and estimated minutes stay separate. **Coming up** counts open tasks due today through the following six days. Overdue work is listed separately. These figures come from saved work and may cover only recent records on a large account.

Accuracy includes fresh unaided answers checked against a built-in key or a server-calculated result. The latter checks only the arithmetic. Assistant-supplied keys, learner-supplied keys and earlier keys with unknown origin are unverified. Hinted, self-marked, provisional or unknown-help responses are tracked separately. A key can be wrong. A high figure from a single question tells you little about a whole subject.

**Progress** lets you choose a time budget. **More practice** shows up to two alternatives, a class review and paper creation. Open a topic under **Subjects** for a suggestion specific to it. The outline distinguishes a starting point, a need for explanation, practice, unaided success, later recall and application in a new setting. These labels describe saved evidence for one topic. It uses deadlines, unfinished work, missed questions and gaps since recall. A successful spaced check can lengthen the next review interval. A missed check can bring it forward. Comparisons of teaching formats require repeated independent checks on later days. Turn them off or specify a preferred method in Teaching preferences.

## Take a paper

For an individual plan use **History → Papers → Personalised test**. Choose **Find gaps**, **Practise a missed step** or **Rehearse an assessment**. You can also choose **Plan mock** beside an exam in **Timetable and assessments** to carry its details into History. Check the proposed topics, marks, format, conditions and balance. When no weights were given, the preview explains its even sample. A matched mock needs an agreed assessment. A five-minute repair set can focus on one step instead.

A connected assistant can write the questions. For another chat, choose **Copy test prompt**, then review the returned questions before importing them. Short written sets can also use **Prepare written practice** on the dashboard. Personal plans support up to 30 questions each. After submitting, you can compare your work with the guidance and save a self-review for a written criterion. Both self-review and AI judgement stay provisional.

Choose **History → Papers → New paper**, then a subject, duration and permitted resources. Start with an original set or import a paper created by your assistant using the supplied JSON prompt. A connected assistant can also prepare one and send you a link.

A paper can contain up to 90 distinct questions. Beyond 30 questions, use named sections with at most 30 each. Marks and planned minutes must add up. There is one timer for the entire attempt. Ask for an original mock when the tutor lacks a legitimate copy of a past paper. Check whether the tutor is using a provided paper, an extract or its own questions.

Preview the topics before starting. The timed clock keeps running when you leave. During the attempt grademy pauses other papers, tutor help and study exports. Reopen the same paper from Progress. This is a study aid. It cannot prevent looking at an earlier copy or another service. Wait for **Saved** before switching tabs. The link reopens the current attempt. Only saved answers count at expiry. Objective items use the supplied keys. Written work and ambiguous numeric responses remain available for review. After submission, choose **Practise this mistake** to link another question to that item. An authorised chat can also read the released item and offer a new one. Exam-style questions are original practice material. No official exam papers are bundled.

## Share with another adult

1. Open **Subjects → a subject → Share progress** or **Sharing**. Choose one item and access for 1, 7 or 30 days from today. For Family, the weekly option starts off.
2. Choose **Preview as recipient**, then **Create one-use link**. Send it privately through the device share menu or copy the link. If you lose it, cancel that invitation and make another.
3. The recipient opens the link and signs in or creates a free account. Check the name before choosing **Request access**. A new account gets a suggested role that can be changed. The recipient needs no AI connection.
4. Compare the short reference with the person directly. The sender sees a count on **Sharing** and approves or declines that specific request. Both steps must happen within 24 hours. The reference cannot sign anyone in. Never send a sign-in key.
5. Use **Stop sharing**, **Leave** or **Withdraw request** at any time. Revocation stops new reads immediately. A visible page checks again within its refresh cycle. Recipients may retain earlier copies.

Friends see a frozen check count. Family members see live check counts for the chosen subject. The optional weekly view shows active days, completed checks, reported and estimated minutes from completed lessons and checks over seven UTC days, and the number of tasks due over the next seven days including today. Names of tasks, answers, private feedback, papers and other subjects stay out. Existing links keep their original access. To change the scope, stop sharing and send a new invitation. A parent can use **Family** to see subjects grouped by learner and **Updates** for the detail.

Choose **Teacher or tutor** for one teaching workspace. In **Learners**, review an individually shared answer and suggest a next step. In **Classes** and **Assignments**, invite learners, set work and respond to submissions. Teachers can comment on a named criterion and request a revision of submitted work. This feedback stays within that class. An invitation for an individual answer does not enrol anyone in a class. Leaving a class removes its associated submissions and feedback. A role label gives no automatic access.

A teacher can open **Plan a short reteach** to see shared difficulties among reviewed submissions. Missing submissions and unreviewed work have separate counts. After a return, choose **Practise this privately** if you want to turn one piece of feedback into a personal next step. Choose the subject and topic before saving. Only a new submission goes back to class.

## Moving your record

In **Account → Your data**, download a JSON backup. On the destination instance create an account, select that file, check the preview and confirm. The preview sends your selected file to the destination for validation. Repeated imports skip recognised records. Existing records are preserved. Imported attempts and submitted paper answers become unverified history notes. The transfer preserves your first working, hints you opened and links to other transferred attempts on the same topic. Active exam clocks, access grants, connections and passkeys do not move.

The backup includes course outlines, approved source versions and the week’s availability. On an account without a saved week, current dates and valid pins on newly imported tasks can be restored. Review adjustments stay with the original attempts. Check the preview for skipped pins.

A backup can also include your lesson position, timetable, assessments, recorded time and a check-in template. Imported history stays separate from verified performance. Review restored plans before relying on them. Imported time stays out of current totals. Your new account has no device enrolment, delivery permission or active timer from the backup.

An import accepts up to 2.8 MB and 500 entries, with a maximum of 100 subjects on the destination. A larger export may need to be split. For a full laptop restore, stop the server and protect a copy of its entire data directory.

### Bring back one question from NotebookLM

Use **Copy return prompt** in the learning guide. Give your usual tutor the question, your answer, any help and the relevant passage if needed. An original variation should be clearly labelled. To save manually, open **History → Sessions → Paste a recap**, select **Bring back a question and my attempt**, and enter the question and your answer separately. Choose the actual help you had. It stays unverified. A connected tutor can save this with approval instead. Use only one route for the same attempt.

## What has been tested

See [the test results and boundaries](verification.md).

The release suite exercises the web app in Chrome, two independent MCP SDK clients, a sandboxed MCP Apps widget, OAuth registration and consent, refresh, revocation, private sharing, learner and teacher flows and an extracted laptop build. It uses fictional accounts. This verifies the service and client protocol. Consumer app availability, native mode controls, browsing, installer permissions and widget display vary by provider. It does not establish learning outcomes or public directory approval.

## Adaptive lessons

Infer a short sequence of observable skills from the learner’s goal and materials. Pass these to get_lesson_plan or get_skill_map and teach one step at a time. Use the saved map when available. Follow the recommended move, including a direct explanation when requested. Present one interactive question, with optional progressive hints or shuffled steps. If a tool is unavailable, continue privately in chat.

Only call record_skill_check for a specifically approved observation. Send a short question description, outcome, help and any supported mistake category. Omit the answer and personal details. Use the returned next step. Refresh the map on a conflict or when switching chats. Treat the result as a tutor estimate. Check unaided performance, delayed recall, a new application and a mixed assessment before reporting secure understanding.
