# grademy

**Study in your own AI chat. Pick up the exact question you left unfinished.**

[Get started](https://grademy-study.amirg-860.workers.dev/setup) · [Open the dashboard](https://grademy-study.amirg-860.workers.dev/app) · [Download the plugin](https://grademy-study.amirg-860.workers.dev/grademy.zip) · [Run locally](#run-locally) · [Contribute](CONTRIBUTING.md)

[![Repository checks](https://github.com/amirgulubayli/grademy/actions/workflows/check.yml/badge.svg)](https://github.com/amirgulubayli/grademy/actions/workflows/check.yml) · [Latest release and checksums](https://github.com/amirgulubayli/grademy/releases/latest) · [MIT licence](LICENSE)

grademy is a free, open-source tutor for the assistants you already use. Your assistant teaches the lesson. grademy remembers the work you choose to save, organises it by subject and suggests what to practise next.

![Study overview with a comparison chart and daily activity for four fictional subjects](docs/images/overview.png)

*An example study record in the running app. All names and results are fictional.*

## Try a lesson

1. [Choose your assistant](https://grademy-study.amirg-860.workers.dev/setup) and copy the starter prompt. You can try a lesson before signing up.
2. For shared memory, [create an account](https://grademy-study.amirg-860.workers.dev/app?intent=create) and keep your private sign-in key safe. Add a passkey on a supported device. The hosted beta is for adults aged 18 and over.
3. Connect a compatible client to the same account and say **“Go, let’s get started. I have 15 minutes.”**

> I’m studying moments in physics. Help me draw the line of action and work out which distance to use. Let me try first. Save the unfinished question so we can continue in a different chat.

A saved draft appears in Progress. If you ask for a hint, the next tutor can see you used help. A later unaided answer is a separate attempt. You control what gets shared.

## Choose how to connect

| Route | What it does |
| --- | --- |
| [ChatGPT setup](https://grademy-study.amirg-860.workers.dev/setup?ai=ChatGPT) | Use the [plugin ZIP](https://grademy-study.amirg-860.workers.dev/grademy.zip) in a supported builder, or register the public MCP server and authorise it. Custom connections depend on your workspace. |
| [Claude setup](https://grademy-study.amirg-860.workers.dev/setup?ai=Claude) | Add the hosted address as a custom connector where available. Sign in to the same grademy account. |
| [Gemini](https://grademy-study.amirg-860.workers.dev/setup?ai=Gemini) and [NotebookLM](https://grademy-study.amirg-860.workers.dev/setup?ai=NotebookLM) | Copy the tutor prompt or bring your own sources. Save a short summary in History and take it with you. This route is manual. |
| Other MCP clients | Use Streamable HTTP with OAuth on the hosted instance, or a private connection key with a client that supports bearer tokens. |

**Hosted MCP address**

```text
https://grademy-study.amirg-860.workers.dev/mcp
```

An assistant sees the saved study record after authorisation. It cannot read every chat on your device, sign in on your behalf or move your AI subscriptions. A pasted prompt cannot install a connector. See [connection details and test coverage](docs/guide.md).

## What to work on next

![Progress showing ranked suggestions, reasons, durations and prompts](docs/images/progress.png)

- **Overview** compares study time, questions, independent accuracy and active days. Inspect the daily values or switch periods.
- **Subjects** holds outlines, references, goals, deadlines and a workspace prompt for each course.
- **Progress** ranks unfinished work, deadlines, delayed recall and mistakes against the time available. Every suggestion comes with a reason and a prompt.
- **History** keeps attempts, lessons, diagrams and notes. Choose **Papers** to prepare a timed or untimed paper, resume a draft or review submissions.
- **Sharing** lets you preview exactly what another person will receive, verify their account and revoke access. Parents, tutors and teachers have their own views.

The [tutor skill](skills/grademy/SKILL.md) guides course research, worked examples, teach-back, exam practice and switching between chats. [The planner](src/domain/planner.ts) uses explicit rules. Review dates are estimates. Assistant feedback, uploaded answer keys and study-time estimates can be wrong.

## Run locally

With **Node.js 22.21 or newer**, download the [laptop edition](https://github.com/amirgulubayli/grademy/releases/latest/download/grademy-local.zip), extract it, open a terminal in that folder and run `node start.mjs`. Open `http://127.0.0.1:4173`. Your SQLite database lives in `.grademy/study.sqlite` under your home directory.

To build from source instead, run the following commands.

```sh
git clone https://github.com/amirgulubayli/grademy.git
cd grademy
npm ci
npm run build
npm start
```

The source build stores records in `data/grademy.sqlite`. Both local builds use a separate account from the hosted beta. You can [transfer study content](docs/guide.md#moving-your-record) between instances or [deploy your own Worker](docs/hosting.md). You do not need a GPU, an AI API key or a payment account.

## Privacy and community

Optional weekly usage counters are off by default. Private work, transcripts and credentials stay out of this repository. Use your own AI plan under its provider’s terms. The service includes [privacy controls](https://grademy-study.amirg-860.workers.dev/privacy), [beta terms](https://grademy-study.amirg-860.workers.dev/terms) and [support](https://grademy-study.amirg-860.workers.dev/support).

[Contributor guide](CONTRIBUTING.md) · [Security reporting](SECURITY.md) · [Release checks](docs/hosting.md#verify-a-release) · [Product plan](PLAN.md) · [Offline walkthrough](docs/dashboard.html) · [MIT licence](LICENSE) · [Asset notices](public/notices.txt)
