# Issues

## ISS-001

**Status** OPEN

`Alumnx-System-Architecture-v1.md` has not been located. The six diagrams, the specification and the Participant Guide are the baseline, as the user confirmed. Reconcile the document if it appears.

## ISS-002

**Status** OPEN FOR HOSTED DEPLOYMENT

All five migrations are applied and verified on local Supabase only. The hosted project has no application tables yet. Hosted sign-up, email delivery and invitations are unverified.

## ISS-003

**Status** OPEN

The Gemini key is on the free tier, limited to 15 generation requests per minute across all users. About five questions a minute reach it. Use a paid key for a public demo.

## ISS-004

**Status** MITIGATED

The hosted Qdrant name failed to resolve for a moment several times during testing. Retrieval now retries twice with short waits. Ingestion does not retry and can be rerun.

## Known limitations

- Scanned resumes are rejected because there is no OCR. Legacy `.doc` parsing is implemented but was not tested with a real file.
- The jobs board rarely lists compensation, so it usually shows as not listed.
- Experience is compared only when the resume states years or date ranges.
- Failed and stalled model calls have unknown usage, so the dashboard marks totals as partial.
- The account list shows the newest 1,000 accounts. Usage tables show the top 100.
- Rolling conversation summaries are not generated. Context is the latest 12 messages.
