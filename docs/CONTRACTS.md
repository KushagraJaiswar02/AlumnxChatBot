# API and module contracts

The public liveness endpoint is `GET /api/health`. It returns `{ "status": "ok" }` when the API process can handle requests. The API returns errors as `{ "error": { "code", "message", "requestId" } }` and sends `X-Request-Id`. Request logs contain only the generated request ID, method, status, and duration.

Shared Zod schemas live in `packages/shared/src/index.ts`. The feature routes below are the integration contract. They are implemented in their assigned stages.

| Method and path                              | Input                     | Success payload                                  | Access                    |
| -------------------------------------------- | ------------------------- | ------------------------------------------------ | ------------------------- |
| GET /api/me                                  |                           | profile                                          | Any active account        |
| PATCH /api/me                                | displayName, nullable     | profile                                          | Any active account        |
| GET /api/conversations                       |                           | conversation[]                                   | Owner                     |
| POST /api/conversations                      | createConversation        | 201 conversation                                 | Owner                     |
| GET /api/conversations/:id/messages          |                           | message[] including saved feedback               | Owner                     |
| POST /api/conversations/:id/messages         | sendMessage               | 201 message[] for the new turn                   | Owner                     |
| GET /api/conversations/:id/usage             |                           | conversationUsage                                | Owner                     |
| DELETE /api/conversations/:id                |                           | 204                                              | Owner                     |
| DELETE /api/resumes/:id                      |                           | 204, also removes the file and its job results   | Owner                     |
| DELETE /api/me                               |                           | 204, also removes all files and data             | USER, STAFF               |
| GET /api/resumes                             |                           | resume[], newest first                           | Owner                     |
| POST /api/conversations/:id/resumes          | multipart field `file`    | 201 resume                                       | Owner                     |
| POST /api/conversations/:id/job-searches     | findJobs                  | 201 jobSearch, ranked                            | Owner                     |
| GET /api/conversations/:id/job-searches      |                           | jobSearch[], newest first, at most 5             | Owner                     |
| PUT /api/messages/:id/feedback               | submitFeedback            | submitFeedback                                   | Owner, assistant messages |
| GET /api/analytics/overview?from&to          | dateFilter, inclusive UTC | analytics                                        | STAFF, ADMIN              |
| GET /api/analytics/usage?from&to&by          | usageBreakdownQuery       | usageBreakdown                                   | STAFF, ADMIN              |
| GET /api/admin/accounts                      |                           | managedAccount[]                                 | STAFF, ADMIN              |
| POST /api/admin/accounts/:id/recommendations | recommendModeration       | 201 `{ "recorded": true }`                       | STAFF, ADMIN              |
| PATCH /api/admin/accounts/:id/status         | changeAccountStatus       | managedAccount                                   | ADMIN                     |
| POST /api/admin/staff/invitations            | email                     | 201 profile                                      | ADMIN                     |
| GET /api/admin/moderation                    |                           | auditEntry[], recommendations and status changes | STAFF, ADMIN              |
| GET /api/admin/audit                         |                           | auditEntry[], newest 200                         | ADMIN                     |

Feature handlers validate inputs and authorize the request. Invalid input is 400, missing or invalid authentication is 401, inactive accounts or disallowed roles are 403, and inaccessible user-owned IDs are 404. Login and registration use Supabase Auth. Privileged mutations and analytics run through the API. The frontend uses the same origin in production and Vite's API proxy in development.

## Data boundaries

- Conversations and child records enforce matching owner IDs in PostgreSQL. A user's role and lifecycle status come from `profiles`.
- Files use the private `resumes` bucket under an owner ID prefix. Use only the client's publishable Supabase credentials in the browser.
- Use only `search_jobs_by_resume` and `search_jobs_by_keyword`. Discover verified tool descriptors before defining argument and result mappings.
- Usage events use UUIDs for per-call deduplication and nullable values for unavailable metrics. Human feedback and AI sentiment have separate records.
