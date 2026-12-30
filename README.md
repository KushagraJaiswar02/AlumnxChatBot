# Alumnx AI

A web assistant for Alumnx AI Labs. It answers questions from the official knowledge base with citations, matches resumes to jobs on the Alumnx board, and gives staff usage, feedback and moderation tools.

## Setup

You need Node.js 24, a Supabase project, a Qdrant cluster, a Gemini API key and the Alumnx Jobs MCP URL.

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and fill it in. Only `VITE_` values reach the browser.
3. Apply every file in `supabase/migrations` in order. See [deployment](docs/DEPLOYMENT.md).
4. Load the knowledge base with `npm run ingest`. It is safe to repeat. A changed document becomes a new version that goes live only after validation.
5. Run `npm run dev:api` and `npm run dev:web` in separate terminals, then open `http://localhost:5173`.

## Checks

| Command                                                     | What it covers                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`, `npm run lint`, `npm run format:check` | Static checks                                                                                          |
| `npm test`                                                  | Unit and HTTP tests with fixtures, no credentials needed                                               |
| `npm run build`                                             | Production build                                                                                       |
| `npm run verify:live -- knowledge`                          | Real grounded answers, fallbacks, partial answers and prompt injection                                 |
| `npm run verify:live -- career`                             | Real resume extraction, job search, ranking and account isolation                                      |
| `npm run verify:live -- platform`                           | Follow-ups, feedback, sentiment, analytics, roles, suspension and audit                                |
| `npm run verify:live -- resilience`                         | Provider outages, rate limits and concurrent users. Gemini is simulated, apart from one embedding call |
| `npx tsx scripts/evaluate-retrieval.ts`                     | Retrieval quality on labelled questions                                                                |
| `psql -X -v ON_ERROR_STOP=1 -f tests/foundation-rls.sql`    | Row-level security. Rolls back its own records                                                         |

The live checks refuse to run unless `SUPABASE_URL` is local. They use the configured Gemini, Qdrant and MCP services and delete the accounts they create. Leave a minute between parts on the Gemini free tier.

## Documentation

[Architecture](docs/ARCHITECTURE.md), [API contracts](docs/CONTRACTS.md), [specification compliance](docs/COMPLIANCE.md), [deployment, rollback and troubleshooting](docs/DEPLOYMENT.md), [demo walkthrough](docs/DEMO.md), [decisions](docs/DECISIONS.md), [known issues](docs/ISSUES.md), [tasks](docs/TASKS.md), [handoff](docs/HANDOFF.md).
