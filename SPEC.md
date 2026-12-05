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
  1. Live DEX quote & estimated price impact (SaucerSwap V1/V2 or Uniswap Sepolia).
  2. Live market reference price & publish timestamp from **Pyth Hermes** (`https://hermes.pyth.network`).
  3. Remaining allowance & order-size ratio.
- **LLM Decision Layer:** Receives only the live signal snapshot + read-only order mandate and returns strict JSON matching `AIDecisionSchema` (`EXECUTE_FULL | EXECUTE_PARTIAL | WAIT_DEFER | REJECT` + concise reasoning).
- **Deterministic Enforcer (Fail-Closed):** Independently verifies amount `<= maxAmount`, slippage `<= maxSlippageBps`, venue match, active order status, non-stale signals, and sufficient allowance. Any malformed LLM output, timeout, stale signal, or revoked order forces `WAIT_DEFER` or `REJECT`.

### C. Venue Execution & Audit Trail
- **Order #01 — Hedera Testnet (SaucerSwap):**
  - Uses `@hashgraph/hedera-agent-kit` + `hedera-dev/hak-saucerswap-plugin` (V1 Router `0.0.19264` / V2 Router `0.0.1414040`, WHBAR `0.0.15058`).
  - Enforced by **Hedera Native Allowance**; orders exceeding the human-approval threshold create a **Hedera Scheduled Transaction** waiting for owner signature.
  - Every evaluation decision (`WAIT_DEFER`, `REJECT`, `EXECUTE_*`) and swap result is logged to **HCS** and linked on HashScan.
- **Order #02 — Ethereum Sepolia / Unichain Sepolia (Uniswap):**
  - Primary: **Uniswap Trading API** (`/check_approval`, `/quote`, `/swap`) with **capped Permit2 allowance** matching the order cap (never unlimited).
  - Fallback #1 (same Uniswap track): Direct execution via Uniswap Universal Router / SwapRouter on Sepolia using `viem` if Trading API returns no testnet route.
- **Post-Swap Update:** Agent updates the corresponding ENSv2 subname's `status=filled` and `txHash`.
- **Cancel Order:** Owner cancels a selected order, failing closed in the backend and revoking only that order's isolated ENSv2 resolver role (+ relevant allowance cleanup with honest per-chain status).

## 3. Hard Cut List (Out of Scope for 72h MVP)
- Public order book, 24/7 cron daemon, multi-pair arbitrage, multi-agent fleet/regrow, custom Solidity Uniswap v4 Hooks, Hedera Most Profitable Agent, Bonzo Finance, Tachi, mainnet/bridging, profit claims, mobile app.
- `x402` and `ENSIP-26` (`agent-endpoint[mcp]`) are strictly stretch items only if all 3 core paths pass before Gate h40.

## 4. Verification & Submission Checklist
- Public GitHub repository with progressive commits starting after kickoff (Dec 4, 00:00 WIB).
- Working Live Demo URL (mandatory for ENS qualification; zero hard-coded values).
- `FEEDBACK.md` in repo root + submitted [Uniswap Developer Feedback Form](https://developers.uniswap.org/hackathon-feedback) + README code pointers.
- `SPEC.md`, `PROMPTS.md`, and transparent AI Attribution in `README.md`.
- 2–4 min demo video, >=720p, real human voice (no TTS/AI voiceover, no speed-up).
