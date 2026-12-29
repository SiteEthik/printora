**For existing V3.5 sites use UPDATE-3.5.3.txt. No new SQL is needed for this update. The original setup notes below are for earlier versions.**

# Printora Cloud 3.5 | Existing installation upgrade

1. Queue clear karo, old connector stop karo, database backup lo. Existing V3 with platform access mein sirf `supabase/migrations/20261226140000_print_recovery.sql` Supabase SQL Editor mein ek baar run karo. Fresh install ke liye neeche ke database steps ke baad ye migration lagao.
2. Same Vercel project mein source deploy karo. Supabase credentials preserve karo. Production environment mein CRON_SECRET set karo. Public prefix mat lagao.
3. Supabase Vault mein do secrets banao. `printora_url` mein production HTTPS origin without trailing slash aur `printora_cron` mein wahi CRON_SECRET rakho. Ab `ops/sql/minute-cleanup.sql` SQL Editor mein run karo. Supabase Cron mein printora-retention active check karo. HTTP 200 verify karo using select status_code,created from net._http_response order by created desc limit 5. Cron ke bina sirf Vercel daily fallback chalega.
4. Windows PC par windows-print-bridge/UPDATE.txt follow karo. Sirf website deploy karne se existing local print engine change nahi hoga.
5. Store Settings mein Auto-delete minutes set karo (1–129600, default 10). First Windows spool, cancellation ya failure par deadline set hoti hai. Pending orders safe hain. Reprint aur Verify done timer extend nahi karte. Failed job ka normal retry naya cycle start karta hai. Old closed files purane day-based rule par expire hongi. Expiry par new downloads aur print requests block hain. Storage cleanup next successful minute run par 500 files per batch karta hai. Bills retained hain. Downloads, backups, spooler copies aur pehle se issue hue signed links alag hain.
6. Dummy order se test karo. Single page print karo, tray check karo, phir Reprint aur Verify done use karo. Ek hi bill aur deadline check karo. Expiry ke baad private Storage bucket mein object removal bhi verify karo.
7. PDF aur photos local PC par printable image PDF mein convert hote hain. Entirely white selection block hota hai. Mixed documents mein blank sides preserve hoti hain. Large documents exceeding the 180 MiB encoded image limit per file must be split. Physical print quality depends on the driver and printer.

## Store workflow

- Store create ke baad direct dashboard khulta hai. Pending store mein approval tak QR aur Refresh milte hain. Single store login direct hai. Stores link se sab stores dekho.
- Pending ya failed order mein Edit → options badlo → naya estimate check karo → Save changes → Print. Range har document par apply hoti hai.
- Cancelled order mein Delete sirf owner/admin ke liye hai. Confirmation ke baad order aur documents permanently remove honge. Audit entry rahegi.
- Refresh se latest orders aur printer status dekho. Automatic updates bhi chalu hain.


Ye Smart CSC V2 ka multi-store upgrade hai. ZIP extract karo. Website ko hosting aur Supabase chahiye. Windows bridge sirf printer wale PC par chalega.

## 1. Database set karo

1. Supabase dashboard mein apna project kholo. Existing project ka backup lo aur pehle staging copy par test karo.
2. SQL Editor → New query kholo. Fresh project mein supabase/migrations se 20261222170259_v2_initial_schema.sql ka poora text paste karke Run karo. Agar V2 tables pehle se hain toh ye step skip karo.
3. 20261224083234_printora_stores.sql ek baar run karo. Existing stores ka access pehle jaisa rahega, new stores pending rahenge. Purane store mein sirf ek default printer rakho.
4. Upgrade ke liye 20261225183000_platform_access.sql ek baar chalao. Storage mein print-documents private rehna chahiye. Authentication mein email signup aur confirmation enable karo. Real users ke liye SMTP configure karo.
5. Purane store ki membership automatically kisi naye user ko nahi milti. Agar printora URL reserved hai toh alag slug lo. Existing unowned store recover karne ke liye pehle ownership verify karo. Table Editor mein shop_members mein correct shop_id aur verified Auth user_id ke saath role owner aur active true set karo. Store settings mein portal enable karo.

## 2. Website chalao

1. Node.js 24 LTS install karo. Extracted folder mein terminal kholo. Windows par ye commands ek ek karke chalao.

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

2. VS Code mein .env.local edit karo. Supabase Connect / API Keys se project URL aur publishable key matching NEXT_PUBLIC_SUPABASE fields mein daalo. SUPABASE_SECRET_KEY mein server secret rakho. CRON_SECRET ke liye password manager se 40 random characters generate karo. Secret keys, .env.local aur bridge config kisi ko share mat karo.
3. npm.cmd run dev chalao aur http://localhost:3000 kholo. Shop login → New here? Create your store se apne real email aur unique password se register karo. Email confirm karo. Supabase Authentication → Users mein apne verified account ka UID copy karo.
4. SQL Editor mein sirf apne verified UID ke liye ek baar `insert into private.platform_access(user_id,registered_email) select id,email from auth.users where id='YOUR_UID' and email_confirmed_at is not null on conflict do nothing;` run karo. Dashboard → Set up Super Admin mein unique password set karo. Dobara login ke baad /admin?view=platform khulega. Access hatane ke liye private.platform_access se us UID ki row delete karo.
5. Hosting ke liye source ko private Git repository mein rakho. Vercel → New Project se import karo. Root mein package.json hona chahiye. Next.js preset rakho. Settings → Environment Variables mein .env.local ki values add karo. NEXT_PUBLIC_APP_URL mein actual HTTPS website URL daalo. Deploy karo. URL baad mein mila ho toh update karke redeploy karo.
6. Supabase Authentication → URL Configuration mein Site URL website ka HTTPS address rakho. Redirect allow list mein website ka /auth/callback URL aur local testing ke liye http://localhost:3000/auth/callback add karo. Public QR hamesha final domain se download karo.

## 3. Store aur subscription

- Shop owner apna account banaye, sign in kare aur My stores → Create your store khole. Name, owner, phone, address, hours aur unique URL ending bhare. Email verified login se aata hai.
- A4, A3, A5, Legal aur Letter ke B&W / Color aur single / double ke 20 rate options hain. Unavailable options blank chhodo. Double-sided rate bhi har printed side ka hai. 3 pages × 2 copies × ₹1.50 = ₹9. Same range har document par apply hoti hai.
- Create store & generate QR → Save QR. Store owner payment reference de sakta hai. Tum Super admin mein actual payment independently verify karo, days set karo aur Approve dabao. Payment gateway ya auto debit included nahi hai. Renewal remaining validity se extend hota hai. Suspend ya expiry par new orders, store dashboard aur bridge requests block hote hain. Already downloaded files, issued links aur Windows spooler mein ja chuka kaam wapas nahi liya ja sakta.
- Customer /print/STORE-SLUG par PDF, JPEG ya PNG drag kare ya phone se select kare. Up to 10 files, 4 MiB combined, 2,000 pages per PDF, 40 megapixels per image. Word/Excel/HEIC ko pehle PDF ya JPEG mein export karo. Estimate check karo aur submit ke baad Order ID aur code save karo. /track par dono chahiye.
- Dashboard mein latest 500 orders search aur export kar sakte ho. Sales completed bills ka total hai, cash collection ka proof nahi. Today aur monthly totals poore store ke hain, India time mein.

## 4. Windows USB printing

1. Manufacturer driver install karo aur Windows Settings se test page print karo. Node.js 24 LTS install karo.
2. HTTPS website par owner login → dashboard → Printers → Pair Windows PC · Download ZIP. Printora-Connect.zip private hai. Isko share ya GitHub par upload mat karna. Har PC aur store ki alag pairing hai.
3. ZIP par right click → Extract All → folder mein Start-Printora.cmd double-click karo. Pehli baar internet chahiye. Window open rakho. Agli baar wahi file chalao, dobara pairing zaroori nahi. Purani config.json akele se program start nahi hota.

4. Window khuli rakho. Automatic startup ke liye Task Scheduler mein same logged-in Windows user ke logon par node.exe ko full index.js path ke saath run karo. install-service.ps1 sirf check aur command dikhata hai.
5. Dashboard mein printer ko Manage se default set karo. Unused ya virtual printers disable karo. Print dabane se job queue hogi. Windows print command return hone ke baad paper physically check karo, phir Verify done dabao. Actual output ke bina complete mat karo.
6. Real use se pehle sample image aur multi-page PDF par copies, custom range, landscape, color, duplex aur offline case test karo. Drivers unsupported options ignore kar sakte hain. Physical printing is package ke liye abhi verify nahi hui hai.

## Checks and operating limits

Run npm.cmd test, npm.cmd run lint and npm.cmd run build. Tests use embedded PostgreSQL with emulated Supabase roles and mock Storage/API calls. Hosted Auth, email, realtime, QR scan on mobile and USB output require installation checks. Use two separate stores and verify one cannot read the other's queue before accepting private documents.

Supabase Cron handles minute cleanup. Vercel runs a daily fallback. Monitor the cron, stale uploads, backup retention and private bucket usage. Pending files need operator review. File parsing is not antivirus scanning. Before public rollout, add malware scanning, external rate limiting (current limiter is per instance), monitoring and a review process for interrupted jobs. Use a restricted Windows account and keep the print software patched.

See docs/TROUBLESHOOTING.md for recovery. docs/V1_AUDIT.md is historical context only.

### PRINTORA 3.5.5 upload-size deployment note

The application-side ceiling is 100 MiB (combined across up to 10 files), and the `print-documents` private Supabase Storage bucket plus `order_files.size_bytes` constraint are updated by `20261230100000_upload_limit_100mb.sql`. Apply this migration in Supabase before deploying. Set `MAX_UPLOAD_BYTES=104857600` (or leave unset) in the server environment.

**Important hosting constraint:** this version still submits files through the Next.js multipart API route. Vercel's request-body limit is lower than 100 MiB, so 100 MiB uploads cannot be guaranteed on Vercel until the upload workflow is changed to direct, signed Supabase Storage uploads with a finalize-order API. Self-hosted deployments must also raise their reverse-proxy request-body limit to at least 105 MiB. Supabase project-level upload limits must permit 100 MiB; the bucket setting cannot exceed the project's configured maximum.
