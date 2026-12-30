# AlumnxChatBot

An Alumnx AI Labs web assistant for knowledge chat, resume-based job recommendations, and conversation analytics.

## Phase 0 development

Use Node.js 24 and npm. Install dependencies with:

```sh
npm ci
```

Run the API and web app in separate terminals:

```sh
npm run dev:api
npm run dev:web
```

The default API liveness endpoint is `http://127.0.0.1:3001/api/health`. The web app uses Vite's local API proxy. The Phase 0 shell and liveness endpoint run without service credentials.

Copy `.env.example` to `.env` for feature development. Use browser-safe credentials only in variables prefixed `VITE_`. Set the server-only Supabase, Gemini, Qdrant, and Alumnx MCP values for their respective feature tests. Apply the checked-in migration to a disposable Supabase database before testing authentication or persistence.

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

Run `psql -X -v ON_ERROR_STOP=1 -f tests/foundation-rls.sql` against the migrated test database while connected as its migration administrator. The check creates synthetic records inside a transaction and rolls it back.

See the [handoff](docs/HANDOFF.md), [architecture](docs/ARCHITECTURE.md), and [task registry](docs/TASKS.md).
