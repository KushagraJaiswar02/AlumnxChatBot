# Progress

Phase 0 and Stages 1 to 5 are complete against local Supabase with the real Gemini, Qdrant and Alumnx Jobs services. Stage 6 is prepared but nothing has been deployed. See [specification compliance](COMPLIANCE.md) for the audit.

## Verification on 2026-12-30

- Type check, lint and production build pass. All 90 Vitest tests pass.
- `verify:live` passes for knowledge, career (PDF, DOCX and DOC), platform and resilience.
- All six migrations apply in order to an empty database. Row-level security assertions pass.
- Checked in a browser on the production build: staff invitation and password setup, password reset, expired links, staff dashboard limits, DOC upload, job search, a job comparison, usage by stage, and deleting a resume, a conversation and an account.
- Staff cannot raise their own role, read other profiles, or reach administrator endpoints. Refusals are audited.
- With Gemini, Qdrant, the jobs board or Supabase unavailable, requests fail within 5 seconds with a clear message and no partial data.
- Retrieval found the right passage for 10 of 10 answerable questions, first or second each time.

## Found while verifying

The model shortened a quoted table row with an ellipsis in 2 of 26 sampled drafts, so a correct fee answer was replaced by the fallback. Abbreviated quotes are now accepted when their parts appear in order within one row or paragraph.

## Measurements

Small samples from one machine on the free tier.

| Operation                    | Typical | Slowest seen in a passing run |
| ---------------------------- | ------- | ----------------------------- |
| Grounded answer              | 4.0 s   | 8.7 s                         |
| Job-specific answer          | 1.7 s   | 1.7 s                         |
| Resume upload to profile     | 1.5 s   | 3 s in the browser            |
| Job search with descriptions | 2.0 s   | 2.0 s                         |

A cited answer in the browser check used 3,442 tokens at an estimated $0.0013.

## Not verified

Hosted migrations, hosted email delivery, and behaviour behind a real reverse proxy.
