# Deployment

One Node.js process serves the API and the built frontend from the same origin.

## Environment

| Variable                                                         | Needed for          | Notes                                                                |
| ---------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`                       | Everything          |                                                                      |
| `SUPABASE_SECRET_KEY`                                            | Everything          | Server only                                                          |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`             | Browser sign-in     | Read at build time. Must match the two values above                  |
| `GEMINI_API_KEY`, `GEMINI_FLASH_MODEL`, `GEMINI_EMBEDDING_MODEL` | Answers and resumes | Server only. Changing the embedding model requires `npm run ingest`  |
| `GEMINI_PRICING_JSON`                                            | Cost estimates      | Copy it from `.env.example`. Costs are unknown without it            |
| `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION`              | Knowledge answers   | The collection name defaults to `alumnx_knowledge`                   |
| `ALUMNX_MCP_URL`                                                 | Job search          | Personal and secret. Must be https                                   |
| `HOST`, `PORT`                                                   | Hosting             | Use `HOST=0.0.0.0`                                                   |
| `TRUST_PROXY_HOPS`                                               | Rate limits         | Use 1 behind one reverse proxy. With 0, all visitors share one limit |

## Migrations

Take a backup first if the project holds data. Apply the files in this order, each in one transaction, and stop at the first error.

1. `20261230000100_foundation.sql`. Tables, policies and the private `resumes` bucket.
2. `20261230000200_conversation_turn.sql`. Atomic message pairs.
3. `20261230000300_career_persistence.sql`. Resumes and job searches.
4. `20261230000400_turn_usage.sql`. Usage per question.
5. `20261230000500_analytics_admin.sql`. Dashboard, feedback and moderation.
6. `20261230000600_usage_stages.sql`. Usage per stage.

Use `supabase db push`, or `psql -X -1 -v ON_ERROR_STOP=1 -f <file>` for each. The sequence was replayed on an empty database. Then run `tests/foundation-rls.sql`, which rolls back its own records.

## Checklist

1. Check the target Supabase project is the intended one and has no earlier application tables.
2. Apply the migrations and run the row-level security check.
3. In Supabase Auth, set the site URL and redirect URL to the deployed origin.
4. Configure an SMTP sender. Supabase's built-in sender is for testing and is heavily limited, so confirmation, invitation and reset emails need your own.
5. Set the variables above in the host's secret store.
6. Build with `npm ci` and `npm run build`. Development dependencies are needed for the build.
7. Run `npm run ingest` and check that it reports an active collection.
8. Start with `node apps/api/dist/server.js`. The health check is `GET /api/health`.
9. Register an account, confirm it, then make it the first administrator with `npx tsx apps/api/src/modules/auth/provision-admin.ts <account UUID>`.
10. Follow the [demo walkthrough](DEMO.md) on the deployed URL. Include an invitation and a password reset.
11. Search the browser bundle and the logs for secrets before sharing the URL.

Run one instance, because rate limits are held in memory.

## Rollback

- **Application.** Redeploy the previous build. Migration 6 changes what `read_conversation_usage` returns, so an older build also needs that function restored from migration 4. Only the usage display is affected.
- **Database.** On a new project with no users, recreate the project or restore the backup. Once there is user data, fix forward with a new migration. Do not drop tables.
- **Knowledge index.** Each ingestion creates a new collection and moves the alias after validation. Point the alias back at the previous collection to undo it.
- **Credentials.** If a key leaks, rotate it at the provider, update the host and restart.

## Test accounts

Register normal accounts through the app. Create staff through the dashboard invitation. Share credentials privately, never in the repository.

## Troubleshooting

| Symptom                                   | Cause and fix                                                                                                                                                                            |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "The assistant couldn't answer right now" | The API log has the request ID and a safe cause. Status 429 is the Gemini quota. The free tier allows 15 generation requests per minute for the project and an answer uses two or three. |
| Every knowledge answer is unverified      | Run `npm run ingest` and check `QDRANT_COLLECTION`.                                                                                                                                      |
| Estimated cost is unknown                 | Set `GEMINI_PRICING_JSON` with rates for the configured model names.                                                                                                                     |
| "The Alumnx jobs board isn't responding"  | Check `ALUMNX_MCP_URL`.                                                                                                                                                                  |
| A resume can't be read                    | Scanned resumes have no selectable text. OCR is not included.                                                                                                                            |
