# grademy

**Study in your own AI chat. Pick up the exact question you left unfinished.**

[Live site](https://grademy-study.amirg-860.workers.dev/) · [Connect via MCP](https://grademy-study.amirg-860.workers.dev/setup) · [Open the dashboard](https://grademy-study.amirg-860.workers.dev/app) · [Run locally](#run-locally) · [Contribute](CONTRIBUTING.md)

[![Repository checks](https://github.com/amirgulubayli/grademy/actions/workflows/check.yml/badge.svg)](https://github.com/amirgulubayli/grademy/actions/workflows/check.yml) · [Latest release and checksums](https://github.com/amirgulubayli/grademy/releases/latest) · [MIT licence](LICENSE)

grademy is a free, open-source tutor for the assistants you already use. Your assistant teaches the lesson. grademy remembers the work you choose to save, organises it by subject and suggests what to practise next.

![Study overview with a comparison chart and daily activity for four fictional subjects](docs/images/overview.png)

*An example study record in the running app. All names and results are fictional.*

## Start in ChatGPT or Claude

1. On the [landing page](https://grademy-study.amirg-860.workers.dev/), choose **Copy MCP setup prompt** and paste it into ChatGPT. For Claude or another assistant, [choose your app](https://grademy-study.amirg-860.workers.dev/setup) first.
2. Your assistant can start setup where supported or walk you through adding the server. Sign in to grademy and approve access yourself. Keep your private sign-in key out of chat. The hosted beta is for adults aged 18 and over.
3. Ask your assistant to use `get_study_context` to check your subjects. An empty list is fine for a new account. Then say **“Go, let’s get started. I have 15 minutes.”**

You can try a lesson without signing up. To save work across chats, connect each supported assistant to the same account.

> I’m studying moments in physics. Help me draw the line of action and work out which distance to use. Let me try first. Save the unfinished question so we can continue in a different chat.

A saved draft appears in Progress. If you ask for a hint, the next tutor can see you used help. A later unaided answer is a separate attempt. You control what gets shared.

## Choose how to connect

| Route | What it does |
| --- | --- |
| [ChatGPT setup](https://grademy-study.amirg-860.workers.dev/setup?ai=ChatGPT) | If prompted, open [ChatGPT Plugins](https://chatgpt.com/plugins) and choose **+ → Add custom MCP server**. Use OAuth with dynamic registration. Install it privately where your account permits. |
| [Claude setup](https://grademy-study.amirg-860.workers.dev/setup?ai=Claude) | Use **Connectors → + Add → Add custom connector**. Enter the hosted address, select OAuth with automatic registration and sign in. |
| [Gemini](https://grademy-study.amirg-860.workers.dev/setup?ai=Gemini) and [NotebookLM](https://grademy-study.amirg-860.workers.dev/setup?ai=NotebookLM) | Copy the tutor prompt or bring your own sources. Save a short summary in History and take it with you. This route is manual. |
| Other MCP clients | Use Streamable HTTP with OAuth on the hosted instance, or a private connection key with a client that supports bearer tokens. |

**Hosted MCP address**

```text
https://grademy-study.amirg-860.workers.dev/mcp
```

An assistant sees the saved study record after authorisation. It cannot read every chat on your device, sign in on your behalf or move your AI subscriptions. The prompt includes the server address and connection check. You review permissions in your client. See [connection details and test coverage](docs/guide.md).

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
