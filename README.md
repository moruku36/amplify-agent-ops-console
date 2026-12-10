English | [日本語](README.ja.md)

# Agent Ops Console

Agent Ops Console is designed to help one operator decide what needs attention across four AI agents.

**The UI is still the local-only A01 Japanese React console.** The task board, daily balance log, and GitHub status lounge are all unconnected. The screen explains what cannot be determined and offers expandable guidance for checking each original source. A02 adds only a shared schema and pure decision rules, with no live or sample data. The app has no import flow, authentication, external connection, or cloud configuration.

## Run locally

Verified with Node.js 26.13.0 and npm 11.20.0. Direct dependencies use exact versions; the committed lockfile pins transitive dependencies.

```sh
npm ci --ignore-scripts
npm run dev
```

Open the local URL printed by Vite. Run `npm run typecheck` for a standalone type check or `npm run build` to type-check and write static files to `dist/`. Run `npm run preview` to inspect that build locally. Clean installation, type checking, and production build passed.

Run `npm test` for the A02 checks using Node's built-in TypeScript support. The three record fixtures are pending under the owner's exception. [A02 local verification (Japanese)](docs/implementation.ja.md#a02-のローカル検証)

## Amplify skill and hosting boundary

The AWS Agent Toolkit `aws-amplify` skill v3 was installed project-locally on 2026-12-10 from upstream commit `ed2bc69c8e50b6383723eda2d9195a983e1d32e3`. Its instructions informed the local build check and the future Gen 3 hosting boundary. A Vite static build uses `dist/` and needs no Amplify adapter. A01 does not configure or invoke Amplify. [Pinned skill reinstall steps](README.ja.md#aws-amplify-スキルの利用記録)

## Project documents

- [Architecture, data flow, UI and security](docs/architecture.en.md)
- [Implementation backlog and submission checklist](docs/implementation.en.md)
- [Official competition rules](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
