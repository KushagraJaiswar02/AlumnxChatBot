# API and module contracts

The public liveness endpoint is `GET /api/health`. It returns `{ "status": "ok" }` when the API process can handle requests. The API returns errors as `{ "error": { "code", "message", "requestId" } }` and sends `X-Request-Id`. Request logs contain only the generated request ID, method, status, and duration.

Shared Zod schemas live in `packages/shared/src/index.ts`. The feature routes below are the integration contract. They are implemented in their assigned stages.

| Method and path                          | Input                                    | Success payload            | Stage |
| ---------------------------------------- | ---------------------------------------- | -------------------------- | ----- |
| GET /api/me                              | Supabase bearer token                    | profile                    | 1     |
| PATCH /api/me                            | displayName, nullable                    | profile                    | 1     |
| POST /api/admin/staff/invitations        | ADMIN, email                             | invited staff profile      | 1     |
| GET /api/conversations                   | Authenticated owner                      | conversation[]             | 1     |
| POST /api/conversations                  | createConversation                       | conversation               | 1     |
| GET /api/conversations/:id/messages      | conversation ID                          | message[]                  | 1     |
| POST /api/conversations/:id/messages     | sendMessage                              | message[] for the new turn | 1–2   |
| GET /api/resumes                         | Authenticated owner                      | resume[]                   | 2     |
| POST /api/conversations/:id/resumes      | multipart field `file`                   | resume                     | 2     |
| POST /api/conversations/:id/job-searches | findJobs                                 | jobSearch                  | 2     |
| PUT /api/messages/:id/feedback           | submitFeedback                           | feedback rating            | 3     |
| GET /api/analytics/overview              | Inclusive dateFilter in UTC, staff/admin | analytics                  | 3     |

Feature handlers validate inputs and authorize the request. Invalid input is 400, missing or invalid authentication is 401, inactive accounts or disallowed roles are 403, and inaccessible user-owned IDs are 404. Login and registration use Supabase Auth. Privileged mutations and analytics run through the API. The frontend uses the same origin in production and Vite's API proxy in development.

## Data boundaries

- Conversations and child records enforce matching owner IDs in PostgreSQL. A user's role and lifecycle status come from `profiles`.
- Files use the private `resumes` bucket under an owner ID prefix. Use only the client's publishable Supabase credentials in the browser.
- Use only `search_jobs_by_resume` and `search_jobs_by_keyword`. Discover verified tool descriptors before defining argument and result mappings.
- Usage events use UUIDs for per-call deduplication and nullable values for unavailable metrics. Human feedback and AI sentiment have separate records.
