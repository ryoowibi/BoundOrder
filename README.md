# BoundOrder

> Every conditional DeFi order is a live **ENSv2 subname** with its own isolated `PermissionedResolver`. An AI agent evaluates 3 live market signals to decide when to **wait (`WAIT_DEFER`)** or **execute (`EXECUTE`)** on **Hedera SaucerSwap** and **Uniswap Sepolia**, logs its reasoning to **HCS**, and can never modify the owner's order bounds.

## Status
- **Milestone 1 (Scaffold & Config Validation):** Complete.
- **Next:** Fill `.env.local` from `.env.example` and run `npm run smoke:env` to verify testnet readiness.

## Quickstart
```bash
cp .env.example .env.local
# Fill Sepolia, Hedera Testnet, Uniswap API, and LLM credentials locally
npm install
npm run smoke:env
npm run dev
```

## Architecture & Specification
See [`SPEC.md`](./SPEC.md) for the full technical design, per-order ENSv2 resolver isolation invariant, 3-signal AI decision engine, and fail-closed safety semantics.

## Sponsor Integration Map *(Updated per milestone)*
- **ENSv2 (`Best Integration of AI Agents with ENSv2`):** `src/ens/` *(Milestone 2)*
- **Hedera (`Smartest DeFi Agent`):** `src/engine/` & `src/venues/hedera/` *(Milestones 3–4)*
- **Uniswap Foundation (`Build with Uniswap`):** `src/venues/uniswap/` & `FEEDBACK.md` *(Milestones 5–6)*

## AI Attribution
Built using a spec-driven human-in-the-loop workflow. Full milestone prompts, architecture specs, and human verification notes are documented in [`SPEC.md`](./SPEC.md) and [`PROMPTS.md`](./PROMPTS.md).
