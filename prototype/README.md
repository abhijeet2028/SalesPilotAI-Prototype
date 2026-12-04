# SalesPilotAI clickable prototype

A single-file, clickable demo of the SalesPilotAI platform, built to go with the BrandPulse pitch deck.
Open `index.html` in any browser. No build step, no backend.

All data is sample data. Sign-in, AI writing, file extraction (except real CSV parsing) and sending are **simulated**; no email is sent.

## Screens (matching the deck's 6-step workflow)

1. **Senders** - connect Gmail / Microsoft 365 / SMTP inboxes; capacity meter toward 10,000 emails a day; 28-day warm-up per inbox.
2. **Contacts** - drop CSV, Excel, PDF or Word files; maps Name, Email, Role, Team; flags duplicates, invalid emails and unsubscribes.
3. **Campaigns** - Student and Placement campaign types.
4. **Write with AI** - 5 tones, per-recipient preview with `{{first_name}}`-style fields, 7-point inbox (spam) check.
5. **Send queue** - live simulation with sender rotation, per-minute throttle, daily caps, bounce suppression. Tick "Demo at full scale" for 10,000 recipients.
6. **Follow-ups** - multi-step, stops automatically when someone replies.

Plus an analytics overview and a preview of AI reply sorting (a planned upgrade). Use **Start guided demo** in the top bar to walk a client through it.
