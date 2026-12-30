# Project Handoff

## Project objective

An Alumnx AI Labs web chat that answers from the official knowledge base, matches resumes to portal jobs, and reports usage, feedback and sentiment.

## Architecture and technology stack

See [architecture](ARCHITECTURE.md) and [contracts](CONTRACTS.md). The stack is unchanged from the approved list.

## Overall implementation status

Phase 0 and Stages 1 to 5 passed. Stage 6 deployment remains and needs approval. See [progress](PROGRESS.md) and [compliance](COMPLIANCE.md).

## Completed requirements

Knowledge ingestion and grounded answers, resumes and job matching, job-specific chat, usage tracking, feedback, sentiment, analytics, staff and administrator tools, and password setup for invited staff.

## Incomplete requirements

Hosted migration, deployment, hosted email checks and the demo video. See [issues](ISSUES.md).

## Worker status

Stage 2 and 3 frontend work was done by one worker agent. The lead did the rest. No worker is active. The checkpoints in `agents/` describe Stage 1 and are superseded by this file.

## Repository status

- `feat/knowledge-rag-stage2` is merged into `main`. Nothing has been pushed.
- The three uncommitted files that were on `main` are kept in the branch `backup/main-uncommitted-2026-12-30` and in a stash tagged `main-uncommitted-before-stage2-merge`. The merged versions replace them.
- The other `-stage2` worktrees hold uncommitted partial work that is already included.
- `docs/architecture-approval/` is deliberately uncommitted. It holds the architecture submission and internal notes.

## Verification status

See [progress](PROGRESS.md).

## Important decisions

See [decisions](DECISIONS.md).

## Environment requirements

Names are in `.env.example`. `GEMINI_PRICING_JSON` is new and must be copied into the existing `.env`, or costs stay unknown.

## Outstanding issues

See [issues](ISSUES.md).

## Immediate continuation plan

1. Get approval, then follow the [deployment checklist](DEPLOYMENT.md#checklist).
2. Verify hosted sign-up, invitation and password reset emails.
3. Run the [demo walkthrough](DEMO.md) on the deployed app and record the video.
