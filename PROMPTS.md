# BoundOrder — AI Collaboration & Prompt Log (`PROMPTS.md`)

In accordance with ETHGlobal Agentic Markets AI tooling guidelines, this file documents how AI tools were directed alongside human review, testnet execution, debugging, and final verification.

## Workflow & Human Involvement
- **Builder (Human):** Owns architecture decisions, wallet/faucet setup, testnet transactions, code diff review, debugging, live deployment verification, and human-voiced demo recording.
- **AI Assistance:** Used for spec-driven scaffolding, typed adapters, and iterative debugging under explicit milestone prompts below.

## Milestone Log

### Milestone 1 — Scaffold, Spec & Config Validation
- **Goal:** Initialize fresh Next.js App Router TypeScript project with strict Zod schemas for orders/decisions, server-side environment validation (no secrets leaked to `NEXT_PUBLIC_*`), health check route, and `.env.example`.
- **Files created:** `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `.gitignore`, `.env.example`, `SPEC.md`, `PROMPTS.md`, `README.md`, `src/config/env.ts`, `src/orders/schema.ts`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/api/health/route.ts`, `scripts/check-env.ts`.
- **Verification:** `npm run typecheck`, `npm run build`, and `npm run smoke:env`.

### Milestone 2 — ENSv2 Isolated Order Identities & EAC Proofs *(Pending)*
- **Planned:** Parent `.eth` resolution, 2 order subnames, 2 isolated `PermissionedResolver` proxies (`--salt`), `grantSetterRoles` (`status`, `txHash`), on-chain revert proof on `maxAmount`, and isolated revoke proof.

### Milestone 3 — 3-Signal AI Decision Engine & Fail-Closed Enforcer *(Pending)*
- **Planned:** Live DEX quote + Pyth Hermes + allowance snapshot, strict LLM JSON decision schema, deterministic fail-closed enforcement.

### Milestone 4 — Hedera SaucerSwap Execution + HCS Audit *(Pending)*
- **Planned:** `hedera-agent-kit` + `hak-saucerswap-plugin` swap, Native Allowance, Scheduled Transaction human approval, HCS audit log.

### Milestone 5 — Uniswap Sepolia Execution + Capped Permit2 *(Pending)*
- **Planned:** Uniswap Trading API (`/check_approval`, `/quote`, `/swap`) + capped Permit2 (or Universal Router Sepolia fallback via `viem`).

### Milestone 6 — Order-Centric UI, Isolated Cancel & Live Deploy *(Pending)*
- **Planned:** Interactive order cards, Evaluate Live Market panel, Scheduled Tx approval, isolated Cancel Order, live Vercel deployment.
