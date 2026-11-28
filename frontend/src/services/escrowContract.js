import { ethers } from 'ethers';
import SafarTrustArtifact from '../contracts/abi/SafarTrustEscrow.json' with { type: 'json' };
import {
  FUJI_CHAIN_ID,
  FUJI_NETWORK_PARAMS,
  SAFAR_TRUST_CONTRACT_ADDRESS,
} from '../contracts/config.js';

export const ESCROW_ABI = SafarTrustArtifact.abi || SafarTrustArtifact;
export const escrowInterface = new ethers.Interface(ESCROW_ABI);

export const BOOKING_STATUS_NAMES = [
  'Created',
  'Accepted',
  'Funded',
  'InService',
  'Completed',
  'Released',
  'Cancelled',
  'Expired',
  'Disputed',
  'Arbitration',
  'Refunded',
  'Deadlocked',
  'DeadlockSettled',
];

export const TX_STATES = {
  IDLE: 'idle',
  AWAITING_WALLET: 'awaiting_wallet',
  SUBMITTED: 'submitted',
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  FAILED: 'failed',
};

const CUSTOM_ERROR_MESSAGES = {
  InvalidAddress: 'Invalid provider or wallet address.',
  InvalidAmount: 'Booking amount must be greater than 0 and match the escrow amount.',
  InvalidTimestamps:
    'Service start must be in the future, end must be after start, and cancellation cutoff must be on or before start.',
  InvalidStatus: 'Booking is not in the required on-chain status for this action.',
  OnlyTourist: 'Only the booking tourist wallet may perform this action.',
  OnlyProvider: 'Only the booking provider wallet may perform this action.',
  OnlyParticipant: 'Only the tourist or provider may perform this action.',
  PaymentWindowExpired: 'The 15-minute payment window has expired.',
  PaymentWindowStillOpen: 'The payment window is still open.',
  ServiceNotStartedYet: 'Service start time has not been reached yet.',
  ServiceWindowEnded: 'Service window has already ended.',
  CancellationCutoffPassed: 'Cancellation cutoff time has already passed.',
  AlreadyConfirmed: 'Completion has already been confirmed by this party.',
  AlreadySettled: 'This booking has already been settled.',
  InsufficientArbitrators:
    'Insufficient eligible arbitrators in the pool to assign a 3-arbitrator panel.',
  MinArbitratorPoolReached: 'Minimum arbitrator pool size (5) reached.',
  OnlyAssignedArbitrator: 'Only an arbitrator assigned to this dispute panel may vote.',
  ArbitratorConflictOfInterest:
    'Booking participants cannot vote on their own dispute.',
  AlreadyVoted: 'You have already cast a vote in this arbitration round.',
  InvalidVote: 'Vote must be ReleaseToProvider or RefundToTourist.',
  VotingWindowClosed: 'The 7-day voting window for this round has closed.',
  VotingWindowStillOpen: 'The 7-day voting window is still open.',
  InvalidDeadlockSplit:
    'Tourist and provider split amounts must sum exactly to the escrow amount.',
  NoActiveProposal: 'There is no active deadlock settlement proposal.',
  ProposalMismatch: 'Accepted amounts do not match the active proposal.',
  CannotAcceptOwnProposal: 'You cannot accept your own deadlock settlement proposal.',
  NotEligibleForReview:
    'Only normally completed and Released bookings (with dual confirmation) are eligible for review.',
  AlreadyReviewed: 'A review has already been submitted on-chain for this booking.',
  InvalidRating: 'Rating must be an integer between 1 and 5.',
  ArbitratorAlreadyExists: 'This wallet address is already in the arbitrator pool.',
  ArbitratorNotFound: 'This wallet address is not in the arbitrator pool.',
  NothingToWithdraw: 'There are no pending withdrawals for this wallet.',
  TransferFailed: 'Native AVAX transfer failed.',
};

export const VOTE_CHOICES = {
  ReleaseToProvider: 1,
  RefundToTourist: 2,
};

export class ContractActionError extends Error {
  constructor(message, { code = 'CONTRACT_ERROR', customErrorName = null, cause = null } = {}) {
    super(message);
    this.name = 'ContractActionError';
    this.code = code;
    this.customErrorName = customErrorName;
    this.cause = cause;
  }
}

export function decodeContractError(err) {
  if (err instanceof ContractActionError) {
    return err;
  }

  if (err?.code === 4001 || err?.code === 'ACTION_REJECTED') {
    return new ContractActionError('Transaction request was rejected in MetaMask.', {
      code: 'USER_REJECTED',
      cause: err,
    });
  }

  const rawMessage = String(err?.shortMessage || err?.message || '');
  if (
    err?.code === 'INSUFFICIENT_FUNDS' ||
    /insufficient funds/i.test(rawMessage)
  ) {
    return new ContractActionError(
      'Insufficient AVAX balance to cover the transaction amount and gas fees.',
      { code: 'INSUFFICIENT_FUNDS', cause: err }
    );
  }

  const revertData =
    err?.data ||
    err?.info?.error?.data ||
    err?.error?.data ||
    null;

  if (typeof revertData === 'string' && revertData.startsWith('0x') && revertData.length >= 10) {
    try {
      const decoded = escrowInterface.parseError(revertData);
      if (decoded?.name) {
        const friendly =
          CUSTOM_ERROR_MESSAGES[decoded.name] ||
          `Contract reverted with ${decoded.name}.`;
        return new ContractActionError(friendly, {
          code: 'CONTRACT_REVERTED',
          customErrorName: decoded.name,
          cause: err,
        });
      }
    } catch {
      // Fall through to generic revert handling
    }
  }

  if (err?.code === 'CALL_EXCEPTION' || /reverted/i.test(rawMessage)) {
    return new ContractActionError(
      err?.reason || 'Transaction reverted on Avalanche Fuji.',
      { code: 'CONTRACT_REVERTED', cause: err }
    );
  }

  if (
    err?.code === 'NETWORK_ERROR' ||
    err?.code === 'SERVER_ERROR' ||
    err?.code === 'TIMEOUT'
  ) {
    return new ContractActionError(
      'Unable to communicate with Avalanche Fuji RPC. Please try again.',
      { code: 'RPC_FAILURE', cause: err }
    );
  }

  return new ContractActionError(
    rawMessage || 'Blockchain transaction failed.',
    { code: 'CONTRACT_ERROR', cause: err }
  );
}

export function getReadOnlyProvider() {
  return new ethers.JsonRpcProvider(FUJI_NETWORK_PARAMS.rpcUrls[0]);
}

export function getReadOnlyEscrowContract(provider = getReadOnlyProvider()) {
  if (!ethers.isAddress(SAFAR_TRUST_CONTRACT_ADDRESS)) {
    throw new ContractActionError('Escrow contract address is not configured.', {
      code: 'INVALID_CONTRACT_ADDRESS',
    });
  }
  return new ethers.Contract(SAFAR_TRUST_CONTRACT_ADDRESS, ESCROW_ABI, provider);
}

export async function getSignerEscrowContract({ signer, chainId }) {
  if (!signer) {
    throw new ContractActionError('Connect your MetaMask wallet to continue.', {
      code: 'WALLET_NOT_CONNECTED',
    });
  }

  let activeChainId = chainId;
  if (activeChainId === null || activeChainId === undefined) {
    const net = await signer.provider?.getNetwork?.();
    activeChainId = net ? Number(net.chainId) : null;
  }

  if (Number(activeChainId) !== FUJI_CHAIN_ID) {
    throw new ContractActionError(
      `Wrong network. Please switch MetaMask to Avalanche Fuji (Chain ID ${FUJI_CHAIN_ID}).`,
      { code: 'WRONG_NETWORK' }
    );
  }

  if (!ethers.isAddress(SAFAR_TRUST_CONTRACT_ADDRESS)) {
    throw new ContractActionError('Escrow contract address is invalid.', {
      code: 'INVALID_CONTRACT_ADDRESS',
    });
  }

  return new ethers.Contract(SAFAR_TRUST_CONTRACT_ADDRESS, ESCROW_ABI, signer);
}

export function parseAvaxToWei(avaxInput) {
  const raw = String(avaxInput ?? '').trim();
  if (!raw) {
    throw new ContractActionError('AVAX amount is required.', {
      code: 'INVALID_AMOUNT',
    });
  }
  let wei;
  try {
    wei = ethers.parseEther(raw);
  } catch {
    throw new ContractActionError('Enter a valid AVAX amount (e.g., 1.5).', {
      code: 'INVALID_AMOUNT',
    });
  }
  if (wei <= 0n) {
    throw new ContractActionError('AVAX amount must be greater than 0.', {
      code: 'INVALID_AMOUNT',
    });
  }
  return wei.toString();
}

async function executeContractWrite({ signer, chainId, invoke, onStateChange }) {
  const notify = (state, extra = {}) => {
    if (typeof onStateChange === 'function') {
      onStateChange({ state, ...extra });
    }
  };

  try {
    const contract = await getSignerEscrowContract({ signer, chainId });
    notify(TX_STATES.AWAITING_WALLET);

    const tx = await invoke(contract);
    notify(TX_STATES.SUBMITTED, { txHash: tx.hash });
    notify(TX_STATES.PENDING, { txHash: tx.hash });

    const receipt = await tx.wait();
    if (!receipt || Number(receipt.status) !== 1) {
      throw new ContractActionError('Transaction reverted on Avalanche Fuji.', {
        code: 'CONTRACT_REVERTED',
      });
    }

    notify(TX_STATES.CONFIRMED, { txHash: tx.hash, receipt });
    return { txHash: tx.hash, receipt };
  } catch (err) {
    const decoded = decodeContractError(err);
    notify(TX_STATES.FAILED, { error: decoded });
    throw decoded;
  }
}

export async function getBooking(bookingId, { contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  const b = await client.getBooking(BigInt(bookingId));
  const statusIndex = Number(b.status);
  return {
    id: String(b.id),
    tourist: String(b.tourist),
    provider: String(b.provider),
    amountWei: String(b.amount),
    amountAvax: ethers.formatEther(b.amount),
    serviceStartTime: Number(b.serviceStartTime),
    serviceEndTime: Number(b.serviceEndTime),
    cancellationCutoffTime: Number(b.cancellationCutoffTime),
    acceptedAt: Number(b.acceptedAt),
    paymentDeadline: Number(b.paymentDeadline),
    termsHash: String(b.termsHash),
    statusIndex,
    status: BOOKING_STATUS_NAMES[statusIndex] || 'Unknown',
    providerConfirmed: Boolean(b.providerConfirmed),
    touristConfirmed: Boolean(b.touristConfirmed),
    settled: Boolean(b.settled),
    hasReviewed: Boolean(b.hasReviewed),
  };
}

export async function createBooking({
  signer,
  chainId,
  provider,
  amountWei,
  serviceStartTime,
  serviceEndTime,
  cancellationCutoffTime,
  termsHash,
  onStateChange,
}) {
  if (!ethers.isAddress(provider)) {
    throw new ContractActionError('Invalid provider wallet address.', {
      code: 'INVALID_ADDRESS',
    });
  }
  const wei = BigInt(amountWei);
  if (wei <= 0n) {
    throw new ContractActionError('Booking amount must be greater than 0.', {
      code: 'INVALID_AMOUNT',
    });
  }

  const result = await executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) =>
      contract.createBooking(
        ethers.getAddress(provider),
        wei,
        BigInt(serviceStartTime),
        BigInt(serviceEndTime),
        BigInt(cancellationCutoffTime),
        termsHash
      ),
  });

  let onChainBookingId = null;
  for (const log of result.receipt.logs || []) {
    if (
      log?.address &&
      log.address.toLowerCase() === SAFAR_TRUST_CONTRACT_ADDRESS.toLowerCase()
    ) {
      try {
        const parsed = escrowInterface.parseLog({
          topics: log.topics,
          data: log.data,
        });
        if (parsed?.name === 'BookingCreated') {
          onChainBookingId = String(parsed.args.bookingId);
          break;
        }
      } catch {
        // Ignore unrelated logs
      }
    }
  }

  return {
    ...result,
    onChainBookingId,
  };
}

export async function acceptBooking({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.acceptBooking(BigInt(bookingId)),
  });
}

export async function fundBooking({
  signer,
  chainId,
  bookingId,
  amountWei,
  onStateChange,
}) {
  const wei = BigInt(amountWei);
  if (wei <= 0n) {
    throw new ContractActionError('Funding amount must be greater than 0.', {
      code: 'INVALID_AMOUNT',
    });
  }
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.fundBooking(BigInt(bookingId), { value: wei }),
  });
}

export const MIN_ARBITRATOR_POOL_SIZE = 5;

export async function getContractOwner({ contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  return ethers.getAddress(await client.owner());
}

export async function checkIsArbitrator(address, { contract } = {}) {
  if (!ethers.isAddress(address)) {
    throw new ContractActionError('Invalid Ethereum wallet address.', {
      code: 'INVALID_ADDRESS',
    });
  }
  const client = contract || getReadOnlyEscrowContract();
  return Boolean(await client.isArbitrator(ethers.getAddress(address)));
}

export async function getArbitratorPool({ contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  const list = await client.getArbitratorPool();
  return Array.from(list || []).map((a) => ethers.getAddress(a));
}

export async function addArbitrator({
  signer,
  chainId,
  arbitratorAddress,
  onStateChange,
  contractOverride,
}) {
  if (!ethers.isAddress(arbitratorAddress)) {
    throw new ContractActionError('Enter a valid Ethereum wallet address (0x...).', {
      code: 'INVALID_ADDRESS',
    });
  }
  const checksumArb = ethers.getAddress(arbitratorAddress);

  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: async (contract) => {
      const target = contractOverride || contract;
      const [callerAddr, ownerAddr] = await Promise.all([
        signer.getAddress(),
        target.owner(),
      ]);
      if (callerAddr.toLowerCase() !== String(ownerAddr).toLowerCase()) {
        throw new ContractActionError(
          'Only the deployed contract owner (curator) may add arbitrators.',
          { code: 'NOT_CONTRACT_OWNER' }
        );
      }
      return target.addArbitrator(checksumArb);
    },
  });
}

export async function removeArbitrator({
  signer,
  chainId,
  arbitratorAddress,
  currentPoolSize,
  onStateChange,
  contractOverride,
}) {
  if (!ethers.isAddress(arbitratorAddress)) {
    throw new ContractActionError('Invalid Ethereum wallet address.', {
      code: 'INVALID_ADDRESS',
    });
  }
  if (
    currentPoolSize !== undefined &&
    Number(currentPoolSize) <= MIN_ARBITRATOR_POOL_SIZE
  ) {
    throw new ContractActionError(
      `Cannot remove arbitrator: minimum pool size of ${MIN_ARBITRATOR_POOL_SIZE} is required.`,
      { code: 'MIN_POOL_SIZE_REACHED' }
    );
  }
  const checksumArb = ethers.getAddress(arbitratorAddress);

  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: async (contract) => {
      const target = contractOverride || contract;
      const [callerAddr, ownerAddr, pool] = await Promise.all([
        signer.getAddress(),
        target.owner(),
        target.getArbitratorPool(),
      ]);
      if (callerAddr.toLowerCase() !== String(ownerAddr).toLowerCase()) {
        throw new ContractActionError(
          'Only the deployed contract owner (curator) may remove arbitrators.',
          { code: 'NOT_CONTRACT_OWNER' }
        );
      }
      if (pool.length <= MIN_ARBITRATOR_POOL_SIZE) {
        throw new ContractActionError(
          `Cannot remove arbitrator: minimum pool size of ${MIN_ARBITRATOR_POOL_SIZE} is required.`,
          { code: 'MIN_POOL_SIZE_REACHED' }
        );
      }
      return target.removeArbitrator(checksumArb);
    },
  });
}

export async function pendingWithdrawals(address, { contract } = {}) {
  if (!ethers.isAddress(address)) {
    throw new ContractActionError('Invalid wallet address.', {
      code: 'INVALID_ADDRESS',
    });
  }
  const client = contract || getReadOnlyEscrowContract();
  const wei = await client.pendingWithdrawals(ethers.getAddress(address));
  return {
    amountWei: String(wei),
    amountAvax: ethers.formatEther(wei),
  };
}

export async function withdraw({ signer, chainId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.withdraw(),
  });
}

export async function startService({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.startService(BigInt(bookingId)),
  });
}

export async function confirmCompletion({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.confirmCompletion(BigInt(bookingId)),
  });
}

export async function cancelBooking({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.cancelBooking(BigInt(bookingId)),
  });
}

export async function declineBooking({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.declineBooking(BigInt(bookingId)),
  });
}

export async function expireUnpaidBooking({ signer, chainId, bookingId, onStateChange }) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.expireUnpaidBooking(BigInt(bookingId)),
  });
}

export async function getDispute(bookingId, { contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  const d = await client.getDispute(BigInt(bookingId));
  return {
    bookingId: String(d.bookingId),
    openedBy: String(d.openedBy),
    openedAt: Number(d.openedAt),
    votingDeadline: Number(d.votingDeadline),
    reasonHash: String(d.reasonHash),
    round: Number(d.round),
    releaseVotes: Number(d.releaseVotes),
    refundVotes: Number(d.refundVotes),
    arbitrators: Array.from(d.arbitrators || []).map((a) => String(a)),
  };
}

export async function getDeadlockProposal(bookingId, { contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  const p = await client.deadlockProposals(BigInt(bookingId));
  return {
    proposer: String(p.proposer),
    touristAmountWei: String(p.touristAmount),
    providerAmountWei: String(p.providerAmount),
    active: Boolean(p.active),
  };
}

export async function hasArbitratorVoted(bookingId, round, arbitrator, { contract } = {}) {
  if (!ethers.isAddress(arbitrator)) return false;
  const client = contract || getReadOnlyEscrowContract();
  return Boolean(
    await client.hasVoted(BigInt(bookingId), Number(round), ethers.getAddress(arbitrator))
  );
}

export async function openDispute({
  signer,
  chainId,
  bookingId,
  reasonHash,
  onStateChange,
}) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.openDispute(BigInt(bookingId), reasonHash),
  });
}

export async function castVote({
  signer,
  chainId,
  bookingId,
  voteChoice,
  onStateChange,
}) {
  const numericVote =
    typeof voteChoice === 'string' ? VOTE_CHOICES[voteChoice] : Number(voteChoice);
  if (numericVote !== 1 && numericVote !== 2) {
    throw new ContractActionError(
      'Vote must be ReleaseToProvider or RefundToTourist.',
      { code: 'INVALID_VOTE' }
    );
  }
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.castVote(BigInt(bookingId), numericVote),
  });
}

export async function replaceInactiveArbitrators({
  signer,
  chainId,
  bookingId,
  onStateChange,
}) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) => contract.replaceInactiveArbitrators(BigInt(bookingId)),
  });
}

export async function proposeDeadlockSettlement({
  signer,
  chainId,
  bookingId,
  touristAmountWei,
  providerAmountWei,
  expectedTotalWei,
  onStateChange,
}) {
  const tWei = BigInt(touristAmountWei);
  const pWei = BigInt(providerAmountWei);
  if (tWei < 0n || pWei < 0n) {
    throw new ContractActionError('Split amounts cannot be negative.', {
      code: 'INVALID_DEADLOCK_SPLIT',
    });
  }
  if (expectedTotalWei !== undefined && tWei + pWei !== BigInt(expectedTotalWei)) {
    throw new ContractActionError(
      'Tourist and provider amounts must sum exactly to the escrow amount.',
      { code: 'INVALID_DEADLOCK_SPLIT' }
    );
  }
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) =>
      contract.proposeDeadlockSettlement(BigInt(bookingId), tWei, pWei),
  });
}

export async function acceptDeadlockSettlement({
  signer,
  chainId,
  bookingId,
  expectedTouristAmountWei,
  expectedProviderAmountWei,
  onStateChange,
}) {
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) =>
      contract.acceptDeadlockSettlement(
        BigInt(bookingId),
        BigInt(expectedTouristAmountWei),
        BigInt(expectedProviderAmountWei)
      ),
  });
}

export async function getReview(bookingId, { contract } = {}) {
  const client = contract || getReadOnlyEscrowContract();
  const r = await client.reviews(BigInt(bookingId));
  return {
    tourist: String(r.tourist),
    provider: String(r.provider),
    rating: Number(r.rating),
    reviewHash: String(r.reviewHash),
    createdAt: Number(r.createdAt),
  };
}

export async function submitReview({
  signer,
  chainId,
  bookingId,
  rating,
  reviewHash,
  onStateChange,
}) {
  const parsedRating = Number(rating);
  if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
    throw new ContractActionError('Rating must be an integer between 1 and 5.', {
      code: 'INVALID_RATING',
    });
  }
  return executeContractWrite({
    signer,
    chainId,
    onStateChange,
    invoke: (contract) =>
      contract.submitReview(BigInt(bookingId), parsedRating, reviewHash),
  });
}
