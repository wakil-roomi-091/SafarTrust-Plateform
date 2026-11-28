# SafarTrust Smart Contract Technical Specification

**Target Contract:** `SafarTrustEscrow.sol`  
**Solidity Version:** `0.8.28`  
**Tooling:** Hardhat 2, OpenZeppelin Contracts v5.x, ethers.js v6  
**Network:** Avalanche Fuji Testnet (Chain ID `43113`, native `AVAX`)  
**Scope:** Hackathon MVP — single main contract, no custom token, no DAO, no admin custody or override over escrowed funds.

---

## 1. Actors & Roles

| Actor | Description | Permissions & Constraints |
| :--- | :--- | :--- |
| **Tourist** | User booking a travel service and locking AVAX in escrow. | Creates booking, funds accepted booking with exact `msg.value`, cancels before service under defined rules, confirms completion, opens dispute, submits one review after successful completion. |
| **Service Provider** | User offering and fulfilling the travel service. | Accepts or declines `Created` bookings, marks service started (`InService`), confirms completion, cancels before service (triggering full refund if funded), opens dispute. |
| **Arbitrator** | Neutral third party from the registered arbitrator pool. | Assigned in panels of 3 to a dispute. Votes (`ReleaseToProvider` or `RefundToTourist`) once per assigned dispute. **Cannot** be the `tourist` or `provider` of that dispute. |
| **Pool Curator / Deployer (MVP Only)** | Initial contract deployer (`Ownable` from OpenZeppelin). | **Restricted solely** to adding/removing addresses in the `arbitratorPool` (enforcing `MIN_ARBITRATOR_POOL_SIZE = 5` on removal). **Cannot** pause bookings, withdrawals, or settlements, **cannot** freeze/seize/redirect escrowed AVAX, and **cannot** alter booking terms or override dispute outcomes. **Centralization Note:** Because the curator controls `arbitratorPool` membership, this role introduces **centralized control over arbitrator eligibility**—even though it cannot touch escrow funds or directly override a vote. |

**Reasoning:**  
Separating escrow custody from arbitrator pool curation ensures that even if the deployer key is compromised, locked user funds cannot be stolen or redirected. However, we explicitly acknowledge that `Ownable` curation centralizes who is eligible to arbitrate. For a Hackathon MVP, this avoids building a token-staked DAO while preserving strict non-custodial escrow guarantees.

---

## 2. Booking Lifecycle

### State Machine

```text
Created ──► Accepted ──► Funded ──► InService ──► Completed ──► Released
   │            │           │           │
   │            │           │           └──► Disputed ──► Arbitration ──► Released / Refunded
   │            │           │
   │            │           ├──► Cancelled (pre-service) ──► Refunded
   │            │           └──► Disputed ──► Arbitration ──► Released / Refunded
   │            │
   │            └──► Expired (15-min unpaid timeout) / Cancelled
   │
   └──► Cancelled (by tourist or declined by provider)
```

### State Definitions & Transitions

> **Storage Access Note:** `bookings` is stored as a `private` mapping and read via `getBooking(uint256 bookingId)` (returning `Booking memory`) rather than an auto-generated public getter, avoiding Solidity ABI tuple `Stack too deep` compilation limits on the 15-field `Booking` struct.

1. **`Created`**
   - **Trigger:** `createBooking(address provider, uint256 amount, uint64 serviceStartTime, uint64 serviceEndTime, uint64 cancellationCutoffTime, bytes32 termsHash)` called by `tourist`.
   - **Preconditions:** `provider != address(0)`, `provider != msg.sender`, `amount > 0`, `serviceStartTime > block.timestamp`, `serviceEndTime > serviceStartTime`, `cancellationCutoffTime <= serviceStartTime`.
   - **Reasoning:** Establishing `cancellationCutoffTime` and `termsHash` at creation ensures both parties agree on cancellation rules *before* acceptance and funding.

2. **`Accepted`**
   - **Trigger:** `acceptBooking(uint256 bookingId)` called by `provider`.
   - **Preconditions:** `status == Created`. Records `acceptedAt = uint64(block.timestamp)` and `paymentDeadline = acceptedAt + 15 minutes`.
   - **Reasoning:** Prevents a tourist from locking a provider into an obligation indefinitely, and starts the strict 15-minute payment clock.

3. **`Funded`**
   - **Trigger:** `fundBooking(uint256 bookingId)` called by `tourist` with `payable` AVAX.
   - **Preconditions:** `status == Accepted`, `block.timestamp <= paymentDeadline`, `msg.value == booking.amount`.
   - **Effect:** Locks `amount` AVAX in the contract; all booking and cancellation terms (`tourist`, `provider`, `amount`, `serviceStartTime`, `serviceEndTime`, `cancellationCutoffTime`, `termsHash`) become **strictly immutable**.

4. **`InService`**
   - **Trigger:** `startService(uint256 bookingId)` called by `provider` (or `tourist` confirmation of check-in if desired; MVP: `provider` triggers at or after `serviceStartTime - checkInBuffer`, e.g., `serviceStartTime`).
   - **Preconditions:** `status == Funded`, `block.timestamp >= serviceStartTime`.
   - **Reasoning:** Explicitly separates pre-service (where cancellation/refund rules apply) from active service (where disputes are required to resolve disagreements).

5. **`Completed` → `Released`**
   - **Trigger:** `confirmCompletion(uint256 bookingId)` called by `tourist` and `provider` (in either order).
   - **Preconditions:** `status == InService` (or `Funded` if service started without explicit `startService`? No — requiring `InService` enforces the linear lifecycle).
   - **Effect:** Sets `touristConfirmed = true` or `providerConfirmed = true`. When **both** flags are `true`, state transitions to `Completed` and immediately executes settlement to `Released` (crediting `provider` via safe pull/push settlement).
   - **Reasoning:** Dual confirmation ensures neither party can unilaterally declare success. Auto-settling on the second confirmation eliminates an extra transaction for the user while still emitting both `BookingCompleted` and `FundsReleased` events.

---

## 3. Dispute Lifecycle

```text
Funded / InService ──► Disputed ──► Arbitration ──► Released (to Provider)
                                                └──► Refunded (to Tourist)
```

1. **`Disputed`**
   - **Trigger:** `openDispute(uint256 bookingId, bytes32 reasonHash)` called by either `tourist` or `provider`.
   - **Preconditions:** `status == Funded || status == InService` (and `!settled`).
   - **Effect:** Halts normal completion/cancellation. Records `disputedBy`, `disputedAt`, and `reasonHash`.

2. **`Arbitration`**
   - **Trigger:** Can occur automatically inside `openDispute` (if deterministic/MVP pool selection is used) or via a two-step callback `assignArbitrators(...)` (if using asynchronous Chainlink VRF).
   - **Effect:** Assigns exactly **3 distinct arbitrators** from `arbitratorPool` (none of whom may be `booking.tourist` or `booking.provider`).

3. **`Released` or `Refunded`**
   - **Trigger:** `castVote(uint256 disputeId, VoteChoice vote)` where `VoteChoice` is `ReleaseToProvider` or `RefundToTourist`.
   - **Effect:** Once **2 votes** match the same `VoteChoice`, the dispute resolves immediately:
     - `ReleaseToProvider` → transitions booking to `Released`, settles `amount` to `provider`.
     - `RefundToTourist` → transitions booking to `Refunded`, settles `amount` to `tourist`.

**Reasoning:**  
Separating `Disputed` and `Arbitration` in the state machine cleanly supports both synchronous MVP assignment and asynchronous VRF fulfillment without rewriting core settlement logic.

---

## 4. Escrow & Safe Fund Handling

- **Currency:** Native `AVAX` on Avalanche Fuji Testnet (`msg.value`). No ERC-20 or custom token is used.
- **Exact Funding:** `fundBooking` requires `msg.value == booking.amount` (no under/over-payment).
- **Balance Accounting:** Contract tracks `totalEscrowed` or per-booking `amount` + `pendingWithdrawals[address]` so one booking's settlement can never touch another booking's funds.
- **Safe Transfer Pattern (Pull-over-Push Fallback):**
  - Never use `.transfer()` or `.send()` (2300 gas limit can fail for smart contract wallets).
  - Use `(bool ok, ) = payable(recipient).call{value: amount}("")`.
  - If the direct `.call` fails (e.g., recipient is a contract that reverts on receive), credit `pendingWithdrawals[recipient] += amount` and emit `WithdrawalCredited`, allowing the recipient to call `withdraw()` later.
  - **Reasoning:** Prevents a malicious or broken recipient contract from grieving or DoS-ing state transitions (such as a 2-of-3 arbitration vote).

---

## 5. Completion Verification

- Both `tourist` and `provider` must call `confirmCompletion(uint256 bookingId)`.
- Contract maintains two booleans per booking: `providerConfirmed` and `touristConfirmed`.
- Calling `confirmCompletion` twice by the same party reverts (`AlreadyConfirmed`).
- Only when `providerConfirmed && touristConfirmed` are both true does the contract transition `InService → Completed → Released`.

**Reasoning:**  
Requiring mutual confirmation prevents a provider from draining escrow without tourist sign-off and prevents a tourist from silently withholding confirmation without triggering a visible dispute or timeout path.

---

## 6. Disputes & 2-of-3 Majority Voting

- **Panel Size:** Exactly 3 distinct arbitrators assigned per dispute (`address[3] arbitrators`).
- **Conflict-of-Interest Guard:** Enforced on-chain during selection and voting:
  - `arbitrator != booking.tourist`
  - `arbitrator != booking.provider`
  - `arbitrator` must be one of the 3 assigned addresses for that dispute.
- **Single Vote Rule:** `mapping(uint256 => mapping(address => bool)) hasVoted` prevents double voting.
- **Majority Resolution:**
  - `releaseVotes` and `refundVotes` counters.
  - As soon as `releaseVotes == 2`, settle to `provider` (`Released`) and mark `settled = true`.
  - As soon as `refundVotes == 2`, settle to `tourist` (`Refunded`) and mark `settled = true`.
  - The 3rd arbitrator does not need to vote once 2-of-3 is reached (reduces gas and latency).
- **Explicit Voting Deadline & Maximum Rounds:**
  - Each arbitration round has an explicit voting deadline: `votingDeadline = uint64(block.timestamp) + 7 days` (`ARBITRATION_VOTING_WINDOW = 7 days`).
  - Maximum arbitration rounds: `MAX_ARBITRATION_ROUNDS = 3` (1 initial round + up to 2 replacement rounds).
- **Handling Arbitrator Inactivity (`< 2` votes before `votingDeadline`):**
  - If `block.timestamp > votingDeadline` and neither `releaseVotes == 2` nor `refundVotes == 2`:
    - **No automatic payout** is ever triggered (neither automatic refund to the tourist nor automatic release to the provider).
    - If `round < MAX_ARBITRATION_ROUNDS`, either `tourist` or `provider` may call `replaceInactiveArbitrators(uint256 bookingId)` to advance `round += 1`, clear prior round votes, permanently exclude arbitrators who failed to vote in any prior round of that dispute, and assign a new panel of 3 distinct eligible arbitrators, resetting `votingDeadline = uint64(block.timestamp) + 7 days`. If fewer than 3 fresh eligible arbitrators remain in `arbitratorPool`, the call reverts (`InsufficientArbitrators`) rather than silently reselecting inactive arbitrators; recovery in this small-pool case depends on the `owner` (Pool Curator) adding fresh eligible arbitrators via `addArbitrator()`, after which `replaceInactiveArbitrators` can be retried.
    - **Replacement Randomness Distinction:** In **production**, replacement triggers a fresh **Chainlink VRF v2.5** request (`Disputed → Arbitration` upon `fulfillRandomWords`). In the **demo-only MVP fallback**, replacement advances the deterministic rotating cursor over `arbitratorPool`—this is explicitly **not** secure randomness and is predictable/gameable.
- **Fallback After `MAX_ARBITRATION_ROUNDS` Exhaustion (Deadlock):**
  - If Round 3 also expires with `< 2` matching votes, the dispute enters a **`Deadlocked`** state (no further automatic rounds).
  - **Safest Available Fallback — Mutual Settlement Only:** Neither `tourist`, `provider`, nor the `owner` (Pool Curator) can unilaterally withdraw, seize, or redirect the disputed funds. Instead, `tourist` and `provider` may resolve the deadlock **only by mutual consent** via a two-step on-chain settlement (`proposeDeadlockSettlement(bookingId, touristAmount, providerAmount)` where `touristAmount + providerAmount == booking.amount`, followed by `acceptDeadlockSettlement(bookingId, expectedTouristAmount, expectedProviderAmount)` from the counterparty, transitioning to `DeadlockSettled`).
  - **Explicit Limitation:** If all 3 rounds of arbitrators fail to reach a 2-of-3 majority **and** the `tourist` and `provider` refuse to agree on a mutual deadlock settlement, the funds remain locked in escrow. This is an intentional safety tradeoff: an automatic refund or automatic provider release on arbitrator inactivity would incentivize whichever party benefits from the default to bribe or stall arbitrators into silence.

---

## 7. Arbitrator Selection & Randomness

### Secure Randomness Requirements
For arbitrator selection to be manipulation-resistant, randomness must be:
1. **Unpredictable:** Neither tourist, provider, nor arbitrators can know the selected panel before the dispute is opened.
2. **Unbiasable:** No party (including block proposers/validators) can influence the outcome by withholding or reordering transactions.
3. **Verifiable:** Any observer can verify on-chain that the selection followed the protocol.

### Why `block.timestamp` and `blockhash` Are Rejected
- `block.timestamp` and `blockhash` are **not** secure sources of randomness. Validators/block producers can manipulate timestamps within protocol bounds or selectively withhold blocks, and `blockhash` is predictable or returns `0` for blocks older than 256 blocks. They must **never** be used as a security-critical RNG.

### Preferred Secure Randomness Solution (Post-MVP / Production)
- **Chainlink VRF v2.5 on Avalanche Fuji (`VRFCoordinatorV2_5`):**
  - **Architecture:** Separated from the core synchronous MVP flow. When `openDispute` is called, the contract transitions to `Disputed` and submits a VRF randomness request. When the Chainlink oracle calls `fulfillRandomWords`, the contract uses the verified random word to select 3 distinct eligible arbitrators from `arbitratorPool` (excluding `tourist` and `provider`) and transitions to `Arbitration`.
  - **Integration Requirements:**
    1. A funded Chainlink VRF v2.5 subscription on Avalanche Fuji (LINK/AVAX balance) with `SafarTrustEscrow` added as a consumer.
    2. Configuration of `vrfCoordinator`, `keyHash` (gas lane), `subscriptionId`, `callbackGasLimit`, and `requestConfirmations`.
    3. A minimum `arbitratorPool` size of `>= 5` active addresses so 3 distinct eligible arbitrators remain even if both `tourist` and `provider` are in the pool.
    4. Asynchronous handling in the frontend/backend (`Disputed` waiting for VRF fulfillment before `Arbitration` begins).

### Demo-Only MVP Fallback (Not Secure Randomness)
- **Rotating Cursor / Deterministic Index Selection:** For the Hackathon MVP, `openDispute` can immediately select 3 distinct eligible arbitrators from `arbitratorPool` using a rotating cursor index, without external VRF calls.
- **Explicit Disclosure:** Deterministic or rotating selection is **NOT** secure randomness. It is predictable and potentially gameable by participants who inspect on-chain state. It is included strictly as a **demo-only fallback** to keep the end-to-end MVP flow self-contained without requiring a live VRF subscription.

---

## 8. Cancellation, Expiry & Silence/Disagreement Handling

| Scenario | Rule | Outcome |
| :--- | :--- | :--- |
| **Pre-acceptance cancellation** | `tourist` calls `cancelBooking` while `Created`, or `provider` calls `declineBooking`. | `Cancelled` (no funds locked). |
| **15-minute unpaid expiry** | If `status == Accepted` and `block.timestamp > paymentDeadline` (`acceptedAt + 15 minutes`), anyone can call `expireUnpaidBooking`. | `Expired`; booking cannot be funded afterward. |
| **Pre-service cancellation (Funded)** | Cancellation terms (`cancellationCutoffTime` and `termsHash`) are established at `createBooking` and **cannot be changed after `Funded`**. If `provider` cancels while `Funded`, `tourist` receives a full `Refunded` settlement. If `tourist` cancels while `Funded` and `block.timestamp <= cancellationCutoffTime`, `tourist` receives a full `Refunded` settlement. After `cancellationCutoffTime`, unilateral tourist cancellation is blocked (requires provider consent or `openDispute`). | `Cancelled` → `Refunded` (if eligible) or `Disputed`. |
| **Suspected provider no-show after `Funded`** | A timeout alone (such as 2 hours past `serviceStartTime`) **does not** automatically prove provider absence or authorize a refund. If `serviceStartTime` has passed and `startService` has not been confirmed, the provider may still voluntarily cancel for an uncontested `Refunded` settlement; otherwise, the tourist must call `openDispute` (`reasonHash` pointing to evidence). | Moves to `Disputed` → `Arbitration` (2-of-3 panel evaluates evidence and decides `RefundToTourist` or `ReleaseToProvider`). |
| **Silence during `InService` (one party confirms, other is silent)** | If one party confirms completion and the other neither confirms nor disputes within a `confirmationWindow` (e.g., `48 hours` after `serviceEndTime`), the confirming party (or either party) can escalate to `Disputed` (`openDispute`). | Moves to `Arbitration` rather than auto-releasing or locking funds forever. |
| **Disagreement** | Either party calls `openDispute` during `Funded` or `InService`. | Moves to `Disputed` → `Arbitration` (2-of-3 vote). |
| **Arbitrator silence** | Each round has a `7 days` `votingDeadline` (`MAX_ARBITRATION_ROUNDS = 3`). If `< 2` matching votes are cast before `votingDeadline`, `tourist` or `provider` triggers a replacement round (new VRF request in production; rotating cursor in demo-only MVP). After Round 3 expires without 2-of-3 majority, the dispute becomes `Deadlocked`. | **No automatic payout.** `Deadlocked` funds can only be settled by mutual `tourist` + `provider` two-step agreement; otherwise funds remain locked (see Sections 6 & 11). |

**Reasoning:**  
Never auto-releasing funds on tourist silence prevents a provider from benefiting if a tourist loses connectivity after a failed service; escalating to `Disputed` preserves fairness. Similarly, requiring a `Disputed` → `Arbitration` process for suspected provider no-shows prevents a tourist from abusing a fixed timeout to claim a free refund when a service actually occurred off-chain or experienced a minor delay.

---

## 9. Reviews

- **Strict Eligibility:** Only `msg.sender == booking.tourist` may submit a review, and **only** when:
  - `booking.status == BookingStatus.Released`, **AND**
  - `booking.providerConfirmed == true && booking.touristConfirmed == true` (mutually confirmed completion).
- **Dispute Exclusion:** Dispute-resolved bookings (`status == Refunded`, or `status == Released` settled via a 2-of-3 arbitration vote where `!providerConfirmed || !touristConfirmed`) **do not** count as mutually completed bookings and are **not eligible** for a review.
- **One Review Per Booking:** Enforced via `bool hasReviewed` on the `Booking` struct.
- **Data Stored:** `uint8 rating` (`1 <= rating <= 5`) and `bytes32 reviewHash` (off-chain IPFS/JSON comment hash) emitted in `ReviewSubmitted(bookingId, tourist, provider, rating, reviewHash)` and optionally stored in a minimal `Review` struct.

**Reasoning:**  
Tying reviews strictly to mutually confirmed `Released` bookings guarantees every on-chain review corresponds to an uncontested, completed service, while preventing retaliatory or contested dispute outcomes from distorting ratings.

---

## 10. Security Architecture

1. **Reentrancy Protection:** Inherit OpenZeppelin `ReentrancyGuard` (`nonReentrant` on all state-changing external functions that accept or transfer AVAX: `fundBooking`, `confirmCompletion`, `castVote`, `cancelBooking`, `withdraw`).
2. **Checks-Effects-Interactions (CEI):** Update `status`, `settled = true`, and balances **before** any external `.call{value: ...}("")`.
3. **Access Control:** Explicit `require` / custom error checks (`OnlyTourist`, `OnlyProvider`, `OnlyAssignedArbitrator`, `OnlyOwner`) on every privileged function.
4. **Immutable Funded Terms:** Once `status == Funded`, `tourist`, `provider`, `amount`, `serviceStartTime`, `serviceEndTime`, `cancellationCutoffTime`, and `termsHash` are never mutated.
5. **Double-Settlement Prevention:** Every settlement path checks `!booking.settled` and sets `booking.settled = true` + terminal status (`Released` or `Refunded`) before transferring funds.
6. **Safe Fund Handling:** Uses `.call{value: amount}("")` with a `pendingWithdrawals` pull-payment fallback so a reverting recipient cannot block settlement.

---

## 11. Unresolved Risks & Decentralization Honesty Check

### Features That Cannot Honestly Be Called Decentralized (MVP)
1. **Arbitrator Pool Curation (`Ownable`):** A single deployer/owner has **centralized control over arbitrator eligibility** (who enters or leaves `arbitratorPool`). Even though the owner cannot access escrow funds or override dispute settlements, controlling the pool allows an untrusted owner to curate biased or colluding arbitrators.
2. **Demo-Only MVP Arbitrator Selection:** The rotating/deterministic fallback selection used when Chainlink VRF v2.5 is not active is predictable and gameable, not decentralized or manipulation-resistant. Even with Chainlink VRF v2.5 active, the underlying `arbitratorPool` remains centrally curated by `owner`.
3. **Off-Chain Terms & Evidence (`termsHash`, `reasonHash`, `reviewHash`):** The contract verifies hashes, not truth. Availability and pinning of off-chain metadata (IPFS/backend) remain off-chain dependencies.

### Unresolved Risks in Hackathon MVP
1. **Permanent Lock on Total Deadlock:** If all 3 arbitration rounds (`MAX_ARBITRATION_ROUNDS = 3`, `7 days` each) fail to reach a 2-of-3 majority **and** the `tourist` and `provider` refuse to agree to a mutual `Deadlocked` settlement, escrowed AVAX remains permanently locked in the contract. Neither party nor the `owner` (Pool Curator) can unilaterally withdraw or redirect it.
2. **Arbitrator Bribery / Collusion:** Without economic staking and slashing, arbitrators have no on-chain financial penalty for inactivity or dishonest voting.
3. **No Dispute Fee / Anti-Spam:** In a zero-fee MVP, a malicious party can open a frivolous dispute to delay settlement at no cost beyond gas.
4. **Off-Chain Evidence Verification:** Because `startService` and no-show disputes rely on off-chain evidence (`reasonHash`), arbitrators must evaluate off-chain proof honestly.
