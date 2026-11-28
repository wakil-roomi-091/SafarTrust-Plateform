# SafarTrust

> **Non-custodial AVAX escrow, dual-confirmed service completion, 2-of-3 decentralized arbitration, deadlock mutual settlement, and verified booking reviews for tourism services on Avalanche Fuji.**

[![Solidity](https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity)](https://soliditylang.org/)
[![Avalanche Fuji](https://img.shields.io/badge/Network-Avalanche%20Fuji%20(43113)-E84142?logo=avalanche)](https://testnet.snowtrace.io/address/0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19)
[![React](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20Tailwind%20v4-61DAFB?logo=react)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Backend-Node.js%20%2B%20Express%205%20%2B%20MongoDB-339933?logo=node.js)](https://nodejs.org/)

---

## Overview

SafarTrust protects travelers and regional tourism providers (hotels, tour guides, and 4x4 transport operators) against no-shows, unilateral cancellations, and payment disputes using an on-chain escrow smart contract on **Avalanche Fuji C-Chain** paired with an authenticated **Express + MongoDB Atlas** backend.

### Core Capabilities

- **Non-Custodial AVAX Escrow:** Funds are locked in `SafarTrustEscrow` only after the provider accepts the booking terms, with a strict 15-minute payment window.
- **Dual-Party Completion:** Normal escrow release requires on-chain confirmation (`confirmCompletion`) from **both** the tourist and the provider.
- **2-of-3 Arbitration & Replacement Rounds:** Disputed bookings (`Funded` or `InService`) are assigned to a 3-arbitrator panel with a 7-day voting window and up to 3 replacement rounds for inactive arbitrators.
- **Deadlock Mutual Settlement:** If 3 arbitration rounds conclude without a 2-vote majority, the dispute enters `Deadlocked`, where funds can only be split by mutual agreement (`proposeDeadlockSettlement` + `acceptDeadlockSettlement`).
- **Verified Booking Reviews:** Only normally completed, dual-confirmed, `Released` bookings can submit a `1–5` star review anchored by an on-chain `reviewHash`.
- **Pull-Payment Fallback:** Failed direct AVAX transfers credit `pendingWithdrawals[recipient]` for safe `withdraw()` claiming.

---

## Architecture

```mermaid
flowchart LR
  U["Tourist / Provider / Arbitrator / Curator (MetaMask)"] --> FE["React 19 + Vite + Ethers.js v6"]
  FE -->|"SIWE Auth + REST API (HttpOnly Session)"| BE["Express 5 + Mongoose + MongoDB Atlas"]
  FE -->|"Signed Transactions (Chain 43113)"| SC["SafarTrustEscrow.sol (Avalanche Fuji)"]
  BE -->|"Read-Only Receipt & State Verification"| SC
```

### Monorepo Structure

```text
SafarTrust/
├── contracts/          # Solidity 0.8.28, Hardhat 2, OpenZeppelin v5, unit tests & deploy script
├── backend/            # Express 5 API, Mongoose models, SIWE wallet auth, Fuji tx verifiers
└── frontend/           # React 19, Vite, Tailwind CSS v4, Ethers.js v6, role-based portals
```

---

## Deployed Smart Contract (Avalanche Fuji)

| Property | Value |
| :--- | :--- |
| **Network** | Avalanche Fuji C-Chain Testnet (`43113` / `0xa869`) |
| **Contract** | `SafarTrustEscrow` |
| **Address** | [`0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19`](https://testnet.snowtrace.io/address/0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19) |
| **Deployment Tx** | [`0x398f8b44957b80fa9038ef9cdf601bb941be012d5ed77fb27d92262c0501ff99`](https://testnet.snowtrace.io/tx/0x398f8b44957b80fa9038ef9cdf601bb941be012d5ed77fb27d92262c0501ff99) |
| **RPC URL** | `https://api.avax-test.network/ext/bc/C/rpc` |

---

## Tech Stack

- **Smart Contracts:** Solidity `0.8.28`, Hardhat 2, OpenZeppelin Contracts v5 (`Ownable`, `ReentrancyGuard`)
- **Backend:** Node.js, Express 5, MongoDB Atlas, Mongoose 9, Ethers.js v6, Helmet, CORS, `express-rate-limit`
- **Frontend:** React 19, JavaScript (ES Modules), Vite 8, Tailwind CSS v4, Ethers.js v6

---

## Local Development Setup

Each sub-project (`contracts/`, `backend/`, `frontend/`) maintains its own `package.json` and `node_modules/`.

### 1. Backend (`backend/`)

1. Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and configure:
   ```env
   PORT=5001
   RPC_URL=https://api.avax-test.network/ext/bc/C/rpc
   MONGODB_URI=<your-mongodb-atlas-uri>
   SESSION_SECRET=<random-secret>
   AUTH_DOMAIN=localhost
   FRONTEND_ORIGIN=http://localhost:5174
   CONTRACT_ADDRESS=0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19
   ```
2. Install dependencies and start the server:
   ```bash
   cd backend
   npm install
   npm run dev
   ```
3. Verify health: `GET http://localhost:5001/health` → `{"status":"ok","database":"connected"}`.

### 2. Frontend (`frontend/`)

1. Optionally set `VITE_API_URL=http://localhost:5001` and `VITE_CONTRACT_ADDRESS=0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19` in `frontend/.env`.
2. Install dependencies and start Vite:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
3. Open `http://localhost:5174` in Chrome with MetaMask installed.

### 3. MetaMask Avalanche Fuji Configuration

- **Network Name:** Avalanche Fuji Testnet
- **RPC URL:** `https://api.avax-test.network/ext/bc/C/rpc`
- **Chain ID:** `43113` (`0xa869`)
- **Currency Symbol:** `AVAX`
- **Block Explorer:** `https://testnet.snowtrace.io/`

---

## API Overview

| Group | Endpoints |
| :--- | :--- |
| **Auth** | `POST /api/auth/nonce`, `POST /api/auth/verify`, `GET /api/auth/me`, `POST /api/auth/logout` |
| **Providers** | `POST /api/providers/apply`, `GET /api/providers/me`, `GET /api/providers`, `GET /api/providers/:walletAddress`, `GET /api/providers/pending`, `PATCH /api/providers/:walletAddress/review` |
| **Services** | `POST /api/services`, `GET /api/services`, `GET /api/services/mine`, `GET /api/services/:id`, `PATCH /api/services/:id`, `PATCH /api/services/:id/status` |
| **Bookings** | `POST /api/bookings`, `GET /api/bookings`, `GET /api/bookings/:bookingRef`, `POST /api/bookings/:bookingRef/sync` |
| **Disputes** | `POST /api/disputes`, `GET /api/disputes`, `GET /api/disputes/:bookingRef`, `POST /api/disputes/:bookingRef/evidence`, `POST /api/disputes/:bookingRef/sync` |
| **Reviews** | `POST /api/reviews`, `GET /api/reviews/mine`, `GET /api/reviews/provider/:walletAddress`, `POST /api/reviews/:bookingRef/sync` |

---

## Running Automated Tests & Build

- **Smart Contracts (`contracts/`):**
  ```bash
  cd contracts
  npx hardhat test
  ```
- **Backend (`backend/`):**
  ```bash
  cd backend
  node --test tests/providersAndServices.test.js tests/bookingsAndVerifier.test.js tests/disputesAndArbitration.test.js tests/reviewsAndReputation.test.js
  ```
- **Frontend (`frontend/`):**
  ```bash
  cd frontend
  node --test tests/escrowAndWorkflow.test.js
  npm run build
  ```

> **Note:** Automated backend and frontend tests use mocked RPC/receipt fixtures and isolated MongoDB records cleaned up after execution; no live Fuji transactions are submitted during automated testing.

---

## Security & Verification Model

- **Wallet Authentication:** Domain-bound SIWE-style challenge with single-use atomic `AuthNonce` consumption and `httpOnly` `sameSite: 'lax'` hashed sessions.
- **Role-Based Access Control:** `arbitrator` and `curator` roles are verified on-chain (`isArbitrator()`, `owner()`) at sign-in; `provider` role requires curator approval.
- **Read-Only On-Chain Verification:** Backend sync routes never trust client-submitted statuses or transaction hashes—every sync verifies Fuji Chain ID `43113`, target contract address, `receipt.status === 1`, parsed contract events, and live post-transaction contract state.
- **Idempotency & Replay Protection:** Partial unique indexes on `onChainBookingId` and all transaction hash fields prevent duplicate or cross-record transaction reuse.

---

## Known MVP Limitations

- **Testnet MVP:** Deployed and tested on Avalanche Fuji (`43113`) and local Hardhat; not audited for mainnet production.
- **Arbitrator Selection:** MVP uses a deterministic rotating cursor over `arbitratorPool` (production deployments require Chainlink VRF v2.5).
- **AVAX-Only Escrow:** Only `AVAX`-priced services can be booked on-chain in the MVP.
- **Off-Chain Content:** Evidence attachments and written review text are stored off-chain in MongoDB with `keccak256` integrity hashes anchored on-chain.
- **Refresh Strategy:** UI uses conservative 30-second polling and window-focus refresh rather than WebSocket push subscriptions.
