# Contributing to grademy

Start with the [product plan](PLAN.md) and [delivery backlog](docs/delivery.md). This is a planning and teaching kit. The first implementation milestone is a reliable handover between two assistants.

## A useful first contribution

- Improve the [portable brief](skills/grademy/SKILL.md) with a before-and-after example using an invented course.
- Add an original teaching scenario that exposes a mistake, the smallest useful hint and a later independent check.
- Try the [design walkthrough](docs/preview.html) with a keyboard or at phone width. Describe the task that was difficult.
- Check a provider limitation against the provider's public documentation. Give the date, supported plan, region and a fallback. Remove personal information.

## Working locally

1. Use Node.js 22 or later and Git. Clone your fork and open the repository root. No app server, database or API key is required.
2. Open `docs/preview.html` directly in your browser. Its example data resets on refresh.
3. Run `node scripts/check.mjs` and `git diff --check`. If you change the demo, also exercise keyboard navigation, the hint, a retry, each role preview and a narrow screen.
4. Explain the learner task and what you actually verified. Keep unrelated formatting changes out of the pull request.

## Review principles

Keep the first useful action obvious. Give each richer interface a text equivalent. Make the source of progress claims inspectable. A role description never confers permission. Preserve exports, graceful failure, accessible controls and equal access to the open-source edition. Do not add billing, tracking libraries or background model dependencies as incidental changes.

Use original or appropriately licensed examples. Never include transcripts, school rosters, real student answers, exam-board papers, credentials, private screenshots or internal project records. Use synthetic data even when reporting an issue. Report sensitive problems according to [SECURITY.md](SECURITY.md).

Be kind and specific. Address the work, avoid personal attacks and respect privacy. By contributing, you confirm that you have permission to contribute your changes under this repository's [MIT licence](LICENSE).
