# Architecture

## Source status

| Source | Status |
| --- | --- |
| Master implementation specification | Awaiting source |
| Approved architecture document and diagrams | Awaiting source |
| Finalized stack and versions | Awaiting source |
| Project repository and integration branch | AlumnxChatBot repository on `main`, tracking `origin/main` |
| Official contest scope | [Participant Guide](https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit) reviewed. It points to the WhatsApp community description for the problem statement. |
| Organization knowledge | [Alumnx Knowledge Base](https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/edit) access verified through connected Google Drive |

## Confirmed product boundaries

- A web chat with persistent conversation history and context, grounded answers from the official knowledge base, and an explicit response when the answer is unavailable.
- Resume uploads in PDF and Word format through chat. Use the Alumnx Jobs MCP search tools and present links returned by the portal.
- Collect response feedback and infer sentiment when feedback is absent. Keep human feedback and AI evaluations distinguishable in analytics.
- Track input and output tokens, stage usage, and estimated cost at query and conversation levels.

Record approved module boundaries, storage, deployment targets, models, stack versions, and diagram locations during Phase 0 after source intake.
