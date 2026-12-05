# BoundOrder

> Every conditional DeFi order is a live **ENSv2 subname** (`order-01.boundorder.eth`, `order-02.boundorder.eth`) backed by its own isolated `PermissionedResolver`. An AI agent evaluates 3 live market signals to decide when to **wait (`WAIT_DEFER`)** or **execute (`EXECUTE`)** on **Hedera SaucerSwap** and **Uniswap Sepolia**, logs its reasoning to **HCS**, and can never modify the owner's order bounds.

## Progress
- **Milestone 1 (Scaffold & Config Validation):** Complete.
- **Milestone 2 (Hedera Bootstrap + Isolated ENSv2 Order Identities & On-Chain Proofs):** Complete — all environment checks `allReady: true`.
- **Next:** Milestone 3 (3-Signal AI Decision Engine & Fail-Closed Enforcer).

## Live Testnet Identities & On-Chain Proofs (Milestone 2)
- **ENSv2 Parent (Sepolia):** `boundorder.eth` ([register tx](https://sepolia.etherscan.io/tx/0x80b8e50b328b0fda281cb36b1c1fa14c3bee686d0a73497561f45356366cb5ef))
- **Order #01 (`order-01.boundorder.eth` — Hedera SaucerSwap):** Isolated Resolver `0x76E404c82AD6fb3fDCE17b90D7F8e385467CE681` ([spawn tx](https://sepolia.etherscan.io/tx/0xd517f858d85465cd319ca63ecf5a96217d53ce19394b1751a31eacb11a2bbd65))
- **Order #02 (`order-02.boundorder.eth` — Uniswap Sepolia):** Isolated Resolver `0x0096aB63aAA45D066a8d86e37dFa60C1D76a70E1` ([spawn tx](https://sepolia.etherscan.io/tx/0x514d89c2a96aca9b91290017630969933d364784ce2d0600cd2b918464a8a530))
- **Proof — Agent Self-Escalation Revert (`maxAmount`):** [reverted tx on Sepolia](https://sepolia.etherscan.io/tx/0x9115d9555d709aaacf11a9caa5f2c2a38cff6ed1ac354c6fe94ced5882e91e39) (`EACUnauthorizedAccountRoles`)
- **Proof — Per-Order Revoke Isolation:** Order #01 revoked & agent blocked ([reverted tx](https://sepolia.etherscan.io/tx/0x4204243572ef14407acd737d09dcfe249808e29ecff28401dff5937e4a0eb89e)) while Order #02 stayed active ([succeeded tx](https://sepolia.etherscan.io/tx/0x7417a88fa74e2a504ff4caf8f6d2faf18cf07907feed445399c7852cbbf5841c))
- **Hedera Testnet Agent Account:** [`0.0.11742217`](https://hashscan.io/testnet/account/0.0.11742217) · **HCS Audit Topic:** [`0.0.11742218`](https://hashscan.io/testnet/topic/0.0.11742218)

## Sponsor Integration Map
- **ENSv2 (`Best Integration of AI Agents with ENSv2`):** `src/ens/contracts.ts`, `src/ens/encoding.ts`, `src/ens/orders.ts`, `scripts/bootstrap-ens-and-prove.ts`
- **Hedera (`Smartest DeFi Agent`):** `scripts/bootstrap-hedera.ts`, `src/engine/` & `src/venues/hedera/` *(Milestones 3–4)*
- **Uniswap Foundation (`Build with Uniswap`):** `src/venues/uniswap/` & `FEEDBACK.md` *(Milestones 5–6)*

## AI Attribution
Built using a spec-driven human-in-the-loop workflow. Full specifications and milestone logs are documented in [`SPEC.md`](./SPEC.md) and [`PROMPTS.md`](./PROMPTS.md).
