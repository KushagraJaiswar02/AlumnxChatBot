# Issues

## ISS-001

**Status** PARTIALLY RESOLVED

The user confirmed the Participant Guide is authoritative for official requirements and authorized Phase 0 immediately using the finalized stack and approved design. The six diagrams and implementation specification are archived in the repository. The named `Alumnx-System-Architecture-v1.md` has not been located. Reconcile it with the existing design when it becomes available.

## ISS-002

**Status** OPEN

Docker Desktop's Linux engine was unavailable. The migration was validated in an isolated PostgreSQL 18.6 instance with minimal Supabase auth/storage schema fixtures. Verify managed Supabase Auth and Storage behavior against a configured Supabase environment before closing Stage 1 or marking the associated integrations verified.

## ISS-003

**Status** OPEN

No Alumnx integration credentials were available in the process environment. Authorized MCP tool input/output schemas, live search, Gemini output and embedding behavior, Qdrant retrieval, and managed Supabase require environment setup. Keep credential values out of shared state and the repository.
