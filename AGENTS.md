# Alumnx AI engineering instructions

- Read the architecture, contracts, task registry, and latest handoff before editing. Reconcile them with the actual Git state.
- Follow the approved architecture, finalized stack, master specification, official problem statement, and diagrams. Record source versions and resolve conflicts before implementing affected tasks.
- The lead owns Phase 0, shared contracts, schema changes, integration, and stage gates. Start worker packages after Phase 0 is verified and committed. Use separate branches or worktrees and coordinate file ownership.
- Take the smallest ready task. Mark it IN_PROGRESS, implement it, run targeted tests and type checks where applicable, and record actual results. Workers mark verified work REVIEW. The lead checks integration and architecture before marking it COMPLETED and recording the commit.
- Investigate failures using the observed error. After three targeted corrections without a pass, record the failure and evidence, mark the task BLOCKED, and continue independent ready work.
- Checkpoint around major tasks, verification, integration, and session limits. Refresh the handoff before pausing. Record observed usage warnings only.
- Keep secrets, personal MCP URLs, and resume contents out of shared documentation, Git, and logs. Test resume flows with synthetic fixtures or the user's own resume. Use only read-only jobs search tools.
- Preserve functioning code and existing user changes. Use clear code and keep dependencies focused on approved requirements.
