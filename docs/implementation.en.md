[Home](../README.md) | [日本語](implementation.ja.md) | [Architecture](architecture.en.md)

# Build plan and submission checklist

Owner and final decision: moruku. Design: Dotchy. Implementation: Kurotchi. Milestones, article and video: Fuwatch. This is a handoff plan, not an assignment broadcast or deployment.

## Progress (2026-12-11)

- **A01 done** — Amplify skill v3 evidence, locked dependencies, and the local screen. Type check and build pass.
- **A02 done** — Versioned import schema, synthetic task/quota/status fixtures, duplicate/stale/invalid import handling, attention ordering, freshness rules, and a separately tested normalized import boundary with per-source URL allowlists. All 48 A02-related tests pass.
- **A03 done** — Mobile home, three priority cards, attention queue, agent/status/read filters, detail screens, and demo-local read/reset interactions. Measured the home, all three lists, and all three detail screens at 360 px with no horizontal overflow; checked keyboard activation and accessible labels. All 82 A01–A03 tests pass (72 Vitest, 10 Node.js built-in tests).
- **A04 local build done** — `npm run build` rebuilds `dist/` from the bilingual static preview. All three sources are disconnected, so there are no counts, balances, status updates or alerts. The regression tests build without A03 inputs and check artifact contents, public-directory and environment isolation, and stale-output cleanup. A03 remains local-only under `npm run dev:demo`. Publication is pending separate approval. Only free Firebase Hosting Spark is in scope. No deployment, public URL, Blaze upgrade, Cloud Logging integration or CloudWatch Logs charges.
- The original Amplify preflight stopped before creation because it could not rule out separately billed CloudWatch Logs at first publication. A05 remains unstarted pending A04 verification and separate approval.

| ID | Depends on | Deliverable | Done when |
| --- | --- | --- | --- |
| A01 | — | Confirm event-designated Amplify workflow, install Amplify skill through AWS Agent Toolkit, scaffold with locked dependencies. | Redacted evidence records version, date, and a real use case; local build and typecheck pass. |
| A02 | A01 | Shared schema, three fixture sources, deterministic alert tests. | Tests cover unknown/zero values, exactly 20%, stale input, duplicate revisions, and invalid schema. |
| A03 | A02 | Mobile home + filters, detail, demo read/unread and reset. | At 360 px no horizontal overflow; keyboard and screen-reader labels; three priority cards open; a reset reproduces the scenario. |
| A04 | A03 | Build and verify the isolated static `dist/` locally. Before any publication, check the free quotas and original-work rule and obtain release approval. Serve only `dist/` on Spark. | Local build and artifact checks pass. For an approved release, also verify signed-out access and reload, no private or fixture data, owner config, secrets, private hostnames or API calls in requests or artifacts, and previous-build recovery. |
| B01 | A02 | Optional owner app with dedicated Cognito group and Gen 2 Data; narrow mutations only. | Owner succeeds; anonymous and non-owner reads/writes fail; same tests on production-style build. No guest/API-key fallback. |
| B02 | B01 | Optional manual import preview, active snapshot and read marks; freshness UI. | Identical import is a no-op; outdated/malformed/oversized inputs do not erase the good snapshot; two concurrent writes cannot silently overwrite. |
| C01 | A04 + event eligibility | Assemble submission: code/README, link, skill proof, video and article. | Owner can review a complete release checklist; public access and application claims match observed results. |

## Calendar and demonstration

- December: static demo design freeze (Amplify deployment on hold). Early January: complete A01–A04 first; keep B01–B02 off the submission critical path.
- January 10 JST: aim for a submission-ready draft. Official deadline is January 15, 2027 23:59 PST (January 16 16:59 JST); verify before submission. [Event page](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
- Demo story: open the public screen on a phone and show how each source is labeled when disconnected. Do not stage review requests, quota warnings or unread messages. Measure elapsed time; don't claim improvements before timing both workflows. Video target 2:30; article at least 500 words, covering the problem, aha moment, practical tip, lessons, next change and actual costs.

## Release gate

- [ ] The event requires an app built on the AWS Amplify free tier and deployed on Amplify. A Firebase-only release cannot meet that requirement, so submission is on hold under this plan.
- [ ] Judge URL works without sign-in from a clean session and will remain available through judging.
- [ ] Check official rules for repository access and public/original work. Owner approves any change to GitHub visibility; audit the entire history or publish a clean reviewed copy instead.
- [ ] One category: #workplace-efficiency. Capture video under three minutes, final article, real billing check, and owner approval before submission.
