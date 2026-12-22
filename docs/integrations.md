# Integration and distribution plan

[Plan](../PLAN.md) · [Setup copy](experience.md) · [Tool contract](architecture.md)

**Documentation review · 21 December 2026.** These notes describe provider capabilities. The [study guide](guide.md) distinguishes live protocol tests from consumer app availability. Recheck each listing, account type, country, age and device on release. Publish the last verified date alongside each supported experience.

## A portable baseline

1. **Text only.** Paste the teaching instructions. Use a compact, learner-reviewed handover at the end. No live sync, no credentials.
2. **Connected.** An authorised model context protocol (MCP) client reads relevant work and calls narrow tools to save attempts. No requirement for a custom interface.
3. **Interactive.** Where supported, use MCP Apps or native artifacts for a graph or question. Keep an accessible text path and an owned browser page for stateful tasks.
4. **Additional sources.** Add notebooks, calendars and files individually with independent consent. A material source does not become an assessor.

Each capability must degrade independently. Record **Unknown**, **Unavailable**, **Available** or **Verified in this session** for account linking, private reads, writes, file access, rendering and background events. If an operation fails, say which capability is missing and how to continue. Do not send a learner to a developer console to start a lesson.

## Distribution decisions

| Host | Intended entry and scope | Limitation and fallback |
| --- | --- | --- |
| ChatGPT | Package teaching skills with one hosted MCP endpoint. Offer a verified directory link and an optional subject project. | Free and Go can discover plugins but lack plugin extensions. Confirm actual tool and UI availability separately. Keep a prompt and normal web links usable. [Plugin access](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) · [Limitations](https://help.openai.com/en/articles/20001497-troubleshooting-plugins-and-apps-in-chatgpt) |
| Claude | Use the same tools through a remote connector, package relevant skills and submit to the directory. Good candidate for the first cross-host test. | Free users currently have one custom remote connector. Avoid asking them to remove another tool. Offer the portable brief. Local connectors use the desktop route. [Remote connections](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [Local connections](https://support.claude.com/en/articles/11725091-when-to-use-desktop-and-web-connectors) |
| Gemini | Evaluate the published Connected Apps path with a test account, explicit scopes and provider review. | Google's manual custom connection path currently specifies US adults with eligible personal accounts and history enabled. Do not promise that path to UK students. Widget support in the publishing programme is beta. [Manual eligibility](https://support.google.com/gemini/answer/17209137) · [Publication](https://developers.google.com/connected-apps/gpc/perform-the-steps) |
| Gemini Notebook, formerly NotebookLM | With consent create a subject notebook and add selected sources or revision summaries. Store source references. | The API is in early preview for personal Google accounts. Documented tools cover notebooks and sources. No assumed conversation or grade sync. Export Markdown where incompatible. [API](https://developers.google.com/notebook/docs) · [Tool list](https://developers.google.com/notebook/docs/mcp) |
| Other assistants and local models | Test standard remote or local MCP tools client by client. Supply host-independent instructions and examples. | No universal promise of app installation, voice, project creation, private storage or background execution. Offer a portable handover. |

A native project can pin course instructions and selected materials. See [ChatGPT projects](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) and [Claude projects](https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects). Treat changing progress as external authorised data. Do not silently copy one AI company's chat history into another.

## ChatGPT first

1. Test a private plugin with the shared skill and HTTPS endpoint. Use transparent OAuth account linking. Provide public help without requiring a learner record. Verify the return path after cancelled and successful approvals. [Plugin architecture](https://developers.openai.com/plugins/concepts/plugins) · [Authentication](https://developers.openai.com/plugins/build/auth)
2. Test workspace and personal accounts separately. Exercise read, write, duplicate retry, revoked permission and unavailable views on web and mobile. Never infer support from a listing appearing in search.
3. Use a stable hosted URL and include MCP in the first public submission. Verify publisher identity, the domain and all public support and privacy URLs. Supply a synthetic reviewer account, five positive and three negative cases, a video and release notes. Submit for review, then publish only on approval. [Submission guide](https://developers.openai.com/plugins/deploy/submission)
4. Use self-host instructions separately. The hosted listing cannot be assumed to accept arbitrary replacement server URLs. Template support is restricted. Provide manual configuration only where the client allows it. [Packaging guide](https://developers.openai.com/plugins/build/plugins)
5. Do not design for unrestricted extension access, target under-13s with the plugin, request full conversation history or imply endorsements. Publish clear data practices, expose narrow tools and respect explicit user intent. [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)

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
