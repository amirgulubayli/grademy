# grademy

**Study in the AI you already use. Pick up the exact question you left unfinished, even in another AI.**

[Dashboard](docs/dashboard.html) · [Landing page](docs/mockup.html) · [Try a lesson](#try-a-lesson) · [Lesson walkthrough](docs/preview.html) · [Read the plan](PLAN.md) · [Contribute](CONTRIBUTING.md)

> **Design preview** · You can try the teaching prompt and explore the interactive example today. The hosted service, installable plugins, automatic sync and self-hosted server are planned. No accounts or network requests are used by the example.

## Explore the design

Open the [dashboard](docs/dashboard.html) in a browser after downloading the repository. Select a metric, compare weeks, then choose **Continue** to try a question. See how a hint affects your results in **Overview** and **History**. Use the name at the top to switch roles.

The [landing page](docs/mockup.html) explains how a lesson can carry over between AI tools. Choose **Sign in** there to open the same dashboard. Both files work offline with fictional records. Sign-in, connections and invitations are simulated. Reload to reset the example.

## One mistake, two study sessions

On Monday, you multiply a force by the whole length of a spanner. Your tutor draws the line of action and shows which distance matters. With that hint you get the answer right.

On Thursday you open another AI. Instead of starting the topic again, it asks you to choose the right distance on a different diagram, unaided. Your history keeps both attempts and explains why Thursday's question was chosen.

That's the behaviour we're building.

## Try a lesson

Paste this into a chat, or use the [full teaching brief](skills/grademy/SKILL.md) for more control. No installation or grademy account is needed for this exercise.

> Be my grademy tutor. I have ten minutes. Teach me why the angle matters when I turn a spanner. Start with a concrete example, then ask me one question and wait. If I struggle, give the smallest useful hint. Check me again with a different problem. Finish with a short handover I can paste into another AI. Include what I did myself, what needed help and the exact next question. Don't claim anything was saved online.

For a two-chat trial, paste the [sample handover](examples/continue.md) into a fresh conversation. To compare approaches, use the [evaluation cards](evals/README.md).

Open [the interactive walkthrough](docs/preview.html) locally in a browser after downloading the repository. It uses fictional work. Explore a handover, answer the question and inspect what a supporter would see.

## What's in the plan

| For | Start here |
| --- | --- |
| Students and educators | [What happens during setup, study and review](docs/experience.md) |
| Tutor designers | [Teaching decisions, visual activities, exams and feedback](docs/teaching.md) |
| Developers | [One learning record, MCP tools and self-hosting](docs/architecture.md) |
| Integration authors | [Platform capabilities and fallback paths](docs/integrations.md) |
| Families and schools | [Sharing, privacy and data control](docs/trust.md) |
| Contributors | [Build order and acceptance journeys](docs/delivery.md) |

The hosted version is intended to be free. The same core will be available to run yourself. Your chosen AI's own access rules and usage limits still apply. There is no billing integration.

## Development

Use Node.js 22 or later to check the planning kit. No package installation is required.

```sh
node scripts/check.mjs
```

[MIT licence](LICENSE) · [Security](SECURITY.md) · [Contribution guide](CONTRIBUTING.md)
