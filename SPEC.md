# BoundOrder — Technical Specification (`SPEC.md`)

**Event:** ETHGlobal Agentic Markets (Classic Track — Dec 4–7, 2026)  
**Target Partner Tracks:**
1. **Hedera — Smartest DeFi Agent ($7,000)**
2. **ENS — Best Integration of AI Agents with ENSv2 ($5,000)**
3. **Uniswap Foundation — Build with Uniswap ($3,000 Classic)**

## 1. Product Thesis
**BoundOrder** turns each conditional DeFi swap intent into a dedicated **ENSv2 subname** (e.g., `order-01.<parent>.eth` for SaucerSwap on Hedera Testnet, `order-02.<parent>.eth` for Uniswap on Ethereum Sepolia).  
An AI agent evaluates three live market signals and decides whether to `WAIT_DEFER`, `EXECUTE_PARTIAL`, `EXECUTE_FULL`, or `REJECT`, logs its reasoning to **Hedera Consensus Service (HCS)**, executes bounded swaps when conditions hold, and updates only the order's `status` and `txHash` records—never able to modify the owner's immutable order bounds.

## 2. Core Architecture & Isolation Invariants

### A. ENSv2 Per-Order Isolated Resolver (Sepolia)
- 1 parent ENSv2 `.eth` name + 2 order subnames (`order-01.<parent>.eth`, `order-02.<parent>.eth`).
- **Critical isolation invariant:** Because ENSv2 `PermissionedResolver.setText` checks permissions by `keccak256(key)` rather than `(name, key)`, each order subname MUST use its own deployed `PermissionedResolver` proxy (`--salt` unique per order).
- Owner retains exclusive write rights for mandate keys: `pair`, `maxAmount`, `maxSlippageBps`, `venue`, `strategyIntent`.
- Agent signer is granted `PermissionedResolver.grantSetterRoles()` **only** for `status` and `txHash`.
- **Negative proof required:** Agent attempting to write `maxAmount` MUST revert on-chain (`EACUnauthorizedAccountRoles`). Revoking `order-01` via `revokeSetterRoles()` MUST NOT revoke `order-02`.

### B. 3-Signal AI Decision Engine & Fail-Closed Enforcer
- Triggered explicitly via UI action **Evaluate Live Market** (no background 24/7 cron).
- **3 Live Signals:**
  1. Live DEX quote & estimated price impact (SaucerSwap V1 Router `0.0.19264` on-chain `getAmountsOut` or Uniswap Trading API `/v1/quote` on Sepolia `11155111`).
  2. Live market reference price & publish timestamp from **Chainlink ETH/USD on Sepolia** (`0x694AA1769357215DE4FAC081bf1f309aDC325306`) and **CoinGecko Live Spot API** *(adopted after Pyth Hermes returned HTTP `unauthorized` during Phase 0 live checks)*.
  3. Live remaining spend allowance & order-size ratio (Hedera Mirror Node native crypto allowance or Sepolia WETH/Permit2 cap).
- **LLM Decision Layer:** Receives only the live signal snapshot + read-only ENSv2 order mandate and returns strict JSON matching `AIDecisionSchema` (`EXECUTE_FULL | EXECUTE_PARTIAL | WAIT_DEFER | REJECT` + concise reasoning via Gemini `gemini-3.1-flash-lite` OpenAI-compatible endpoint).
- **Deterministic Enforcer (Fail-Closed):** Independently verifies live ENSv2 role presence, `maxAmount` lock, active status, signal freshness (`<= 120s`), `estimatedPriceImpactBps <= maxSlippageBps`, and `recommendedAmount <= maxAmount`. Any malformed LLM output, timeout, stale signal, out-of-bounds recommendation, or revoked order forces `WAIT_DEFER` or `REJECT`.

### C. Venue Execution & Audit Trail
- **Order #01 — Hedera Testnet (SaucerSwap V1):**
  - Uses `@hashgraph/sdk` executing directly against SaucerSwap V1 Router (`0.0.19264`, `swapExactETHForTokens`, WHBAR `0.0.15058` → SAUCE `0.0.1183558`) with automatic HTS token association.
  - Enforced by **Hedera Native Allowance** (`AccountAllowanceApproveTransaction`, capped to ENSv2 `maxAmount`); orders exceeding `humanApprovalThreshold` create a **Hedera Scheduled Transaction** (`ScheduleCreateTransaction`) waiting for Owner `ScheduleSignTransaction`.
  - Every evaluation decision, scheduled approval, swap execution, EAC revert proof, and isolated cancel is logged to **HCS** (`0.0.11742218`) and linked on HashScan.
- **Order #02 — Ethereum Sepolia (Uniswap Trading API + Capped Permit2):**
  - Uses **Uniswap Trading API** (`/v1/check_approval`, `/v1/quote`, `/v1/swap`) on Sepolia (`11155111`) with **strictly capped WETH→Permit2 and Permit2→Universal Router allowances** matching ENSv2 `maxAmount` (1-hour expiry, never unlimited).
- **Post-Swap Update:** Agent updates the corresponding ENSv2 subname's `status=filled` and `txHash`.
- **Cancel Order:** Owner cancels a selected order, setting ENSv2 `status=cancelled`, revoking only that order's isolated `PermissionedResolver` roles, and resetting venue allowance to `0` (Hedera HBAR allowance or Sepolia WETH + Permit2).

## 3. Hard Cut List (Out of Scope for 72h MVP)
- Public order book, 24/7 cron daemon, multi-pair arbitrage, multi-agent fleet/regrow, custom Solidity Uniswap v4 Hooks, Hedera Most Profitable Agent, Bonzo Finance, Tachi, mainnet/bridging, profit claims, mobile app.
- `x402` and `ENSIP-26` (`agent-endpoint[mcp]`) are strictly stretch items only if all 3 core paths pass before Gate h40.

## 4. Verification & Submission Checklist
- Public GitHub repository with progressive commits starting after kickoff (Dec 4, 00:00 WIB).
- Working Live Demo URL (mandatory for ENS qualification; zero hard-coded values).
- `FEEDBACK.md` in repo root + submitted [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) + README code pointers.
- `SPEC.md`, `PROMPTS.md`, and transparent AI Attribution in `README.md`.
- 2–4 min demo video, >=720p, real human voice (no TTS/AI voiceover, no speed-up).
