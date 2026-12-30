# Deployment

One Node.js process serves the API and the built frontend from the same origin.

## Steps

1. Create the production `.env` from `.env.example`. Set `HOST=0.0.0.0` and the `PORT` your host expects. `VITE_` values are fixed at build time, so set them before building.
2. Apply `supabase/migrations` in filename order with `supabase db push`, or run each file with `psql -1 -v ON_ERROR_STOP=1 -f`. They create the tables, policies, server-only functions and the private `resumes` bucket.
3. In Supabase Auth, set the site URL and redirect URL to the deployed origin. Invitation and password reset links return there. Configure an email sender for them.
4. Run `npm ci`, `npm run build` and `npm run ingest`.
5. Start with `node --env-file=.env apps/api/dist/server.js`. The health check is `GET /api/health`.
6. Register an account, confirm it, then make it the first administrator with `npx tsx apps/api/src/modules/auth/provision-admin.ts <account UUID>`. That administrator invites staff from the dashboard.

Rate limits are held in memory, so run one instance. Behind a reverse proxy, the general limit counts the proxy as one client. Per-account limits on messages, uploads and searches are unaffected.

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
