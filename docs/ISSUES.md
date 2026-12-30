# Issues

## ISS-001

**Status** OPEN

`Alumnx-System-Architecture-v1.md` has not been located. The six diagrams, the specification and the Participant Guide are the baseline, as the user confirmed. Reconcile the document if it appears.

## ISS-002

**Status** OPEN FOR HOSTED DEPLOYMENT

All six migrations are applied and verified on local Supabase only. The hosted project has no application tables yet. Invitation and reset links work locally with a local mail catcher. Hosted email delivery is unverified and needs an SMTP sender.

## ISS-003

**Status** OPEN

The Gemini key is on the free tier, limited to 15 generation requests per minute across all users. About five questions a minute reach it. Use a paid key for a public demo. Google's pricing page also says free tier content is used to improve its products, and resumes are sent to Gemini, so use only synthetic or your own resumes on this key.

## ISS-004

**Status** MITIGATED

On the development machine the hosted Qdrant name failed to resolve in 4 of 45 lookups, in short bursts, while Google's name never failed. Retrieval retries three times over about 4.6 seconds. Check this again from the hosting provider. Ingestion does not retry and can be rerun.

## ISS-005

**Status** OPEN

Google lists 7 May 2027 as the shutdown date for `gemini-3.1-flash-lite` and recommends `gemini-3.5-flash-lite`. Before then, change `GEMINI_FLASH_MODEL` and its price, then rerun the live checks.

## Known limitations

- Scanned resumes are rejected because there is no OCR.
- The jobs board rarely lists compensation, so it usually shows as not listed.
- Experience is compared only when the resume states years or date ranges.
- Failed and stalled model calls have unknown usage, so the dashboard marks totals as partial.
- The account list shows the newest 1,000 accounts. Usage tables show the top 100.
- Rolling conversation summaries are not generated. Context is the latest 12 messages.
