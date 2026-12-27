# Security and privacy

## Reporting an issue

[Report a vulnerability privately](https://github.com/amirgulubayli/grademy/security/advisories/new) for the hosted beta or the current release. Include the version, which boundary was affected and a minimal reproduction using invented records. Please leave credentials, real answers and student identities out of reports. Avoid public issues for private problems.

## What to protect

- Google sign-in is optional. Existing users must sign in and confirm the link in their own account. The hosted Worker verifies Google identity through Supabase Auth. Only a hash of the Google subject identifier is stored for sign-in. AI permissions require a separate consent step.
- A sign-in key controls the account. Keep it in a password manager. A passkey is an additional way in. Changing your key invalidates other website sessions. Manage passkeys and AI connections separately.
- An assistant with read access can retrieve your personal study history. Write access also permits saving and updating course content and attempts. Pause AI saves in Teaching preferences or revoke the connection under AI connections. Personal connection keys expire after 30 days.
- A one-use sharing link still requires the sender to confirm the intended account. Compare the account ID privately before approving. Ending access cannot recall copies already kept by the recipient.
- A JSON backup contains study content in plain text. A SQLite file can also contain account data. Protect both, including database recovery copies. Never check them into version control.

## Hosting

Local mode is designed for the loopback interface. Use the [hosting guide](docs/hosting.md) if you need public HTTPS and OAuth. Treat the browser, course materials, AI-generated text and third-party clients as untrusted input. Do not enable request-body logging or paste sign-in or connection keys into a prompt.

The hosted beta accepts adults only. A role is a navigation preference. Data access depends on grants checked by the server. Usage counts are optional and separate from the private study record. See the [privacy notice](https://grademy.io/privacy) and [terms](https://grademy.io/terms).

Tests cover common account, consent and record boundaries. An independent security and privacy review remains a release goal before expansion to schools or minors.
