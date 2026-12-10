# FULFIL

Global stablecoin-to-local-currency settlement protocol (MVP scaffold).

## Stack

- Smart contracts: Foundry (`contracts/`)
- Web app: Next.js (App Router, TypeScript, Tailwind CSS) (`web/`)
- API/services: Node/TypeScript service stub (`api/`) — implement payer/operator agents + off-chain flows per product docs

## Repository layout

```
.
├── contracts/        # Foundry project (FulfilEscrow, tests, scripts)
├── web/              # Next.js frontend
├── api/              # Off-chain API/services (stub)
└── docs/             # Notes, specs, diagrams (optional)
```

## Prerequisites

- [Foundry](https://book.getfoundry.sh/) (`forge`, `cast`, `anvil`)
- Node.js 20+ and npm

## Quickstart

### Contracts (Foundry)

```bash
cd contracts
forge install
forge test
```

Configure RPCs and keys via environment variables as needed (see `contracts/foundry.toml`).

### Web (Next.js)

```bash
cd web
npm install
npm run dev
```

App runs at http://localhost:3000 (default). The landing page is `/`, the app is `/app`.

Checks (they also run with `pnpm <script>`):

```bash
npm run lint
npm run typecheck
npm test
```

Set `NEXT_PUBLIC_DEMO=1` to enable the 3-minute demo deadline preset.

### API (stub)

```bash
cd api
npm install
npm run dev
```

## Environment

Copy `web/.env.example` to `web/.env` and fill it in (on Vercel: Project → Settings → Environment Variables). Never commit secrets.

| Variable | Where | What |
| --- | --- | --- |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | browser | Paystack public key |
| `PAYSTACK_SECRET_KEY` | server only | Account-name lookup and bank transfers |
| `TREASURY_ADDRESS` | server only | Wallet that receives USDC for naira payouts (optional if the key below is set) |
| `TREASURY_PRIVATE_KEY` | server only | Treasury's key: sends USDC to users on naira top-ups. Hot wallet: keep only a small float in it |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | server only | Shared store that makes each top-up credit exactly once. Required with a live Paystack key; optional in test mode (memory) |
| `QUOTE_SECRET` | server only | Signs payout quotes (any long random string) |
| `NGN_PER_USDC` | server, optional | Fallback rate if the live feeds are down |

### How sending works

- **Crypto:** a direct USDC transfer from the connected wallet, verified from the transaction receipt. No app fee.
- **Naira:** `/api/quote` prices the payout at the live USDC→NGN rate plus a 0.7% app fee and signs it. The wallet sends that USDC to the treasury in one transfer whose calldata carries a hash of the quote and bank account. `/api/payouts` checks the transfer on chain, looks up the account name with Paystack, and sends the naira with a Paystack reference derived from the transaction hash, so one transfer can only ever be paid out once.
- **Adding naira (top-up):** `/api/fund` prices the amount at the live rate less the 0.7% fee, signs that price into the Paystack payment's metadata, and refuses up front if the treasury can't cover it. The user pays in Paystack's popup (card, transfer, USSD). `/api/fund/:reference` (and the `charge.success` webhook) verifies the payment with Paystack, checks the signed price and amount, and sends the USDC from the treasury. Each payment is claimed atomically and its signed transaction is stored before broadcast, so retries resend the same transaction and a payment is never credited twice.
- Paystack dashboard: webhook `https://<your-domain>/api/paystack/webhook`, callback `https://<your-domain>/app/pay/callback`. Turn off OTP for transfers so payouts go out automatically. On-chain and off-chain flows should follow the invariants and trust boundaries described in the product/engineering documentation.

## Notes

- This repo is scaffolded for the QDay Aevum Builder Challenge target; adjust networks and attester assumptions as you implement.

## Frontend

The web app (`web/`) supports two modes via `web/src/lib/chain.ts`:

- **Mock mode (default)**: every screen runs against `MockFulfilClient` (localStorage). Wallet connection and real **USDC / tQDAY** balances on QDay Aevum Testnet (chain 44005) are shown, but escrow/bank/receipts flows are simulated.
- **Chain mode**: set `NEXT_PUBLIC_FULFIL_MODE=chain` plus `NEXT_PUBLIC_USDC_ADDRESS` and `NEXT_PUBLIC_ESCROW_ADDRESS` (and optionally `NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_ATTESTER_URL`). `FulfilProvider` selects `ChainFulfilClient`. **Writes are only partially implemented** today (see below); many actions still throw `NotImplemented`.

### Layout

```
web/src/
  app/page.tsx                    landing page (components/landing)
  app/app/                        app: dashboard, pay, pay/person, pay/invoice, intents/[id], operator, settings
  components/app/                 app shell, screens, timeline, bank lookup
  components/ui/                  shared UI kit (buttons, fields, badges, TxLink, ConfirmDialog, …)
  lib/chain.ts                    Aevum chain + USDC constants, FULFIL_MODE
  lib/fulfil/types.ts             Intent, IntentState, Mandate, Operator, Receipt, Quote
  lib/fulfil/client.ts            FulfilClient interface
  lib/fulfil/mock-client.ts       MockFulfilClient (localStorage-backed)
  lib/fulfil/chain-client.ts      ChainFulfilClient (partial: reads + some writes; others NotImplemented)
  lib/fulfil/react.tsx            React bindings: queries, actions, balances
  lib/rail/simulated-bank.ts      simulated bank directory, beneficiaries, payouts (mock)
  lib/rail/attester.ts            mock attester (EIP-712 receipts, mock)
  lib/agent/invoice.ts            parseInvoice() + deterministic policy checks
  lib/validation/*.ts             zod schemas shared by every form
```

### Sending flows (UI)

- **Send to a person** (`/app/pay/person`): pick a saved trusted contact or enter bank details (simulated NGN bank lookup), confirm account, review quote, then submit via the active client (mock flow by default).
- **Send to bank account** (`/app/pay`): direct bank payout flow.
- **Pay an invoice** (`/app/pay/invoice`): AI-assisted parsing + policy checks (mock/agent demo paths).

### Mock client (default)

`MockFulfilClient` enforces demo rules (forward-only states, reserved bond, EIP-712 mock receipts, penalties, mandate checks). State lives in `localStorage` (`fulfil.mock.v1`, `fulfil.simbank.v1`). Mock tx hashes are not explorer links.

### Chain mode (honest status)

`ChainFulfilClient` can:
- Read operator info (`getOperator`), USDC allowance, and best-effort `getIntent` (mapping on-chain status to UI states; many UI-only fields are placeholders).
- Perform some writes via `@wagmi/core` with legacy txs: approve USDC, create+fund intent (basic path), accept/cancel/refund/confirm/release/stake/withdraw and basic mandate create/revoke flows where wired.

Still **not fully implemented / not production-ready**:
- Intent listing/indexing (no event indexer) — `listIntents` returns empty in chain mode.
- Contract EIP-712 receipt attestation flow is not wired to the on-chain `submitReceipt` schema in a complete way (see `submitReceipt` throwing `NotImplemented` in chain client).
- Full lifecycle/metadata mapping (off-chain NGN/quote context, disputes/expiry UX details) remains incomplete.
- Real NGN payout rail and production attester service are not integrated (simulated in mock mode).

### Decisions and simplifications

- Wallet only, no accounts. Role is stored per address in `localStorage`.
- Quotes are deterministic in Phase 1 (₦1,580.00 per USDC, 0.8% fee, min 0.10 USDC, 60s TTL) for demos.
- In mock mode, “available to lock” subtracts mock-locked amounts and mock bond from real USDC balance.
- `confirmDelivery` behavior differs between mock and contract rules in places; treat current UI as demo-oriented until flows are fully reconciled.
- The app uses the landing page’s type system and tokens.
