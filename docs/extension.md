# Import a Moodle outline from Chrome or Edge

Use this one-time import if your school permits copying course headings and you do not have a Moodle web service connection. It creates a new subject. It cannot read assignments in the background or refresh an existing course.

1. Download the [Grademy for Moodle archive](https://grademy.io/grademy-moodle.zip) and extract it. From a checkout you can use the `extension` folder directly.
2. Open `chrome://extensions` or `edge://extensions`, enable Developer mode and choose **Load unpacked**. Pick the folder containing `manifest.json`. If your device blocks extensions, use the dashboard’s calendar import instead.
3. Open a signed-in Moodle course on HTTPS. Expand the sections you want. Click Grademy in the Extensions menu. Review the course name, deselect unwanted headings and tick any material titles to keep. Click **Download outline**.
4. In Grademy, choose **Import from your browser** on Progress. If you already have subjects, open **Timetable and assessments** first. Choose the downloaded JSON file, check the topics and material titles, then save. Cancel discards the preview. Delete your downloaded outline when finished.

## Privacy and limits

The extension uses activeTab and scripting only while you invoke it. It reads displayed titles on a standard Moodle course page. It does not request passwords, fetch files, copy links, read grades, or send data over the network. The file stays on your device until you approve the import in your signed-in dashboard. Treat course names and headings as private. Check the file before sharing it.

Custom themes may hide headings or use an unsupported layout. Up to 80 distinct headings of 130 characters each can be selected. Material titles are optional and go into the course notes, with their section names, within the course notes limit. The tutor has the titles only. It needs the actual material before it can teach from the contents.

## Build and test

Run `node scripts/moodle-extension.mjs` to write `public/grademy-moodle.zip`. Only the extension manifest, popup, extractor and project licence are packaged. Run `node --import tsx --test test/moodle-extension.test.ts` and `node --test test/moodle-extension.e2e.mjs` after installing dependencies and a Playwright browser. After building the app, run `node scripts/test-browser.mjs test/moodle-browser-import.e2e.mjs` for the dashboard review, cancellation, save and duplicate checks.
