# Dashboard update
- `/admin` selects the default portal from the server-verified platform role.
- `/super-admin` requires an active platform role before querying all shops. Legacy `/admin?view=platform` redirects here.
- `/store-owner` lists only memberships; a single active/pending shop opens directly. `/store-owner?view=stores` explicitly lists memberships.
- Existing store APIs, migrations, print bridge and environment variable names are retained.
- For initial administrator nomination use `ops/sql/nominate-platform-admin.sql` after verifying the existing platform migration and substituting your verified email and UID. Activate via `/admin/security`, then sign in again.
- Landing animations use CSS and respect reduced-motion preferences.

## Before production
Run `npm ci`, `npm run lint`, `npm test`, `npm run build`. Test a normal owner, a nominated account, an active administrator, expired subscriptions, direct unauthorized portal access, and order/print flows in a preview deployment. No production database changes were made. Dependencies were unavailable in the editing environment; runtime checks are not certified.
