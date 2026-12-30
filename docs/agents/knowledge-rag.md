# Worker Checkpoint

Worker: Knowledge RAG and conversation intelligence
Branch: feat/knowledge-rag
Worktree: .worktrees/knowledge-rag
Last updated: 2026-12-30
Current task: RAG-101
Current status: REVIEW

## Completed work

- Implemented conversation listing, creation, message history, owner-scoped context, and authenticated turn persistence.
- Added conversation routing and orchestration contracts with an optional adapter. Stage 1 returns only stored user messages.
- Added the approved atomic turn migration and HTTP/REST fixture coverage.

## Current implementation

Awaiting lead integration. The router exports `createConversationRouter(env)` and expects authenticated actor details at `res.locals.actor`.

## Technical decisions

- Reads use caller-scoped Supabase credentials and explicit owner filters. Privileged append writes use an invoker RPC restricted to the service role, checking and locking the active owner and conversation before writing.
- The prompt context retains the most recent 12 messages within a 16,000-character text budget including any existing summary. Historical citations are excluded from prompt context.
- Stage 1 stores the user's message without an assistant reply. Requests with job IDs are rejected until an orchestration adapter can authorize job context.

## Verification

- `npm test -- tests/knowledge-conversations.test.ts`: 3 passed, covering the HTTP contract, inaccessible resources, and query scoping and budgeting.
- `npm run typecheck` and `npm run lint`: passed.
- `npm run format:check -- --end-of-line auto`: passed with Git's Windows checkout line endings.
- Applied both migrations to an isolated PostgreSQL 18.6 instance with Supabase schema fixtures. SQL assertions passed for service-role-only execution, scoped writes, suspended owners, updated timestamps, and rollback on invalid assistant data.

## Git state

Foundation 0906ebd. Worker branch commit records this implementation and checkpoint.

## Blockers

Managed Supabase and integrated full authentication smoke tests remain for the lead.

## Dependencies

The lead mounts the router with authentication and applies the dedicated migration.

## Remaining tasks

RAG-101 integration acceptance, then RAG-201 when assigned.

## Exact continuation instructions

Review apps/api/src/modules/conversations and the 20261230000200 migration. Mount the router under /api/conversations with the agreed authentication middleware. Apply both migrations to the target test database and verify a signed-in user can create a conversation, post a message and reload it, while a second user receives 404.

## Warnings

Validate selected job IDs against the authenticated user's conversation before using job context. Use a Stage 2 grounded answer adapter and keep private message bodies and credentials out of logs.
