# Printora help

- Login fails. Use a complete email address, verify the email, check the Supabase redirect list, and restart after changes. If keys changed on Vercel, redeploy.
- Super admin missing. Verify the owner UID and email in private.platform_access. Open /admin/security, change the password, then sign back in. Old sessions cannot approve subscriptions.
- Portal unavailable. Check subscription, validity, shops.active, portal_enabled and slug. Recreate QR from the live site if it points to localhost.
- Price missing. Add the exact paper, mode and side rate. Use all if a range does not exist in every file. Reload after a price change.
- Queue not updating. Refresh after one minute. Check Realtime publication, network, membership and plan. If a submission timed out, ask the counter to check the queue before you submit again.
- Printer offline. Check config.json, Windows printer status, default printer, running bridge and bridge.log. Credentials lost or leaked? Set the corresponding printer_devices.active to false in Supabase, remove that PC's config and pair again. Keep logs private.
- A failed download can be retried before spooling. For a stuck claimed, downloading or spooling job, stop the bridge and inspect actual paper, Windows queue and log by job ID. Do not blindly reset or repeat a job. A database administrator must reconcile uncertain jobs with physical evidence. Check the temp folder after a crash and securely remove stale copies when no job is running.
- File cleanup. Review cron history daily. Reconcile interrupted submitted orders and orphaned storage objects manually. Do not delete an active order's files.
