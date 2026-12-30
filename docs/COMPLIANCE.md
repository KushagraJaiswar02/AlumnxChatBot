# Specification compliance

Audited on 2026-12-30 against the Participant Guide, the six approved diagrams and the [implementation specification](IMPLEMENTATION-SPEC.md). `Alumnx-System-Architecture-v1.md` and the separate problem statement in the WhatsApp group description were not available, so they are not covered.

## Gaps found by the audit and fixed

The automated tests passed before these were found.

| Requirement                                                      | Gap                                                                                             | Now                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Guide, scope 1. Stage-wise usage at query and conversation level | The API had no stage data and the chat showed only a conversation total                         | Each answer and conversation expands to tokens and cost by stage                                 |
| Guide, scope 3. AI judges sentiment when feedback is absent      | The model ran only when the next message contained certain words                                | Every unrated answer that gets a follow-up is judged. Low confidence is stored as unknown        |
| Diagram 6. Users can remove attachments and account data         | No deletion existed                                                                             | Users delete conversations, resumes with their files, and their account                          |
| Diagram 6. Log refused requests                                  | Refusals were not recorded                                                                      | Suspended accounts and disallowed roles are audited                                              |
| Specification. Tune top-k and threshold by evaluation            | The 0.45 cutoff filtered nothing                                                                | `scripts/evaluate-retrieval.ts` measures labelled questions. Settings are now 6 passages and 0.6 |
| Specification. Clear error messages                              | An expired email link gave no message, and a Gemini outage was reported as an unreadable resume | Both explain the real problem                                                                    |

## Requirements

| Area                                                                       | Status | Evidence                                                             |
| -------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------- |
| Grounded answers, honest fallback, citations                               | Met    | `verify:live -- knowledge`                                           |
| Conversation context and history across sessions                           | Met    | `verify:live -- platform`, browser                                   |
| Token and cost tracking by query, conversation and stage                   | Met    | `verify:live -- platform`, browser                                   |
| PDF, DOCX and DOC resumes from the chat                                    | Met    | `verify:live -- career`, browser                                     |
| Real portal jobs with links, own ranking and explanations                  | Met    | `verify:live -- career`, browser                                     |
| Question types, sentiment, feedback, cost and conversation-level analytics | Met    | `verify:live -- platform`, browser                                   |
| Human feedback and AI sentiment shown separately                           | Met    | Browser                                                              |
| Roles, isolation, suspension and audit                                     | Met    | `verify:live -- platform`, `tests/foundation-rls.sql`                |
| Read-only jobs access                                                      | Met    | `post_job` cannot be called. Tool names are an allowlist in `mcp.ts` |
| Provider outages and concurrent use                                        | Met    | `verify:live -- resilience`                                          |

## Partial or different

| Item                                             | State                                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Deployed application URL                         | Not done. It is a mandatory deliverable and needs approval                                                        |
| End-to-end tests                                 | The live suites drive the real HTTP API and services. Browser journeys were checked by hand and are not automated |
| Sentiment for the last answer in a conversation  | Not inferred, because there is no later message to judge                                                          |
| Intent confidence in diagram 5                   | Not recorded. Routing uses fixed rules, which have no confidence value                                            |
| "Model and tool events" in diagram 5             | Model calls are recorded. Jobs MCP calls are not, because they have no token cost                                 |
| "Ask a focused clarifying question" in diagram 3 | The assistant states what it could not verify. It does not ask a question back                                    |
| Rolling conversation summary                     | Optional in the specification and not built. Context is the latest 12 messages                                    |
| Four parallel workers                            | One worker built the frontend and the lead did the rest                                                           |
