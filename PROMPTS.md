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

### Milestone 3 — 3-Signal AI Decision Engine, Fail-Closed Enforcer & HCS Audit Logging
- **Goal:**
  1. Add `src/ens/loader.ts` to read all ENSv2 order mandates, `UniversalResolver` bindings, and live `PermissionedResolver` roles directly from Sepolia (zero hardcoded orders).
  2. Add `src/venues/hedera/client.ts` & `src/venues/hedera/hcs.ts` to submit structured AI decision and lifecycle audit events to HCS topic `0.0.11742218` and fetch live audit messages from Hedera Mirror Node.
  3. Add `src/engine/signals.ts`, `src/engine/decide.ts`, `src/engine/enforce.ts`, and `src/engine/evaluate.ts` collecting 3 live signals (SaucerSwap V1 / Uniswap Trading API quote + Chainlink Sepolia / CoinGecko reference oracle + live Hedera / Permit2 allowance), invoking Gemini (`gemini-3.1-flash-lite`) with strict JSON schema validation, and enforcing deterministic fail-closed bounds before execution.
- **Evidence file:** `docs/milestone-3-evidence.json` (live HCS sequences #2 & #3 on topic `0.0.11742218`, plus deterministic fail-closed override proof against a simulated rogue `999999` amount).
- **Verification:** `npm run typecheck`, `npm run build`, `npx tsx scripts/test-milestone-3.ts`.

### Milestone 4 — Hedera SaucerSwap Execution + Native Allowance + Scheduled Tx + HCS
- **Goal:**
  1. Implement `src/venues/hedera/saucerswap.ts` with live Hedera Native HBAR Allowance (`AccountAllowanceApproveTransaction`, capped to ENSv2 `maxAmount`), HTS token association (`SAUCE 0.0.1183558`), SaucerSwap V1 (`0.0.19264`) `swapExactETHForTokens` execution with slippage bounds, and Hedera Scheduled Transactions (`ScheduleCreateTransaction` + `ScheduleSignTransaction`) for orders exceeding `humanApprovalThreshold`.
  2. Prove both autonomous allowance-pulled swap (`1 HBAR -> SAUCE`, tx `0.0.11742217@1796533964.197632797`) and human-approved scheduled swap (`6 HBAR > 5 HBAR` threshold, Schedule `0.0.11757117`, swap tx `0.0.11742217@1796534023.123535422`), updating `order-01.boundorder.eth` `status`/`txHash` and logging HCS sequences #4–#7 (`386.191071 SAUCE` verified on Mirror Node, remaining native allowance `9 HBAR`).
- **Evidence file:** `docs/milestone-4-evidence.json`.
- **Verification:** `npm run typecheck`, `npm run build`, `npx tsx scripts/test-milestone-4.ts`.

### Milestone 5 — Uniswap Sepolia Execution + Capped Permit2
- **Goal:**
  1. Implement `src/venues/uniswap/trade.ts` integrating the Uniswap Trading API (`/check_approval`, `/quote`, `/swap`) on Ethereum Sepolia (`11155111`) with **strictly capped WETH→Permit2 and Permit2→Universal Router allowances** matching the ENSv2 `maxAmount` (1-hour expiry, never unlimited `MAX_UINT256`), plus full zero-allowance revocation on order cancel.
  2. Execute a live `0.0005 WETH → 23.3757 USDC` Sepolia swap (`0x37b03eda...ef22d4`, routing `CLASSIC`), verifying post-swap `WETH→Permit2` allowance decreased from `0.002` to `0.0015 WETH`, updating `order-02.boundorder.eth` `status`/`txHash`, and logging HCS sequence #8.
- **Evidence file:** `docs/milestone-5-evidence.json`.
- **Verification:** `npm run typecheck`, `npm run build`, `npx tsx scripts/test-milestone-5.ts`.

### Milestone 6 — Order-Centric UI, Isolated Cancel, `FEEDBACK.md` & Submission Docs
- **Goal:**
  1. Add `src/orders/lifecycle.ts` and 8 Next.js App Router API routes (`/api/orders`, `/mandate`, `/evaluate`, `/execute`, `/approve-schedule`, `/cancel`, `/reactivate`, `/prove-revert`) backed 100% by live Sepolia ENSv2 + Hedera Mirror Node + Uniswap Trading API state (no hardcoded orders, zero secrets in `NEXT_PUBLIC_*`).
  2. Build order-centric console (`src/components/BoundOrderConsole.tsx`, `src/app/page.tsx`) displaying both ENSv2 order cards, live role isolation matrix, inline Owner mandate editor, 3-signal AI evaluation + fail-closed checklist, bounded execution + Hedera Scheduled Tx approval banner, on-chain EAC revert proof button, isolated Cancel/Reactivate buttons, and live Hedera HCS audit feed.
  3. Finalize `FEEDBACK.md` (Uniswap Trading API + Permit2 DX feedback), `README.md` (verified explorer links, exact line pointers per track, AI attribution), and `SPEC.md`.
- **Verification:** `npm run typecheck`, `npm run build`, live HTTP smoke test against compiled production server (`GET /` HTTP 200, `GET /api/health` `allReady: true`, `GET /api/orders` returning live ENSv2 + 8 HCS messages + live balances).

### Milestone 7 — Crisp Light Editorial UI/UX Redesign & Vercel Hobby Timeout Protection
- **Goal:**
  1. Add `export const maxDuration = 60` across all 8 Next.js API routes (`src/app/api/orders/**`) so live Sepolia/Hedera confirmations do not hit Vercel Hobby's 10s default timeout.
  2. Replace the generic dark debug UI with a crisp light editorial fintech layout (`Plus Jakarta Sans` + `JetBrains Mono`, warm alabaster `#F7F6F2` canvas, 3-second plain-English hero + 3-step visual flow, dual live ENSv2 Order Passport switcher, focused single-order workspace separating `Market & Execution` from `Test Security Guardrails`, and human-readable Hedera HCS audit ledger).
- **Verification:** `npm run typecheck`, `npm run build`, live production HTTP check (`GET /` HTTP 200, `GET /api/orders` live ENSv2 + HCS).

### Milestone 8 — High-Craft Visual Upgrade (Fontshare + SVG Grain/Mesh + 3D Subname Vault Artifact)
- **Goal:**
  1. Replace default Google Fonts with commercial-free **Fontshare** editorial pairing (`Cabinet Grotesk` display + `Satoshi` sans + `JetBrains Mono`).
  2. Add `src/components/BoundOrderVisuals.tsx`: genuine SVG `feTurbulence` paper grain overlay + soft radial light washes + fading architectural grid (`fffuel.co`-inspired), bespoke custom SVG icons (zero emojis), and a 3D-perspective interactive **Subname Vault Artifact** displaying live ENSv2 parent→subname circuit status in the asymmetric hero.
  3. Refine workspace hierarchy with tactile ceramic card surfaces, animated spend-cap gauge bar, hairline Swiss tables, and micro-motion transitions.
- **Verification:** `npm run typecheck`, `npm run build`, live production HTTP smoke test (`GET /` HTTP 200, `GET /api/orders` `ok: true`).

### Milestone 9 — Brand Identity, Self-Hosted Fontshare & 3D Interactive Cryptographic Vault (`PASS_VISUAL`)
- **Goal:**
  1. Integrate BoundOrder brand assets (`public/brand/logo-mark.png`, `public/brand/logo-full.png`, `src/app/icon.png`, `src/app/apple-icon.png`) and self-host Fontshare fonts (`Switzer`, `Zodiak`, `Zodiak Italic` in `src/app/fonts/`) with zero external font network/cache errors.
  2. Add lazy-loaded Three.js PBR **3D Interactive Cryptographic Vault** (`src/components/BoundOrderVault3D.tsx`) showing `boundorder.eth` root authority, titanium 24-tick gimbal bounds, orbiting `order-01`/`order-02` crystals reactive to live ENSv2 authorization state, `Pulse Scan` & `Deflect Attack` shockwave controls, cursor spotlight panels, 3-signal laser scan animation, and `prefers-reduced-motion` support.
  3. Pass independent desktop (1440px) & mobile (390px) live browser visual audit (`PASS_VISUAL`, 0px horizontal overflow, 0 console/network errors).
- **Verification:** `npm run typecheck`, `npm run build`, live browser audit on desktop 1440px & mobile 390px.

### Milestone 10 — Final Minimalist Luxury UI/UX (Gallery Hero → Obsidian Sealed Vault, UI Freeze)
- **Goal:**
  1. Eliminate badge clutter and nested boxes in favor of a calm, gallery-grade minimalist architecture inspired by Laurel & Leetaudit: Bright Gallery Hero (`public/visuals/gallery-hero-bg.webp`) with monumental `Zodiak` display typography, two interactive 3D frosted-glass subname monoliths, and locally hosted protocol marks (`public/protocols/`: ENS, Hedera, SaucerSwap, Uniswap, Chainlink, Ethereum).
  2. Add scroll-illuminating product thesis reveal and smooth transition into the Deep Obsidian Sealed Vault (`#0A0D0F`, `public/visuals/vault-dark-bg.webp`) with hairline allowance bars, badge-free HCS audit ledger + payload viewer, floating glass bottom dock, and full `prefers-reduced-motion` support.
- **Verification:** `npm run typecheck`, `npm run build` (`/` 14.7 kB), desktop 1440px & mobile 390px local browser render checks (0 console errors, 0px overflow).
