# Technologists of Color Website Prototype

Static prototype for a refreshed Technologists of Color website.

## Included

- Responsive home page concept
- About, Events, Programs, Donate, and Newsletter sections
- Upcoming Luma events with search and filters
- Community event submissions and moderator dashboard at /portal.html
- ToC logo and hero background assets

Serve the folder with `python3 -m http.server 4173` and visit
http://localhost:4173/#events. The browser fetches events.json over HTTP.

## Events

Use Node 22.12+ and run npm ci in the project root. Run npm run sync to refresh
both files, or node sync-sanity.mjs for just Sanity. Reload the local preview.
The browser combines events.json and sanity-events.json by URL and start time.
Luma supplies calendar times and optional public event metadata.

In studio/ run npm ci and npm run dev. Sign in at http://localhost:3333 with
a Sanity account authorized for project 6rc3bn7z, dataset production.
Publish an Event to include it on the next refresh. The dataset is public,
so keep private notes and meeting credentials out of published listings.

On GitHub's default branch, Refresh ToC events runs every three hours or manually.
It needs permission to commit the refreshed JSON files. Hosting must serve those
changes. Local checkouts do not receive GitHub updates automatically.

## Community events

The portal uses Supabase Auth and the toc_portal function in portal.sql.
The public feed reads published submissions directly. Contact addresses and
review notes stay in private tables. The only client credential is a public
publishable key. Run npm run build:portal after upgrading the Supabase client.
Run npm test for the isolated database workflow tests.

After email confirmation, return to portal.html, sign in and complete the
organizer profile. The designated verified admin gets review access at that
step. Keep the exact portal URL in the Supabase Auth redirect allowlist.

## Preview and mail

The preview workflow publishes only website files to GitHub Pages on main
and after scheduled imports. The preview uses the same Supabase data as local.
The December 31 test listing is hidden in the preview UI only.

Apply notifications.sql after portal.sql. It installs a private review queue
and a one-minute cron worker. Configure a verified Resend domain and set
Supabase Auth custom SMTP to smtp.resend.com, port 465, username resend,
using a sending key as the password. For decision mail, store toc_from
(verified sender address) and toc_resend_key (sending key) in Supabase Vault.
Never commit secrets. Check queued decisions before enabling delivery.
The worker attempts recent decisions for 12 hours, up to five times with
the same idempotency key. Delivered means Resend accepted the request.
Check inbox delivery separately. Update the link in notifications.sql
before moving the portal to a different hostname.
