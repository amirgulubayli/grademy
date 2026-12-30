# Connect Moodle

In [Progress](https://grademy.io/app?from=moodle#progress), open **Timetable and assessments → Moodle sync**. Before your first subject, choose **Use Moodle** on Progress. Use a web service token issued for this purpose by your school. Keep tokens and private links out of chat. Never enter your school password in Grademy.

Choose up to six enrolled courses and review what your connected tutors can read. Grademy checks for changes roughly hourly while your server runs. Refresh now for a new check. Disconnect removes the encrypted token and latest snapshot. Reconnect to change your selection. Saved subjects and confirmed homework remain yours.

The next general study context can include selected sections, resource titles, upcoming tasks, submission status, grades and short feedback. Only the nearest twelve assignments across courses receive detailed checks. A partial result means some information was unavailable. Open the original activity to verify a deadline or read a file. Share relevant material directly with the tutor if permitted. Nothing submits work or changes grades.

## If your school restricts tokens

- Use **Moodle and university calendars** to save an approved private iCalendar export link. Tick the hourly option on the saved feed to share up to ten upcoming point deadlines with connected tutors. This is separate from checking when you open the timetable. Turning it off removes that list. Review changes before adding homework to the plan.
- The [browser extension](extension.md) can share open UCL Moodle course headings with your connected tutor. A one-time outline import is available for other Moodle sites.

## Operator setup

Apply migrations through 0022. Configure GRADEMY_MOODLE_HOSTS, GRADEMY_FEED_HOSTS and a private 32-byte GRADEMY_FEED_KEY encoded as 64 hex digits as described in [Hosting](hosting.md). Use trusted root Moodle sites only. Allow core_webservice_get_site_info, core_enrol_get_users_courses and core_course_get_contents. Optional mod_assign_get_assignments and mod_assign_get_submission_status provide additional assignment data. The minute trigger checks up to one due course connection and four due calendars per tick. Busy instances may take longer. The laptop service must stay running.

## Launch from a Moodle activity

A school administrator can register an LTI 1.3 external tool. Set the initiation URL to /lti/login and the tool URL and allowed redirect URI to /lti/launch on your HTTPS Grademy origin. Choose a new window. Disable grade services, roster access and identity sharing. Set GRADEMY_LTI at Worker build time or Node startup to a JSON object with issuer, auth, jwks, clientId and deploymentId from that registration. Use the exact platform issuer and its HTTPS authorization and public key endpoints. This build supports one registered deployment per instance.

The signed resource launch opens Progress using the learner's own Grademy sign-in. It grants no course API access. A five-minute single-use browser check protects the launch. Unregistered launches are disabled. See the [LTI core specification](https://www.imsglobal.org/spec/lti/v1p3/).
