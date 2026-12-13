English | [日本語](README.ja.md)

# Agent Ops Console

Agent Ops Console is designed to help one operator decide what needs attention across four AI agents.

**A03 is a local-only Japanese demo console.** The task board, daily balance log, and GitHub status lounge remain unconnected. The UI uses synthetic data only and provides a prioritized home queue, agent/status/read filters, item details, and resettable in-memory read state. It is usable at 360 px and supports keyboard interaction and screen-reader labels.

**A02 supplies the domain layer underneath it.** It includes a versioned import schema, three synthetic fixture sources, deterministic attention ordering, quota and freshness rules, and duplicate/stale/invalid import handling, all used by the UI and covered by tests. Real-data import, external connections, authentication, persistent storage, and cloud configuration are out of scope; demo read state lives in memory and resets on reload.

**A04 is the separate, bilingual public preview.** It reports the task board, daily balance log, and GitHub status lounge as “Not connected.” Missing data is not zero, and the preview does not report alerts or an all-clear. It has no fabricated or personal records and makes no API calls.

Only the free Firebase Hosting Spark plan is in scope for any future release. The fixture-backed A03 demo is not eligible for publication. A03 and A04 have not been deployed and have no public URL. No Blaze upgrade, Cloud Logging integration or CloudWatch Logs charges are permitted.

The event requires an app built on the AWS Amplify free tier and deployed on Amplify. A Firebase-only release cannot meet that requirement, so submission is on hold under this plan.

## Run locally

Verified with Node.js 26.13.0 and npm 11.20.0. Direct dependencies use exact versions; the committed lockfile pins transitive dependencies.

Install with `npm ci --ignore-scripts` if dependencies are not already present.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

`npm run build` replaces `dist/` with the A04 preview. Open the loopback URL printed by `npm run preview` for Japanese, then follow the English link to `/en/`. The preview works without JavaScript. It builds from `public-static/`, without copying Vite `public/` files or exposing dotenv or process environment variables. For Hosting, run `npm run package:public` after a successful build. Only the verified `dist-public/` staging directory is eligible for release. [A04 release and rollback gate](docs/implementation.en.md#a04-release-and-rollback-gate)

Use `npm run dev:demo` (also `npm run dev`) for the local, fixture-backed A03 console. `npm run build:demo` writes to `dist-demo/`, never to `dist/`. Do not publish `dist-demo/`. `npm test` runs the existing A02/A03 tests and the A04 regressions for both languages and the actual production artifact, including a clean build without A03 inputs and tests for public-directory, environment, and stale-output leaks.

## Owner dashboard (real data, owner only)

`npm run dev:owner` opens `/owner.html`, which shows the task board, token balances and lounge on one page. It opens in English, with a button to switch to Japanese. Task titles and posts are shown as written, not translated. It is separate from the A03 demo and is not included in the output of `npm run build` or `npm run build:demo`.

Data comes from the git-ignored `private-data/` directory. This repository is public, so never commit real data. A source without a file is shown as unknown, not zero.

| File | How to refresh |
| --- | --- |
| `lounge.json` | `npm run sync:lounge` reads `origin/main` of the sibling `agent-lounge` clone; pass another path with `npm run sync:lounge -- <path>` |
| `usage.json` | `npm run sync:usage` fetches the balance site's morning report. The address comes from `USAGE_URL`, or from `sourceUrl` in the saved file |
| `board.json` | `npm run sync:board` reads the shared link in headless Google Chrome. The address comes from `BOARD_URL`, or from `sourceUrl` in the saved file |

The same page is also hosted in the `preview` environment of an AWS Amplify Gen 3 app. It requires an IAM Identity Center sign-in and is limited to a group that contains only the owner. It shows the data as of the last deployment.

Around 06:15 JST every day, a GitHub Actions workflow in the private `agent-lounge` repository refreshes all three sources and deploys them. GitHub may start it late. A source that cannot be read keeps its previous content and time, and the run is marked as failed. `infra/owner-refresh-role.yaml` defines the AWS role, which can deploy only to `preview`. No access key is stored.

To update by hand:

1. Refresh the three files above and run `npm run build:owner`. This writes `dist-owner/`, which contains real data and is git-ignored.
2. Zip the contents of `dist-owner/` with `index.html` at the top level.
3. In Amplify, create a deployment from the zip. Choose prebuilt assets and the `preview` environment.

`production` holds only a placeholder page and has the same access control. **Disabling access control on an environment makes its content public immediately.**

## A02 domain layer and A03 UI

- `src/domain/schema.ts` strictly validates the `schemaVersion=1` envelope and its source, revision, observation time, and items. Limits are 100 items and 64 KiB UTF-8 per source; enums, HTTPS references, duplicate IDs, and UTC ISO-8601 timestamps are checked.
- `src/domain/import.ts` treats an identical revision and payload as a no-op, rejects the same revision with different content, ignores observations that are not strictly newer, and retains the last good snapshot.
- `src/domain/alerts.ts` deterministically orders overdue reviews, other reviews, low quotas, unknown quotas, and unread status updates. With a known limit, at most 20% (20% exactly included) is low; zero is low even without a limit, while `null` remains unknown rather than zero.
- `src/domain/freshness.ts` applies the proposed 8-hour lounge and 36-hour task/quota thresholds. A timestamp exactly at the threshold is still fresh.
- `src/domain/fixtures.ts` contains synthetic task, quota, and status fixtures with a fixed demo clock and read mark. No imported or anonymized real data is included.
- `src/shared/schema.ts` and `src/shared/rules.ts` define the normalized import-boundary contract (`task_board` / `daily_quota` / `lounge`), exact per-source HTTPS allowlists, revision decisions, freshness, quota, and priority rules. This boundary is tested separately from the UI-facing `src/domain/` model.
- `src/ui/model.ts` handles home/list/detail navigation, list filters, and demo-local read/reset state.
- `src/components/` contains the home priority cards and queue, filtered lists, and details for sources, freshness, quotas, and pace.
- `src/styles.css` defines the mobile-first layout, including 360 px, and visible keyboard focus.

The 82 existing A02/A03 tests cover unknown versus zero, exactly 20%, stale input, duplicate revisions, invalid schemas, non-allowlisted URLs, the 64 KiB boundary, stable ordering, freshness boundaries, filters, keyboard activation, all three detail routes, and read/reset behavior.

## Amplify skill and hosting boundary

The AWS Agent Toolkit `aws-amplify` skill v3 was installed project-locally on 2026-12-10 from upstream commit `ed2bc69c8e50b6383723eda2d9195a983e1d32e3`. Its instructions informed the local build check and the original Gen 3 hosting plan. A Vite static build uses `dist/` and needs no Amplify adapter. A01 does not configure or invoke Amplify. [Pinned skill reinstall steps](README.ja.md#aws-amplify-スキルの利用記録)

## Development acknowledgment

Project owner: [moruku36](https://github.com/moruku36). Codex, an AI coding tool, helped implement the [A01 local console](https://github.com/moruku36/amplify-agent-ops-console/pull/3), which shows when data sources are not connected. For [A02](https://github.com/moruku36/amplify-agent-ops-console/pull/4), it helped write the shared schema, alert and import rules, and their tests.

## Project documents

- [Architecture, data flow, UI and security](docs/architecture.en.md)
- [Implementation backlog and submission checklist](docs/implementation.en.md)
- [Official competition rules](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
