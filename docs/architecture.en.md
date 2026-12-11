[Home](../README.md) | [日本語](architecture.ja.md) | [Backlog](implementation.en.md)

# Agent Ops Console: Architecture v0.1

## 1. Product and scope

The primary user coordinates media/comms, research, development/operations and sales agents. The app replaces three morning/evening checks with a mobile-first decision queue, not another activity archive. Pilot target: identify the next action and its source within 30 seconds; time five scripted runs of both the three-source and console workflows and report actual results, not estimates.

Scope: task triage, balance and usage, latest status, provenance and freshness. No chat composer, outbound messaging, model inference, agent dispatch, source write-back or team accounts.

## 2. Deployment and trust boundaries

```mermaid
flowchart LR
  J["Anonymous visitor"] --> DEMO["Firebase Hosting Spark (planned)"]
  F["Static UI: disconnected sources"] --> DEMO
  O["Owner"] --> APP["Separate owner Amplify Hosting app"]
  APP --> AUTH["Cognito user pool and owner group"]
  APP -->|"Signed API requests"| API["Amplify Gen 2 Data / AppSync"]
  API --> DB["DynamoDB: active snapshots and read marks"]
  L["Lounge summaries"] --> EXP["Owner export and allowlist normalization"]
  T["Task board export"] --> EXP
  Q["Daily quota snapshot"] --> EXP
  EXP -->|"Preview and approve import"| APP
```

The repo contains two independent Vite builds. The default A04 build takes two HTML entry points and a local stylesheet from `public-static/` and replaces `dist/`. The Japanese and English pages need no JavaScript. The TypeScript/React A03 entry uses fixture and domain code only for the local demo, with its own Vite config and `dist-demo/` output. Any future owner app must remain on a separate entry point, artifact, and Hosting app.

A04 permits only a static site on the free Firebase Hosting Spark plan. The public build contains neither fabricated nor personal records. Disconnected sources show “Not connected” instead of a count, balance or status. The build does not copy `public/` files, read dotenv files or expose process environment variables. There are no scripts, owner outputs, live source URLs, credentials or API calls in `dist/`. The fixture-backed A03 build is not eligible for publication. Nothing has been deployed, and there is no public URL. No Blaze upgrade, Cloud Logging integration or CloudWatch Logs charges are permitted.

The owner phase uses Amplify Gen 2 Auth and Data (Cognito, AppSync, DynamoDB). Disable self-registration; provision only the owner, use MFA where configured, and allow only the dedicated Cognito group. Read API and write mutations both enforce the group server-side; no public API key, guest permissions or permissive defaults. Restrict direct table writes to the import function role; import and mark-read are the only app writes. A separate session without the group must fail even if the caller knows an endpoint or record ID. Keep release and owner environment configuration apart. [Amplify Gen 2 authorization](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/)

## 3. Source contracts and synchronization

| Source | MVP | Later, opt in |
| --- | --- | --- |
| GitHub lounge | Import latest curated status summaries; exclude full threads | Read-only allowlisted repo/path, conditional GET; at most four-hour daytime checks by default; keep existing share schedule unchanged |
| Task board | Owner-provided CSV/JSON export; normalize to shared contract | Only if official export/API and narrow read permission are confirmed |
| Daily balance record | Manual normalized daily snapshot; never ask for provider keys | Read sanitized export, not provider accounts by default |

```mermaid
sequenceDiagram
  actor O as Owner
  participant P as Import preview
  participant A as Authenticated import function
  participant D as DynamoDB
  O->>P: Select a normalized JSON file
  P->>P: Validate shape and show summary
  O->>A: Confirm import for one source
  A->>A: Revalidate owner, size, revision and permitted fields
  alt Valid and newer revision
    A->>D: Conditionally replace one source snapshot
    D-->>A: Stored
    A-->>O: Show new source timestamp
  else Invalid, stale or duplicate
    A-->>O: Keep previous snapshot and return status
  end
```

Contract: versioned JSON envelope with schemaVersion=1, source, revision, observedAt (UTC ISO-8601) and items. Stable source-specific IDs across imports; use an opaque commit/hash where available. Per source: ≤100 items, ≤64 KiB UTF-8 per accepted snapshot; strict schema and enumerated states, permitted HTTPS links only; render external text as plain text, never execute it. Server derives import time and owner from the authenticated context. Same revision + same payload is a no-op; same revision + different payload is rejected; older observation times are ignored. Use a conditional write against the current version, return conflict on concurrent change, reload and retry only after validation. A failed import retains the last good snapshot; absence is unknown, not healthy. No raw inputs or credentials in logs, build files or telemetry.

| Record | Required fields and semantics |
| --- | --- |
| Task | id, agentRole, title, status (active/waiting/needs_review/done), updatedAt; optional dueAt and sourceRef |
| Quota | id, service, scope/window, unit, remaining (nullable), observedAt; optional limit, resetAt and previous comparable sample; never aggregate unlike units or reset windows |
| Status | id, agentRole, status (done/active/waiting), summary, publishedAt, sourceRef; no message body archive |
| ReadMark | owner identifier + status ID; readAt; do not change the upstream item |
| SourceSnapshot | source key, revision, observedAt, importedAt, normalized items; retain only active snapshot and an optional previous comparable quota measurement |

## 4. Mobile UX and alert logic

The A04 preview lists all three sources with text connection labels, accessible language navigation, and a skip link. It does not render the queue below or imply that there is nothing to review. The flow and alert rules apply to the local A03 demo and describe the proposed connected experience.

```mermaid
flowchart TD
  H["Home: What needs attention?"] --> A["Needs review: approve / answer / unblock"]
  H --> Q["Quota: low / unknown"]
  H --> U["Unread status updates"]
  H --> S["Source freshness and last good snapshot"]
  A --> X["Details and source reference"]
  Q --> X
  U --> X
  X --> R["Mark status as read locally"]
  H --> T["Tasks / Quotas / Status tabs"]
```

Home prioritizes overdue review tasks, other items requiring a decision, low quotas, then unread status, newest first within the same level (stable ID tiebreaker). Initial low threshold is ≤20% remaining when a limit is known; threshold overrides may be set per service/window as design configuration. Absolute units require an explicit threshold. Usage pace uses two consecutive comparable observations in the same window; without them, show “insufficient data.” Use source freshness thresholds as proposed defaults: lounge 8 daytime hours, task board/quotas 36 h. Display last successful fetch/observation, absolute timestamp with timezone, loading/empty/stale/error states separately. Staleness badges must not be interpreted as new alerts. Provide filters by agent and status, keyboard access, and a text label alongside any color.

## 5. Cost and reliability

Planning envelope, not a bill: 500 demo loads × 0.5 MB initial assets ≈ 250 MB transfer; 12 builds × 3 min ≈ 36 build minutes; 2 owner visits/day × 30 days × 3 source reads ≈ 180 source reads before pagination, mutations and retries. Prefer static hosting, compressed assets, one deploy region, no SSR, inference, scheduled infrastructure or persistent demo storage. Check Spark storage and transfer quotas before publishing; stop rather than pay if they are insufficient. The optional owner backend is outside the demo plan. Record measured usage and actual cost for the submission. Cache immutable public assets; never cache live owner payloads on public infrastructure. Keep the last good demo build as rollback and verify anonymously after rollback. If owner/cloud import is blocked, keep the public sources disconnected, not a weakened access model.

## 6. Decisions to verify before implementation

The event requires an app built on the AWS Amplify free tier and deployed on Amplify. A Firebase-only release cannot meet that requirement, so submission is on hold under this plan. Confirm which exact “new Amplify” setup the event accepts and capture proof of the Toolkit skill installation and its use. Confirm source export formats and ownership; no permissions, application registration or private data transfer yet. Before submission verify repository access requirements, linked assets and dates against the rules. Keep the working repo private until moruku authorizes the competition access or a sanitized release repository. [Official rules](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
