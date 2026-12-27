# V1 audit

## What V1 contained

- Static `index.html`, `styles.css` and `app.js` customer/admin demo.
- Orange/cream branding, responsive upload form and basic print options.
- Browser-local order list and shop price settings.
- Loopback-only Node bridge that discovered Windows printers.

## Critical gaps found

- Orders and settings lived in `localStorage`; a customer's phone could not send an order to the shop computer.
- File bytes were never uploaded anywhere.
- Every file was priced as one page.
- No authentication, database, private storage, RLS, shop isolation or real-time updates.
- The Print button immediately marked an order completed without printing.
- The bridge allowed permissive CORS and only listed printers; it had no device authentication or job lifecycle.
- No duplicate-print protection, tracking verification, audit log, reports, tests or production deployment setup.

## Preserved in V2

- Simple three-step mobile customer flow.
- Orange/cream visual identity and familiar print settings.
- Windows-installed printer discovery concept.

V2 replaces the unsafe local-only data path while keeping those useful UX ideas.
