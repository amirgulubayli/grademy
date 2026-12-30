# Study from an open Moodle tab

If your assistant has permission to use your browser, ask it to find your open Moodle course. An MCP connection alone cannot inspect tabs. For a chat without browser access, use the optional Chrome or Edge extension.

1. [Download Grademy for Moodle](https://grademy.io/grademy-moodle.zip), extract the folder and use **Extensions → Developer mode → Load unpacked**. Select the folder containing manifest.json. In an existing unpacked installation, replace its files and click Reload.
2. While signed in at [Grademy](https://grademy.io/app), click the extension, choose **Link this browser** and approve the two sites. One browser can be linked per account.
3. Leave your UCL Moodle course page open. In a connected chat, ask “What should I study from my open Moodle course?” The next general study context can include recent course headings. Ask again in a minute if the page was still loading.

The extension checks up to four recently used, non-private UCL Moodle course tabs, with up to twelve visible sections and four material titles per section. It shares those titles with Grademy and connected tutors, never the files, forms, cookies or browsing history. A course heading alone is no evidence of what you learned. The browser key can only replace or clear this temporary list. You can stop sharing via the extension, under Use Moodle, or by signing out of the linked Grademy session. Snapshots stop appearing after 150 seconds without a refresh. Information already received by an assistant may remain with that provider.

## One-time outline

On a supported Moodle course page, open the extension and choose sections and any material titles to include. Download the outline and review it in **Use Moodle → Import from your browser** before saving a subject. This works without background permissions. Keep the file private.

## Updates

Hosted MCP teaching logic and study context update on the server. You do not need to reinstall for ordinary changes. If a client caches newly added tools, refresh its tool list where supported. Unpacked extensions and locally hosted servers need their own updates.

## Build and test

Run `node scripts/moodle-extension.mjs` to write `public/grademy-moodle.zip`. Only the extension manifest, background worker, popup, extractor and project licence are packaged. Run `node --import tsx --test test/moodle-extension.test.ts` and `node --test test/moodle-extension.e2e.mjs` after installing dependencies and a Playwright browser. After building the app, run `node scripts/test-browser.mjs test/moodle-browser-import.e2e.mjs` for the dashboard review, cancellation, save and duplicate checks.
