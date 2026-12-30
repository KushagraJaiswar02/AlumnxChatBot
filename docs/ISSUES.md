# Issues

## ISS-001

**Status** PARTIALLY RESOLVED

The user confirmed the Participant Guide is authoritative for official requirements and authorized Phase 0 immediately using the finalized stack and approved design. The six diagrams and implementation specification are archived in the repository. The named `Alumnx-System-Architecture-v1.md` has not been located. Reconcile it with the existing design when it becomes available.

## ISS-002

**Status** OPEN FOR HOSTED DEPLOYMENT

Local Supabase is healthy. Both migrations are applied and live local signup, password login, conversation persistence, role checks, and suspension passed. The configured hosted Supabase Auth endpoint was reachable, and the application schema endpoint returned 404. Apply migrations to the authorized hosted target as part of deployment.

## ISS-003

**Status** OPEN FOR STAGE 2 WORKFLOWS

The ignored environment file is configured. Gemini generation and embedding model metadata, Qdrant connectivity, and both authorized MCP search descriptors were verified. The configured Qdrant knowledge collection did not exist at the time of the connectivity check. Real ingestion, grounded answers, resume processing, and job search are Stage 2 acceptance checks.
