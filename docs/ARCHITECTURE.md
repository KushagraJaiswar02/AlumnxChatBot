# Architecture

## Source status

| Source                              | Status                                                                                                                                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Master implementation specification | [Latest implementation specification](IMPLEMENTATION-SPEC.md) reviewed                                                                                                                                                                                          |
| Approved architecture document      | `Alumnx-System-Architecture-v1.md` has not been located                                                                                                                                                                                                         |
| Architecture flowcharts             | Six numbered diagrams found and reviewed. See the source files below.                                                                                                                                                                                           |
| Official problem statement          | The [Participant Guide](https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit) confirms the three mandatory scopes and points to the WhatsApp community description for the statement. The separate statement has not been read. |
| Organization knowledge              | [Alumnx AI Labs Overview](https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit) reviewed through connected Drive. Observed modification date 2026-12-28.                                                                        |
| Project repository                  | AlumnxChatBot on `main`, tracking `origin/main`                                                                                                                                                                                                                 |

## Finalized stack

- React, TypeScript, Vite, Tailwind CSS, shadcn/ui, and Recharts.
- Node.js, Express, and Zod in a modular TypeScript monolith.
- Supabase PostgreSQL, Supabase Auth, and private Supabase Storage.
- Qdrant for knowledge retrieval, Gemini Flash for generation and structured analysis, and Gemini Embedding API for embeddings.
- Official Alumnx Jobs MCP through its TypeScript SDK. Vitest for unit and integration tests and targeted end-to-end tests.

## Source flowcharts

1. [Complete system architecture](architecture/01-Alumnx-Complete-System-Architecture.png). The web app and protected portal share one Express API, a TypeScript orchestrator, PostgreSQL, and usage recording.
2. [Knowledge base ingestion](architecture/02-Alumnx-Knowledge-Base-Ingestion.png). Preserve headings and tables, embed section-aware chunks, validate the Qdrant index, and activate the verified document version.
3. [Grounded question answering](architecture/03-Alumnx-Knowledge-RAG-and-Memory.png). Use the current conversation for reference resolution, retrieve evidence, verify supported claims, and persist answers, citations, and usage.
4. [Resume analysis and job recommendations](architecture/04-Alumnx-Resume-and-Job-Recommendation.png). Validate and store the resume privately, then search on explicit request. Keep evidenced fit and optional preference reranking distinct.
5. [Analytics and feedback](architecture/05-Alumnx-Analytics-and-Feedback.png). Capture billable calls, intent, feedback, and sentiment. Serve permission-filtered aggregate and drill-down views.
6. [Authentication and authorization](architecture/06-Alumnx-Authentication-RBAC-and-Security.png). Verify Supabase identity and authoritative database roles, enforce account status and ownership, and use row-level policies and private storage.

The user confirmed the Participant Guide as authoritative for official requirements and authorized Phase 0 immediately. The source diagrams and master specification establish the available design baseline. Reconcile the named architecture Markdown when it becomes accessible.
