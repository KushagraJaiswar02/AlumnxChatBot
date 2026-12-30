# Project Handoff

## Project objective

An Alumnx AI Labs web chat that answers from the official knowledge base, matches resumes to portal jobs, and reports usage, feedback and sentiment.

## Architecture and technology stack

See [architecture](ARCHITECTURE.md) and [contracts](CONTRACTS.md). The stack is unchanged from the approved list.

## Overall implementation status

Phase 0 and Stages 1 to 4 passed. Stage 5 review and Stage 6 deployment remain. See [progress](PROGRESS.md) for evidence and measurements.

## Completed requirements

Knowledge ingestion and grounded answers, resumes and job matching, job-specific chat, usage tracking, feedback, sentiment, analytics, staff and administrator tools, and password setup for invited staff.

## Incomplete requirements

Hosted migration, deployment, email link checks and the final demo. See [issues](ISSUES.md).

## Worker status

Stage 2 and 3 frontend work was done by one worker agent. The lead did the rest. No worker is active. The checkpoints in `agents/` describe Stage 1 and are superseded by this file.

## Repository status

- Integration branch: `feat/knowledge-rag-stage2` in `.worktrees/knowledge-rag-stage2`. It fast-forwards from `main` at `eef0d49` and has not been merged or pushed.
- `main` still has uncommitted changes to the conversation repository and router and an untracked `20261230000400_turn_usage.sql`. Corrected versions are on the integration branch. The original migration cannot be applied because its grant names a function signature that does not exist. Discard those three changes before merging.
- The other `-stage2` worktrees hold uncommitted partial work that is already included. They can be removed after the merge.

## Verification status

See [progress](PROGRESS.md).

## Important decisions

See [decisions](DECISIONS.md).

## Environment requirements

Names are in `.env.example`. `GEMINI_PRICING_JSON` is new and must be copied into the existing `.env`, or costs stay unknown.

## Outstanding issues

See [issues](ISSUES.md).

## Immediate continuation plan

1. Merge the integration branch into `main`.
2. Get approval, then apply the migrations to the hosted Supabase project and follow [deployment](DEPLOYMENT.md).
3. Verify hosted sign-up, invitation and password reset emails.
4. Run the [demo walkthrough](DEMO.md) on the deployed app.
