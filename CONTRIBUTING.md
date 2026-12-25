# Contributing to grademy

Start with the [product plan](PLAN.md) and [delivery backlog](docs/delivery.md). The [study guide](docs/guide.md) covers the running application. A useful contribution should help a learner start, understand, resume or verify something.

## A useful first contribution

- Improve the [portable brief](skills/grademy/SKILL.md) with a before-and-after example using an invented course.
- Add an original teaching scenario that exposes a mistake, the smallest useful hint and a later independent check.
- Try the [design walkthrough](docs/preview.html) with a keyboard or at phone width. Describe the task that was difficult.
- Check a provider limitation against the provider's public documentation. Give the date, supported plan, region and a fallback. Remove personal information.

## Working locally

1. Use Node.js 22.21 or later and Git. Clone your fork, open the repository root and run `npm ci`.
2. Run `npm run build` and `npm start`. Open `http://127.0.0.1:4173`. Local data is stored in `data/grademy.sqlite`. The [offline example](docs/preview.html) resets on refresh.
3. Run the [release checks](docs/hosting.md#verify-a-release) with the default local test settings. If you change the demo, also exercise keyboard navigation, the hint, a retry, each role preview and a narrow screen.
4. Explain the learner task and what you actually verified. Keep unrelated formatting changes out of the pull request.

After building the app and installing Chromium, run `npm run gallery -- --verify` to exercise the README examples with fictional records. It writes previews to `test-results/gallery`. Use `npm run gallery` when you intend to refresh the four published screenshots.

For the connected tutor, start with the smallest exercise in the [release test map](docs/tutor-release.md). Run `npm run test:tutor` and `npm run evaluate:pilot`. A new subject can start with a [fictional teaching example](evals/pilot/README.md). Keep reviewer keys separate from learner prompts and offer another way to respond. Add an independent regression case before changing how a saved result counts.

## Review principles

Keep the first useful action obvious. Give each richer interface a text equivalent. Make the source of progress claims inspectable. A role description never confers permission. Preserve exports, graceful failure, accessible controls and equal access to the open-source edition. Do not add billing, tracking libraries or background model dependencies as incidental changes.

Use original or appropriately licensed examples. Never include transcripts, school rosters, real student answers, exam-board papers, credentials, private screenshots or internal project records. Use synthetic data even when reporting an issue. Report sensitive problems according to [SECURITY.md](SECURITY.md).

Be kind and specific. Address the work, avoid personal attacks and respect privacy. By contributing, you confirm that you have permission to contribute your changes under this repository's [MIT licence](LICENSE).
