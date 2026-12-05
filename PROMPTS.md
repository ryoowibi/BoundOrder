# BoundOrder — AI Collaboration & Prompt Log (`PROMPTS.md`)

In accordance with ETHGlobal Agentic Markets AI tooling guidelines, this file documents how AI tools were directed alongside human review, testnet execution, debugging, and final verification.

## Workflow & Human Involvement
- **Builder (Human):** Owns architecture decisions, wallet/faucet setup, GitHub repository publishing, code diff review, testnet execution approval, debugging, live deployment verification, and human-voiced demo recording.
- **AI Assistance:** Used for spec-driven scaffolding, typed contract/SDK adapters, and iterative verification under explicit milestone prompts below.

## Milestone Log

### Milestone 1 — Scaffold, Spec & Config Validation (`f3d8c17`)
- **Goal:** Initialize fresh Next.js App Router TypeScript project with strict Zod schemas for orders/decisions, server-side environment validation (no secrets in `NEXT_PUBLIC_*`), health route, and `.env.example`.
- **Verification:** `npm run typecheck`, `npm run build`, `npm run smoke:env`.

### Milestone 2 — Hedera Bootstrap + Isolated ENSv2 Order Identities & On-Chain Proofs
- **Goal:**
  1. Bootstrap Hedera Testnet Agent ECDSA account (`0.0.11742217`) and HCS audit topic (`0.0.11742218`) from the owner account (`0.0.11727964`).
  2. Implement `src/ens/` against verified Sepolia `ensdomains/contracts-v2@07e55a05` ABI (`PermissionedResolver.grantSetterRoles`, `revokeRoles`, `VerifiableFactory.deployProxy`, `UserRegistry.register`, `UniversalResolver.findResolver`).
  3. Register `boundorder.eth`, spawn `order-01.boundorder.eth` & `order-02.boundorder.eth` with **2 isolated `PermissionedResolver` proxies**, and execute 3 on-chain Sepolia proofs:
     - Positive agent `status` write + UniversalResolver match (`true`).
     - Negative self-escalation proof: agent writing `maxAmount` reverts on-chain (`EACUnauthorizedAccountRoles`, tx `0x9115d955...91e39`).
     - Per-order isolation proof: revoking `order-01` causes `order-01` agent write to revert (`0x42042435...b89e`) while `order-02` still succeeds (`0x7417a88f...841c`).
- **Evidence files:** `docs/hedera-bootstrap-evidence.json`, `docs/ens-milestone-2-evidence.json`.
- **Verification:** `npm run smoke:env` (`allReady: true`), `npm run typecheck`, `npm run build`.

### Milestone 3 — 3-Signal AI Decision Engine & Fail-Closed Enforcer *(Pending)*
### Milestone 4 — Hedera SaucerSwap Execution + Native Allowance + Scheduled Tx + HCS *(Pending)*
### Milestone 5 — Uniswap Sepolia Execution + Capped Permit2 *(Pending)*
### Milestone 6 — Order-Centric UI, Isolated Cancel, Live Deploy & Submission *(Pending)*
