# Progress

Phase 0 and Stages 1 to 4 are complete against local Supabase with the real Gemini, Qdrant and Alumnx Jobs services. Stages 5 and 6 are partly done. Nothing has been deployed.

## Verification on 2026-12-30

- Type check, lint and production build pass. All 80 Vitest tests pass. `npm audit --omit=dev` reports no vulnerabilities.
- `verify:live` passes for knowledge, career and platform.
- Row-level security assertions pass with all migrations applied. Server functions are closed to browser roles.
- Checked in a browser: sign-in, resume upload, job search and attaching jobs on the development server, then a cited answer, rating, sources and the dashboard on the production build. Dashboard and chat were also checked at mobile width with no overflow or console errors.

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

Hosted migrations, email delivery, staff invitation and password reset links, the staff view in a browser, moderation dialogs submitted from the browser, and sending a job-specific question from the browser. The API paths for moderation and job questions pass in the live checks.
