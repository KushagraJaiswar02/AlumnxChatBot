# Worker Checkpoint

Worker: Career intelligence
Branch: feat/career-intelligence
Worktree: .worktrees/career-intelligence
Last updated: 2026-12-30
Current task: CAR-101
Current status: REVIEW

## Completed work

- Added PDF, DOC, and DOCX upload validation using the same size and MIME limits as private storage. Declared MIME may be absent or generic if the extension and signature agree.
- Added a parser interface that verifies structure and observes resource limits, plus a structured extraction boundary that validates generated fields using the shared resume schema.
- Defined normalized job candidate and ranking interfaces from the shared job and preferences contracts.
- Limited MCP discovery to the two sanctioned search descriptors. Added runtime request validation based on descriptors verified by the lead, with no search invocation in this stage.

## Technical decisions

Initial signature matching selects the parser and rejects clear mismatches. The actual parser must independently validate document structure. MCP tool discovery is paginated and uses bounded waits, denies redirects, and reports sanitized errors. Ranking inputs are internal normalized fields rather than assumptions about the provider response.

## Verification

`npm test` passed all 11 tests, including 8 career tests using synthetic input and stubbed discovery. `npm run typecheck`, `npm run lint`, and `git diff --check` passed. The lead verified tool descriptors using read-only discovery. This branch did not call the live endpoint or run real document extraction.

## Git state

Foundation is `0906ebd`. CAR-101 changes are on the worker branch, pending lead review and integration.

## Dependencies

CAR-101 depends on FND-004. CAR-201 depends on this foundation and authorized service configuration. The live descriptors declared optional numeric `topN` with default 10. Keyword search requires `keyword` and resume search requires `resumeText`. No output schema was provided.

## Remaining tasks

CAR-201 implements processors, private storage and upload handling, explicit search, provider result normalization, ranking, and conversation context. Capture the response shape using an authorized search before wiring normalization. Keep personal contact details out of outbound search inputs.

## Warnings

Test only synthetic or authorized resumes and keep resume contents and credentials out of logs. Use only the sanctioned read-only search operations.
