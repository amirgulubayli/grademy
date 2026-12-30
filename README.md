<p align="center">
  <img src="assets/grademy.svg" width="66" height="66" alt="">
</p>
<h1 align="center">grademy</h1>
<p align="center"><strong>An AI tutor that gets to know you and plans each lesson around your course.</strong></p>

<p align="center">
  <a href="https://grademy.io/#try">Try a question</a> ·
  <a href="https://grademy.io/setup">Connect your AI</a> ·
  <a href="https://grademy.io/app">Open grademy</a> ·
  <a href="#run-locally">Run locally</a>
</p>

<p align="center">
  <a href="https://github.com/amirgulubayli/grademy/actions/workflows/check.yml"><img alt="Repository checks" src="https://github.com/amirgulubayli/grademy/actions/workflows/check.yml/badge.svg"></a>
  <a href="https://github.com/amirgulubayli/grademy/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/amirgulubayli/grademy?color=317766"></a>
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-ef826d"></a>
</p>

Grademy is a free, open-source tutoring system for the AI chat you already use. Your tutor can use your syllabus and past answers to plan what to practise next, explain a difficult step another way and check what you remember later. The [MCP server](docs/mcp.md) makes the work you approve available across connected assistants and devices.

[![A percentages question answered with a hint and a suggested diagram to try next](docs/images/lesson.png)](https://grademy.io/#try)

## Start in your usual chat

1. [Get started](https://grademy.io/setup), choose your AI and select **Copy this prompt**. Send it in your usual chat.
2. To keep your progress across chats, follow the connection steps below the prompt. The link in your chat opens the same page. Sign in to Grademy and review access when prompted. You can also start immediately by telling your tutor what you’re studying.
3. Tell your tutor what you’re studying or share your notes. Once you’ve saved a lesson, open **Progress** for your latest work or **History** to revisit an earlier session.

See the steps for [ChatGPT](https://grademy.io/setup?ai=ChatGPT&step=connect), [Claude](https://grademy.io/setup?ai=Claude&step=connect) or [Gemini](https://grademy.io/setup?ai=Gemini&step=connect). If your account doesn’t offer that option, choose **Use without connecting** and ask for a recap to save in **History**. Keep sign-in keys out of chat.

Try a real goal, such as “I have five minutes to practise ordering breakfast in Spanish. Let me speak first.” Your tutor can pick a useful skill, give one correction and return to it in a different situation. [See a language lesson and examples from other subjects](docs/practice.md).

<details>
<summary><strong>Already using an MCP client?</strong> Copy the server address</summary>

```text
https://grademy.io/mcp
```

Choose **Streamable HTTP** with OAuth and dynamic client registration. Ask the assistant to call `get_study_context`. An empty subject list is valid for a new account. Use **Account → AI connections** to check or revoke access. [Tool reference and troubleshooting](docs/mcp.md)

</details>

| Where you study | How to continue |
| --- | --- |
| [ChatGPT](https://grademy.io/setup?ai=ChatGPT) | Add a private MCP server where supported. No public listing or download required. |
| [Claude](https://grademy.io/setup?ai=Claude) | Add a custom connector and sign in to the same grademy account. |
| [Gemini](https://grademy.io/setup?ai=Gemini) | Use Custom apps on [eligible Google accounts](https://support.google.com/gemini/answer/17209137?hl=en). A prompt-only option works elsewhere. |
| [NotebookLM](https://grademy.io/setup?ai=NotebookLM) | Use your usual AI to write a full learning guide and a separate prompt for a quiz, audio, video, flashcards, infographic or slides. Review the guide before adding it as a source. |
| Moodle | [Connect selected courses](docs/moodle.md), subscribe to deadlines or import visible headings with the [browser extension](docs/extension.md). |
| Google Calendar | Export deadlines as an iCalendar file or copy the calendar request to Gemini. |

**No connector available?** Copy a subject summary, or [create a one-time pass](https://grademy.io/app#study-pass) for a client that can send an HTTPS POST. The pass shares only the reviewed summary, once, within ten minutes. Bring the recap back to **History → Sessions**. A recap is saved as a lesson and never counts as a verified mark.

## Start with what you learned today

Give your tutor a page, a photo of your notes, a voice recap or a question. If you want help choosing, it gives you a recommendation and up to two alternatives that fit your time. Say **“Go”** to try the first one. A specific request goes straight to the task.

> I’ve got 12 minutes. Use the slide I attached. Let me defend a claim, then give me one new case to try without help.

The [teaching instructions](skills/grademy/SKILL.md) work with any course your assistant can handle. You can practise a language, critique a study or build a mock exam from an approved outline. The assistant reads the material in your chat. Review the proposed topics, references and dates before saving. Original files stay with the service you chose.

## Plan the next session

> My exam is on Friday. I have 20 minutes today and 45 on Thursday. Check what I can already do, then show me what will fit.

1. **Find a starting point.** Bring a marked answer, try a short check or start the lesson straight away. In **Overview → Skills by subject**, see which skills you demonstrated independently and which still need a check.
2. **Decide what fits.** In **Progress**, confirm the assessment and your timetable. Review the suggested sessions and any time missing. Log what you actually did, then tell your tutor what remains.
3. **Practise the right thing.** In **History → Papers → Personalised test**, choose a missed step or preview a full mock. A different connected assistant can pick up your next lesson after you submit.
4. **Choose when to come back.** [Check-ins](docs/checkins.md) start on visits. Choose a schedule or download calendar times. Device alerts need an enabled server and your permission.

The [guided walkthrough](docs/guide.md#find-your-starting-point) covers the dashboard and chat. The [account checks](docs/verification.md) and [tutor tests](docs/tutor-release.md) explain what we verified and where a live provider account is needed.

## What carries over between chats

Connected assistants read the same account when you ask to continue. They can save selected work with permission. The **cloud icon** shows when the dashboard checked and when a study action last succeeded. It checks every 15 seconds while visible. [How to sync a session](docs/guide.md) covers read-only access, pausing saves and using a recap.

**Overview** shows study habits and upcoming work from saved records. [Invite another adult](docs/guide.md#share-with-another-adult) to a single subject, compare the request reference and approve them. Family links start with check counts. Weekly totals are optional. Friends receive a snapshot. Teachers and tutors see individually selected answers or classroom work.

## How the next question is chosen

[The planner](src/domain/planner.ts) looks at unfinished work, time available, deadlines, mistakes and delayed recall. For a worksheet due tomorrow, it can suggest a short check on the step that needed a hint. Select a topic in Subjects to change direction.

Say “I can do it, but I don’t know why.” Your tutor can change one detail in a familiar example and ask you to predict the effect. Save that request in **History → Tell my tutor** or ask your connected tutor to remember it. [How a lesson changes the next one](docs/teaching.md#how-a-lesson-changes-the-next-one) explains the teaching methods, privacy controls and evidence limits.

Your assistant writes questions from your material using [ten reusable question formats](src/domain/tutor.ts). The [local examples](src/server/practice.ts) are optional. A written attempt can earn a follow-up tomorrow even when the answer needs human judgement. A server-checked calculation proves only the arithmetic. AI feedback stays provisional.

In **Progress → Looking ahead → Plan my week**, enter available minutes and pin time for an assignment. See which deadlines and reviews fit. Only actual work goes into study time. [Read the guide](docs/guide.md) or [try the seven test courses](evals/unseen.json).

![Progress showing the next recommended exercise, available time and recent work](docs/images/progress.png)

<details>
<summary><strong>View study sessions and history</strong></summary>

![A fictional learner’s recent sessions grouped by subject](docs/images/sessions.png)

Open the previous question, save a recap, or copy a session summary for your next chat. **History → Papers** holds timed practice, answers and reviews. Open a submitted mistake to try a new question linked to it.

</details>

<details>
<summary><strong>View progress across subjects</strong></summary>

![Overview comparing study minutes, attempts and independent work for four fictional subjects](docs/images/overview.png)

Compare reported, estimated and timed minutes. Share a limited summary with a friend, parent, tutor or teacher after reviewing it. All example records are fictional.

</details>

## Run locally

With **Node.js 22.21 or newer**, download the [laptop edition](https://github.com/amirgulubayli/grademy/releases/latest/download/grademy-local.zip), extract it and run `node start.mjs`. Open `http://127.0.0.1:4173`. Your local SQLite database lives under `.grademy/study.sqlite` in your home folder.

To build from source instead, run the following commands.

```sh
git clone https://github.com/amirgulubayli/grademy.git
cd grademy
npm ci
npm run build
npm start
```

The source build stores records in `data/grademy.sqlite`. Desktop clients can use a revocable connection key at `http://127.0.0.1:4173/mcp`. Store it in the client’s credential settings. A cloud assistant needs a reachable HTTPS server. [Host your own instance](docs/hosting.md) or [move your work](docs/guide.md#moving-your-record).

## Testing and compatibility

Read the [verification notes](docs/verification.md) for the connected, prompt-only and notebook paths. After installing dependencies run `npm run test:tutor` for the planner, placement, timetable, reminders and classroom tests. Run `npm run test:learning` for the teaching examples. See [how to compare two tutors](evals/README.md) and [the full release checks](docs/hosting.md#verify-a-release).

## Privacy and development

The hosted beta is for adults aged 18 and over. Optional usage counters start off. You choose what your assistant saves, and you can export your data or revoke a connection. Never paste a key in chat or an issue. grademy needs no GPU or model API key. Your AI provider controls its own features and limits.

- [Study guide](docs/guide.md) · [Tutor skill](skills/grademy/SKILL.md) · [MCP tools](docs/mcp.md) · [Product plan](PLAN.md)
- [Contribute](CONTRIBUTING.md) · [Run the checks](docs/hosting.md#verify-a-release) · [Security reporting](SECURITY.md) · [Release files and checksums](https://github.com/amirgulubayli/grademy/releases/latest)
- [Privacy](https://grademy.io/privacy) · [Beta terms](https://grademy.io/terms) · [Support](https://grademy.io/support) · [MIT licence](LICENSE) · [Asset notices](public/notices.txt)
