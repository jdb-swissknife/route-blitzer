# S39 Erica knowledge capture boundary

Status: implemented locally; transfer and MindVault receiver disabled by default.

Route Blitzer is the source of truth for the original recording, source media, immutable raw transcript, source timestamps, and field coaching output. A knowledge capture is a separate record with either a standalone recording or a reference to existing Route Blitzer audio. Existing media is never duplicated into a second media row.

Lifecycle:

`recorded -> transcribing -> transcribed -> drafting -> draft_ready -> in_review -> approved/rejected/superseded`

Failure states preserve the source: `transcription_error`, `analysis_error`, and `transfer_failed`. Important transitions are written to `knowledge_capture_events`. Transfer attempts use `knowledge_transfer_outbox` and are queued/idempotent rather than performed in the browser request.

Erica Speko policy is intentionally separate from rep coaching:

- STT: `model=auto`, `X-Speko-Objective: balanced`, `X-Speko-Language: en-US`, `X-Speko-Max-Price: 0.008`;
- analysis: `openai:gpt-5-mini`;
- route headers are captured case-insensitively when present;
- the existing rep path retains its current model/prompt contract.

Privacy screening is assistance only. Raw transcript, sanitized excerpt, edited draft, and approved document are separate fields. Customer conversation requires consent and review; company policy, customer observation, and unknown sources cannot bypass human review. A draft cannot become approved without a reviewed sanitized source and a valid confidence value.

The Phase 1 envelope is defined in `s39-knowledge-transfer-contract.json`. It contains hashes, server-owned source references, sanitized text, and structured draft metadata only; no raw audio or raw transcript. The separate `field_sales.knowledge:submit` configuration is disabled unless the owner supplies an isolated receiver endpoint, matching server-side workspace/team mapping, and a secret outside source control. The existing S32 read-only connector was not widened.

MindVault receiver activation remains an owner-coordinated prerequisite. Until it is implemented and verified against the contract, Route Blitzer will only create a local durable outbox record and will never claim that MindVault received the submission.
