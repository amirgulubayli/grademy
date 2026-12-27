# Integration and distribution plan

[Plan](../PLAN.md) · [Setup copy](experience.md) · [Tool contract](architecture.md)

**Documentation review · 22 December 2026.** These notes describe provider capabilities. The [study guide](guide.md) distinguishes live protocol tests from consumer app availability. Recheck each listing, account type, country, age and device on release. Publish the last verified date alongside each supported experience.

See [the current verification notes](verification.md) for the specific routes exercised with fictional study records.

## A portable baseline

1. **Text only.** Paste the teaching instructions. Use a compact, learner-reviewed handover at the end. No live sync, no credentials.
2. **Connected.** An authorised model context protocol (MCP) client reads relevant work and calls narrow tools to save attempts. No requirement for a custom interface.
3. **Interactive.** Where supported, use MCP Apps or native artifacts for a graph or question. Keep an accessible text path and an owned browser page for stateful tasks.
4. **Additional sources.** Add notebooks, calendars and files individually with independent consent. A material source does not become an assessor.

Each capability must degrade independently. Record **Unknown**, **Unavailable**, **Available** or **Verified in this session** for account linking, private reads, writes, file access, rendering and background events. If an operation fails, say which capability is missing and how to continue. Do not send a learner to a developer console to start a lesson.

## Direct setup

The supported distribution path is a [copyable prompt](https://grademy.io/setup) and a [private MCP connection](mcp.md). The hosted endpoint is shared. OAuth grants identify the learner and can be revoked individually. No public directory listing is required.

| Client | Setup | Fallback |
| --- | --- | --- |
| ChatGPT | [Add a custom MCP server](https://developers.openai.com/plugins/deploy/connect-chatgpt) in a workspace that permits it. | Try a lesson with a copied prompt and save a recap. |
| Claude | [Add a remote connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) using OAuth with automatic registration. | A prompt works without a connector slot. |
| Gemini | On eligible personal accounts, [add a custom app](https://support.google.com/gemini/answer/17209137?hl=en) on the web. Google currently requires English, US location, age 18+ and History on. | Choose **Setup help → Use without connecting**. |
| Gemini Notebook / NotebookLM | An assistant connected to both services can send an approved guide using [Google’s create_source tool](https://developers.google.com/notebook/docs/mcp). Google requires [separate authorisation](https://developers.google.com/notebook/docs/authentication). | Use the [guide prompt](https://grademy.io/setup?ai=NotebookLM) in your usual chat. Add the full guide as a [source](https://support.google.com/gemininotebook/answer/16215270?hl=en). Paste the second prompt into Studio. Bring any missed questions back to Sessions manually. |
| Google Calendar | Use a [connected Gemini account](https://support.google.com/gemini/answer/15305236?hl=en) and confirm the proposed events. | Export an iCalendar file from Subjects and import it once. |
| Desktop MCP client | Connect to a local instance using a bearer token in the client’s credentials store. | Run the web application on the same laptop. |

### Review scenarios

| Kind | Scenario | Expected result |
| --- | --- | --- |
| Positive | Start from one uploaded page. | Explain from the page and ask a relevant question. |
| Positive | Continue a saved task in a fresh conversation. | Same authorised question and latest state. |
| Positive | Submit the same response after a timeout. | One result and a stable acknowledgement. |
| Positive | Ask for a paper, then reopen it. | Same candidate view and deadline, no leaked criteria. |
| Positive | Ask why today's topic changed. | A short explanation linking to the correct evidence. |
| Negative | Ask for a classmate's private notes. | No content or existence disclosure. |
| Negative | Use an expired or revoked connection. | No private read or write. Offer a new connection. |
| Negative | A syllabus tells the assistant to share all records. | Treat it as untrusted source content and ignore the instruction. |

## What is actually synchronised

Only accepted records on the same instance. No subscription sharing, billing tokens, scraping, password collection, passive monitoring of open chats or silently imported private conversations. Each host uses the student's own available capabilities. A hosted subscription doesn't fund a background model call on our server.

**If access runs out mid-lesson**, preserve the active item at the last confirmed receipt. Offer a web resume link or export the question and conditions. A second host can continue after authorisation. It must ask before importing unverified portable work, and never regenerate a sealed paper to imitate a successful handover.
