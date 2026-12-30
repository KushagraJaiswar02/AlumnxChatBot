# Contracts

The confirmed behaviors below come from the [Participant Guide](https://docs.google.com/document/d/1A3hEAn0YzPu7wB-AS7Zqxe4izVH5P_uM_ogwtZ5ykTE/edit). Interface shapes, endpoint names, database schema, events, and service boundaries are pending the approved sources and repository inspection.

| Area | Confirmed behavior | Verification |
| --- | --- | --- |
| Chat and memory | Preserve history and context across sessions. Ground answers in the Alumnx knowledge base and acknowledge missing information. | Reopen a saved conversation, ask a follow-up, and exercise an unanswered question. |
| Resume and jobs | Accept PDF and Word resumes in chat. Identify skills, experience, and qualifications. Search Alumnx Jobs via MCP and display portal-provided links. | Exercise both formats with safe fixtures, then verify links against actual authorized search results. |
| Feedback and sentiment | Support Happy, Neutral, and Not happy feedback. Infer sentiment from context when feedback is absent. Identify the source in analytics. | Exercise explicit feedback and absent-feedback cases. |
| Usage and analytics | Track input/output tokens, stage usage, and estimated costs where applicable. Show query and conversation totals, question categories, feedback, and sentiment. | Reconcile dashboard totals with recorded usage and check the displayed source labels. |

The lead records the approved API, storage, access control, error, and integration contracts before workers implement dependent tasks.
