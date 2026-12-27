# Operating Printora

Vercel remains the production host. No paid infrastructure is provisioned by this repository. The two-origin configuration is an optional self-hosted alternative. Keep production credentials in the approved Vercel project. Use separate credentials and data for staging.

## Rehearse with two processes

1. Run `npm ci`, `npm run build`, then `node scripts/replicas.mjs` with Node 24. Ports 3311 and 3312 must be free.
2. The script starts two copies of the same build, alternates 1,000 homepage reads at concurrency 50, stops the first process, then directs 250 more reads to the survivor. It does not measure automatic failover, network latency, uploads or real user capacity.
3. For independent hosts, use two separately provisioned private machines, the same build and environment, and run `npm start` under a process manager. Set public Supabase variables at build time. Set the server secret only at runtime. Use a single shared Supabase backend and run scheduled retention on one scheduler.
4. Supply PRINTORA_DOMAIN and two private host:port values PRINTORA_ORIGIN_A and PRINTORA_ORIGIN_B to Caddy on a trusted ingress. Validate ops/Caddyfile with `caddy validate --adapter caddyfile --config ops/Caddyfile`. Block direct public access to origins and serve the site over HTTPS. For redundant ingress use a managed load balancer. The health route checks worker configuration only. Monitor actual database and storage separately.
5. In staging, stop each origin, verify availability through ingress, check sign-in and submit a small test order. Never replay a print or order POST automatically. Confirm a single job and a single bill. Simulate a storage outage and recovery before cutover.

## Capacity and recovery

- Portal metadata can be cached for 20 seconds. Submission rechecks the shop and price. Shared limits protect tracking and submission. Configure upstream body limits and per-IP rules for the actual shop network, allowing for many phones behind the same Wi-Fi address.
- Test isolated staging with synthetic small PDFs, tracking, active shop dashboards, and large uploads separately. Ramp concurrency gradually with provider approval and cost limits. Measure p95, errors, storage throughput, realtime connections and database saturation. Stop on elevated errors or backlog. A homepage read benchmark cannot certify 100,000 simultaneous users.
- App replicas still share one database. Enable verified database backups and separate private object backups with the same retention policy. Rehearse restore into an isolated project. Disable bridges before restoration, reconcile claimed and spooled jobs by hand and only resume after operator review.
- Confirmation mail uses Supabase Auth. Configure the production Site URL and exact /auth/callback redirect. Configure a verified sending domain and custom SMTP in Supabase Auth, check SPF, DKIM and DMARC on the actual sender domain and inspect a test message in Gmail. SiteEthik's contact address is not a verified SMTP sender.
