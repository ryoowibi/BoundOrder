# BoundOrder — Developer Feedback (`FEEDBACK.md`)

> Written from hands-on implementation during **ETHGlobal Agentic Markets (Dec 4–7, 2026)** while integrating the **Uniswap Trading API + Permit2** on Ethereum Sepolia (`11155111`), **ENSv2 `PermissionedResolver`**, and **Hedera Testnet (SaucerSwap V1, Native Allowance, Scheduled Transactions, HCS)**.

---

## 1. Uniswap Trading API & Permit2 Feedback (Sepolia `11155111`)

### What Worked Well
- **Reliable Sepolia Testnet Routing:** `POST https://trade-api.gateway.uniswap.org/v1/quote` and `/v1/swap` returned valid `CLASSIC` quotes and executable Universal Router calldata for Sepolia `WETH -> USDC` (`0xfff9976782d46cc05630d1f6ebab18b2324d6b14 -> 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`). Our live bounded swap (`0.0005 WETH -> 23.3757 USDC`) settled cleanly on the first broadcast ([`0x37b03eda...ef22d4`](https://sepolia.etherscan.io/tx/0x37b03eda406fc8b3a7e536d0e6a82b75dadb7b9e58e9987e6d3a10a859ef22d4)).
- **Clean Quote Telemetry:** Including `routing`, `quote.output.amount`, and `quote.priceImpact` directly in `/v1/quote` made it straightforward to feed Signal #1 into our 3-Signal AI Decision Engine (`src/engine/signals.ts:218-336`).
- **Simple API Key Onboarding:** Getting an `x-api-key` from the Uniswap Developer Portal and testing server-side requests took under 2 minutes with zero SDK lock-in.

### Concrete DX Pain Points & Suggested Improvements (Especially for Agentic Wallets)
1. **First-class Capped / Exact Allowance Mode for AI Agents (`/check_approval` & `/quote`):**
   - **What we hit:** For agentic trading, granting unlimited ERC-20 approval to Permit2 (or signing a `MAX_UINT160` `PermitSingle`) breaks least-privilege security if an agent wallet or orchestration layer is compromised. In `BoundOrder`, every order has a strict owner-locked `maxAmount` stored on ENSv2 (`order-02.boundorder.eth`), so we had to bypass `/check_approval`'s default unlimited approval and manually send capped `WETH.approve(PERMIT2, capWei)` + `Permit2.approve(WETH, UNIVERSAL_ROUTER, capWei, now + 3600)` (`src/venues/uniswap/trade.ts:147-224`).
   - **Suggestion:** Add optional parameters such as `approvalAmountCap` and `permitExpirationSeconds` to `/v1/check_approval` and `/v1/quote` so the returned `permitData` EIP-712 message automatically reflects a tight per-order spend cap and short TTL.
2. **Clearer Separation Between Price Impact vs. Testnet Oracle Skew:**
   - **What we hit:** Sepolia `WETH/USDC` liquidity traded around `~46,740 USDC/WETH`, while Chainlink Sepolia ETH/USD reported `~$1,395`. Our 3-signal AI agent initially flagged a `>300,000 bps` deviation even though the swap's actual pool price impact was a healthy `17 bps`.
   - **Suggestion:** Include a `poolImpliedPrice` / `testnetLiquidityNote` or reserve depth summary in `/v1/quote` responses on testnets so agent developers can cleanly separate AMM price impact from testnet oracle divergence.
3. **Explicit Guidance on Mixing On-Chain `Permit2.approve` with `/v1/swap`:**
   - **What we hit:** When a wallet pre-sets a capped on-chain `Permit2.approve(token, router, cap, expiry)`, developers need to inspect whether `/v1/quote` still returns a non-null `permitData` before assembling the `/v1/swap` payload.
   - **Suggestion:** Add a concise "Capped Agent Execution with Permit2" recipe to the Trading API docs showing the exact `/check_approval -> capped Permit2 -> /quote -> /swap` sequence and how `simulateTransaction` interacts with pre-approved Permit2 allowances.

---

## 2. Brief Notes on ENSv2 & Hedera Integration DX
- **ENSv2 (`ensdomains/contracts-v2@07e55a05` on Sepolia):** `PermissionedResolver.setText` enforces roles by `keccak256(bytes(key))` rather than `(name, key)`. Deploying one `PermissionedResolver` proxy per order subname via `VerifiableFactory.deployProxy` (`src/ens/orders.ts:92-108`) solved per-order revocation isolation cleanly and produced deterministic `EACUnauthorizedAccountRoles` reverts when the agent attempted to modify `maxAmount`.
- **Hedera Testnet (`@hashgraph/sdk` + SaucerSwap V1):** Native HBAR allowances (`AccountAllowanceApproveTransaction`), HTS association checks, Scheduled Transactions (`ScheduleCreateTransaction` + `ScheduleSignTransaction`), and HCS (`0.0.11742218`) composed together cleanly with ~3–5s finality and immediate HashScan verifiability.
