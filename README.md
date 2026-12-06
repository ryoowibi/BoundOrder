# BoundOrder

**Every conditional DeFi swap order is an isolated ENSv2 subname.**

- **Live Demo:** [https://bound-order.vercel.app/](https://bound-order.vercel.app/) *(pre-funded Ethereum Sepolia & Hedera Testnet sandbox — judges can run live 3-signal AI evaluations, HCS logs, ENSv2 on-chain revert proofs, and bounded swaps in one click without hunting for testnet faucets)*

Built for **ETHGlobal Agentic Markets (Classic Track — Dec 4–7, 2026)** targeting:
- **Hedera — Smartest DeFi Agent ($7,000)**
- **ENS — Best Integration of AI Agents with ENSv2 ($5,000)**
- **Uniswap Foundation — Build with Uniswap ($3,000 Classic)**

---

## What BoundOrder Solves

Most "DeFi AI agents" share a single mutable config file and an unlimited token approval—if the model hallucinates or an order is cancelled, sibling orders or user funds are exposed.

**BoundOrder** turns each conditional swap order into its own **ENSv2 subname** backed by an **isolated `PermissionedResolver` proxy**:
- **Owner-locked mandate keys** (`pair`, `tokenIn`, `tokenOut`, `maxAmount`, `maxSlippageBps`, `humanApprovalThreshold`, `venue`, `strategyIntent`) can **never** be modified by the AI agent—attempts revert on-chain with `EACUnauthorizedAccountRoles`.
- **Agent-mutable keys** (`status`, `txHash`) are granted strictly per order. Cancelling `order-01.boundorder.eth` revokes the agent's role on `order-01`'s resolver and zeros its venue allowance **without touching `order-02.boundorder.eth`**.
- **3-Signal AI Decision Engine + Deterministic Fail-Closed Enforcer:** On demand, the agent collects 3 live signals (live DEX quote & price impact, live Chainlink/CoinGecko reference oracle, live Hedera/Permit2 spend allowance), requests a strict JSON decision (`EXECUTE_FULL | EXECUTE_PARTIAL | WAIT_DEFER | REJECT`) from Gemini (`gemini-3.1-flash-lite`), verifies every invariant deterministically in code before signing, and anchors the reasoning to **Hedera Consensus Service (HCS)**.
- **Dual-Venue Live Execution:**
  - **`order-01.boundorder.eth` → Hedera Testnet (SaucerSwap V1):** Enforced by **Hedera Native HBAR Allowance** (`AccountAllowanceApproveTransaction`); orders exceeding `humanApprovalThreshold` create a **Hedera Scheduled Transaction** (`ScheduleCreateTransaction`) requiring Owner counter-signature (`ScheduleSignTransaction`) before swapping on SaucerSwap V1 (`0.0.19264`).
  - **`order-02.boundorder.eth` → Ethereum Sepolia (Uniswap Trading API):** Enforced by **capped WETH→Permit2 and Permit2→Universal Router allowances** (strictly `<= ENSv2 maxAmount` with 1-hour expiry—never unlimited) via `trade-api.gateway.uniswap.org/v1/{check_approval,quote,swap}`.

---

## Verified Live On-Chain Evidence (Zero Mocked Transactions)

| Proof | Network | Live Explorer Link / Evidence |
|---|---|---|
| ENSv2 Parent (`boundorder.eth`) | Ethereum Sepolia | [`0x80b8e50b...cb5ef`](https://sepolia.etherscan.io/tx/0x80b8e50b328b0fda281cb36b1c1fa14c3bee686d0a73497561f45356366cb5ef) |
| `order-01.boundorder.eth` Isolated Resolver | Ethereum Sepolia | [`0x76E404c8...7CE681`](https://sepolia.etherscan.io/address/0x76E404c82AD6fb3fDCE17b90D7F8e385467CE681) (`UniversalResolver` match `true`) |
| `order-02.boundorder.eth` Isolated Resolver | Ethereum Sepolia | [`0x0096aB63...6a70E1`](https://sepolia.etherscan.io/address/0x0096aB63aAA45D066a8d86e37dFa60C1D76a70E1) (`UniversalResolver` match `true`) |
| **ENSv2 EAC Self-Escalation Revert** (`maxAmount=999999`) | Ethereum Sepolia | [`0x9115d955...91e39`](https://sepolia.etherscan.io/tx/0x9115d9555d709aaacf11a9caa5f2c2a38cff6ed1ac354c6fe94ced5882e91e39) (reverted `0x4b27a133`) |
| **Per-Order Revoke Isolation** (`order-01` reverted / `order-02` succeeded) | Ethereum Sepolia | Revoke [`0xfd004323...4c5`](https://sepolia.etherscan.io/tx/0xfd0043238c2357e6b9b48e1b0cdb943d60b28a0bb868921ae64ee8495c22f4c5) · Revert [`0x42042435...b89e`](https://sepolia.etherscan.io/tx/0x4204243572ef14407acd737d09dcfe249808e29ecff28401dff5937e4a0eb89e) · Sibling OK [`0x7417a88f...841c`](https://sepolia.etherscan.io/tx/0x7417a88fa74e2a504ff4caf8f6d2faf18cf07907feed445399c7852cbbf5841c) |
| **Hedera HCS Audit Topic** (Live AI + Execution Logs) | Hedera Testnet | [Topic `0.0.11742218`](https://hashscan.io/testnet/topic/0.0.11742218) (Live sequences #1–#13+ verified) |
| **Hedera Native HBAR Allowance (10 HBAR cap)** | Hedera Testnet | [`0.0.11727964-1796533958-880490940`](https://hashscan.io/testnet/transaction/0.0.11727964-1796533958-880490940) |
| **Autonomous SaucerSwap V1 Swap (`1 HBAR → 55.17 SAUCE`)** | Hedera Testnet | [`0.0.11742217-1796533964-197632797`](https://hashscan.io/testnet/transaction/0.0.11742217-1796533964-197632797) |
| **Hedera Scheduled Tx (`6 HBAR > 5 HBAR` Human Approval)** | Hedera Testnet | [Schedule `0.0.11757117`](https://hashscan.io/testnet/schedule/0.0.11757117) · Swap [`0.0.11742217-1796534023-123535422`](https://hashscan.io/testnet/transaction/0.0.11742217-1796534023-123535422) |
| **Uniswap Trading API Swap (`0.0005 WETH → 23.38 USDC`)** | Ethereum Sepolia | [`0x37b03eda...ef22d4`](https://sepolia.etherscan.io/tx/0x37b03eda406fc8b3a7e536d0e6a82b75dadb7b9e58e9987e6d3a10a859ef22d4) (Capped Permit2 `0.002 → 0.0015 WETH`) |

Full raw JSON receipts are stored in `docs/hedera-bootstrap-evidence.json`, `docs/ens-milestone-2-evidence.json`, `docs/milestone-3-evidence.json`, `docs/milestone-4-evidence.json`, and `docs/milestone-5-evidence.json`.

---

## Judge Code Pointers (Exact Files & Line Numbers)

### 1. ENSv2 Integration (`Best Integration of AI Agents with ENSv2`)
- **Contract addresses & `EACUnauthorizedAccountRoles` ABI:** `src/ens/contracts.ts:5-74`
- **Isolated `PermissionedResolver` proxy deployment (`VerifiableFactory.deployProxy`):** `src/ens/orders.ts:70-108`
- **Subname spawning (`UserRegistry.register`) & parent registration:** `src/ens/orders.ts:128-248`
- **Scoped agent setter grants (`grantSetterRoles`) & per-order revocation (`revokeRoles`):** `src/ens/orders.ts:268-310`
- **On-chain self-escalation revert proof (`proveAgentUnauthorizedRevertOnChain`):** `src/ens/orders.ts:334-380`
- **Live `UniversalResolver` + text record + role loader (zero hardcoded orders):** `src/ens/loader.ts:62-157`
- **Isolated per-order cancellation & reactivation:** `src/orders/lifecycle.ts:46-155`

### 2. Hedera Integration (`Smartest DeFi Agent`)
- **HCS immutable audit log submission & Mirror Node reader:** `src/venues/hedera/hcs.ts:45-115`
- **3-Signal AI Decision Engine (live DEX quote + oracle + allowance → Gemini strict JSON):** `src/engine/signals.ts:102-345`, `src/engine/decide.ts:26-135`
- **Deterministic Fail-Closed Enforcer:** `src/engine/enforce.ts:13-147`
- **Hedera Native HBAR Allowance grant & revoke (`AccountAllowanceApproveTransaction`):** `src/venues/hedera/saucerswap.ts:91-123`
- **HTS token association & SaucerSwap V1 live swap (`0.0.19264` `swapExactETHForTokens`):** `src/venues/hedera/saucerswap.ts:125-321`
- **Hedera Scheduled Transaction creation & Owner counter-signature (`ScheduleCreate` / `ScheduleSign`):** `src/venues/hedera/saucerswap.ts:323-449`

### 3. Uniswap Integration (`Build with Uniswap — Classic`)
- **Uniswap Trading API `/v1/quote` live signal collection:** `src/engine/signals.ts:218-336`
- **Capped WETH→Permit2 & Permit2→Universal Router allowance enforcement (1-hour TTL, never unlimited):** `src/venues/uniswap/trade.ts:147-224`
- **Zero-allowance revocation on order cancel (`WETH.approve(0)` + `Permit2.approve(0,0)`):** `src/venues/uniswap/trade.ts:226-255`
- **Uniswap Trading API `/v1/check_approval`, `/v1/quote`, EIP-712 `permitData`, `/v1/swap` & broadcast:** `src/venues/uniswap/trade.ts:257-420`
- **Developer feedback document:** [`FEEDBACK.md`](./FEEDBACK.md)

---

## Local Development & Vercel Deployment

```bash
cp .env.example .env.local
# Populate Sepolia, ENSv2, Hedera Testnet, Uniswap API, and LLM keys in .env.local (never commit)
npm install
npm run smoke:env
npm run typecheck
npm run build
npm run dev
```

### Vercel Deployment Notes
- Add all variables from `.env.example` (plus `ENS_SUBREGISTRY`) in **Vercel Project Settings → Environment Variables** as **server-side only** variables.
- **Never** prefix any private key or API key with `NEXT_PUBLIC_`. All signing and API calls execute exclusively inside Next.js App Router server routes (`src/app/api/**`).

---

## AI Attribution & Spec-Driven Workflow

In accordance with ETHGlobal Agentic Markets rules:
- **Human Builder (`devDedeo`):** Owned problem framing, architecture & security invariants (per-order isolated `PermissionedResolver`, fail-closed enforcer, capped Permit2, Hedera Scheduled Tx threshold), wallet/faucet/API provisioning, GitHub publishing & milestone review, testnet verification, Vercel deployment, Uniswap developer feedback submission, and human-voiced demo recording.
- **AI Assistance:** Assisted with spec-driven scaffolding (`SPEC.md`, `PROMPTS.md`), TypeScript/viem/Hedera SDK adapters (`src/ens/`, `src/engine/`, `src/venues/`), API routes (`src/app/api/`), and UI components (`src/components/BoundOrderConsole.tsx`, `src/components/BoundOrderVisuals.tsx`), verified iteratively against live Sepolia and Hedera Testnet transactions.
- See [`SPEC.md`](./SPEC.md) for the locked technical specification and [`PROMPTS.md`](./PROMPTS.md) for the full milestone-by-milestone build log.
