# Task registry

Product tasks are provisional and traceable to the [Participant Guide](https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit). Expand them and confirm ownership against the master specification during Phase 0. For Stage 2 onward, the prior stage gate is an implicit dependency. A commit is recorded only when one exists.

| ID | Phase | Task | Owner | Dependencies | Expected output | Acceptance and verification | Status | Commit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FND-001 | 0 | Establish project state | Lead | None | Engineering rules, state docs, four checkpoints | Confirm every required path and checkpoint section exists | COMPLETED | — |
| FND-005 | 0 | Integrate the scaffold into AlumnxChatBot | Lead | FND-001 | Project-state documents, README, and environment-file ignore rules in the user-created repository | Verify the documentation tree is tracked, environment files are ignored, and the scaffold commit is on `main` | COMPLETED | Scaffold commit (Git history) |
| FND-002 | 0 | Locate and reconcile source materials | Lead | FND-005 | Approved source manifest and stack confirmation | Read approved documents and diagrams, confirm stack, and compare requirements with the repository baseline | BLOCKED | — |
| FND-003 | 0 | Baseline contracts and implementation tasks | Lead | FND-002 | Approved interfaces, file ownership, and task acceptance criteria | Trace all mandatory requirements to tasks and reconcile shared interfaces with repository | PENDING | — |
| FND-004 | 0 | Verify and commit the foundation | Lead | FND-003 | Verified baseline commit | Run approved setup and checks, review diff, confirm commit and working tree | PENDING | — |
| PLT-101 | 1 | Build authentication and persistence foundation | Platform and analytics | FND-004 | Approved authentication and conversation storage | Verify access boundaries and reopen a conversation across sessions | PENDING | — |
| UX-101 | 1 | Build chat and conversation history | Frontend | FND-004, PLT-101 | Chat UI and history navigation | Send a message and reopen history through the normal UI | PENDING | — |
| RAG-201 | 2 | Ingest knowledge and answer with context | Knowledge RAG | UX-101 | Grounded answers and usage records | Verify supported, unsupported, and follow-up questions, then reconcile query and conversation usage | PENDING | — |
| CAR-201 | 2 | Parse resumes and match jobs | Career intelligence | UX-101 | Resume analysis and linked recommendations | Analyze PDF and Word fixtures and verify authorized MCP results and links | PENDING | — |
| UX-201 | 2 | Connect career workflow to chat | Frontend | CAR-201 | Upload and recommendation interface | Upload both formats from chat and open returned job links | PENDING | — |
| PLT-301 | 3 | Build feedback, sentiment, and analytics | Platform and analytics | RAG-201, UX-201 | Dashboard and feedback pipeline | Check categories, source labels, feedback and sentiment distributions, conversation details, and usage totals | PENDING | — |
| INT-401 | 4 | Verify integrated user journeys | Lead | PLT-301 | End-to-end verification record | Exercise the mandatory flows, including real authorized service calls | PENDING | — |
| REV-501 | 5 | Review and optimize the integrated app | Lead | INT-401 | Reviewed release candidate | Resolve verified findings and rerun affected regressions and production build | PENDING | — |
| REL-601 | 6 | Prepare submission deliverables | Lead | REV-501 | Deployed URL, repository with setup instructions, and 2–3 minute video | Smoke-test deployed flows and access, verify setup instructions and video duration | PENDING | — |
