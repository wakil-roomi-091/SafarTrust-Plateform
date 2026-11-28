const path = require('path');
const { ethers } = require('ethers');

const FUJI_CHAIN_ID = 43113;
const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

const CONTRACT_ARTIFACT = require(path.resolve(
  __dirname,
  '../../frontend/src/contracts/abi/SafarTrustEscrow.json'
));
const ESCROW_ABI = CONTRACT_ARTIFACT.abi || CONTRACT_ARTIFACT;
const escrowInterface = new ethers.Interface(ESCROW_ABI);

const CONTRACT_BOOKING_STATUS = [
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

const ALLOWED_CURRENT_STATUSES = {
  createBooking: [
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
  ],
  acceptBooking: [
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
  ],
  fundBooking: [
    'Funded',
    'InService',
    'Completed',
    'Released',
    'Disputed',
    'Arbitration',
    'Refunded',
    'Deadlocked',
    'DeadlockSettled',
  ],
  startService: [
    'InService',
    'Completed',
    'Released',
    'Disputed',
    'Arbitration',
    'Refunded',
    'Deadlocked',
    'DeadlockSettled',
  ],
  confirmCompletion: ['InService', 'Completed', 'Released'],
  cancelBooking: ['Cancelled', 'Refunded'],
  declineBooking: ['Cancelled'],
  expireUnpaidBooking: ['Expired'],
};

class VerificationError extends Error {
  constructor(message, { statusCode = 400, code = 'VERIFICATION_FAILED' } = {}) {
    super(message);
    this.name = 'VerificationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

let cachedProvider = null;
let cachedContract = null;

function getContractAddress() {
  const addr = process.env.CONTRACT_ADDRESS;
  if (!addr || !ethers.isAddress(addr)) {
    throw new VerificationError('CONTRACT_ADDRESS is not configured.', {
      statusCode: 500,
      code: 'CONFIG_ERROR',
    });
  }
  return ethers.getAddress(addr);
}

function getDefaultClients() {
  const rpcUrl = process.env.RPC_URL;
  const contractAddress = getContractAddress();

  if (!rpcUrl) {
    throw new VerificationError('RPC_URL is not configured.', {
      statusCode: 500,
      code: 'CONFIG_ERROR',
    });
  }

  if (!cachedProvider) {
    cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
  }
  if (!cachedContract) {
    cachedContract = new ethers.Contract(contractAddress, ESCROW_ABI, cachedProvider);
  }

  return {
    provider: cachedProvider,
    contract: cachedContract,
    contractAddress,
  };
}

function parseContractEvents(logs, contractAddress) {
  const expectedAddr = contractAddress.toLowerCase();
  const parsed = [];

  for (const log of logs || []) {
    if (!log?.address || log.address.toLowerCase() !== expectedAddr) {
      continue;
    }
    try {
      const decoded = escrowInterface.parseLog({
        topics: log.topics,
        data: log.data,
      });
      if (decoded) {
        parsed.push(decoded);
      }
    } catch {
      // Ignore unrecognized logs
    }
  }

  return parsed;
}

/**
 * Verifies a Fuji transaction receipt, contract target, emitted events,
 * and post-transaction on-chain booking state for createBooking, acceptBooking, or fundBooking.
 */
const SUPPORTED_OPERATIONS = [
  'createBooking',
  'acceptBooking',
  'fundBooking',
  'startService',
  'confirmCompletion',
  'cancelBooking',
  'declineBooking',
  'expireUnpaidBooking',
];

async function verifyBookingOperation({
  operation,
  txHash,
  booking,
  expectedCaller,
  deps = null,
}) {
  if (!TX_HASH_REGEX.test(String(txHash || ''))) {
    throw new VerificationError('Invalid transaction hash format.', {
      statusCode: 400,
      code: 'INVALID_TX_HASH',
    });
  }

  if (!SUPPORTED_OPERATIONS.includes(operation)) {
    throw new VerificationError('Unsupported booking sync operation.', {
      statusCode: 400,
      code: 'INVALID_OPERATION',
    });
  }

  const normalizedTxHash = txHash.toLowerCase();
  const { provider, contract, contractAddress } = deps || getDefaultClients();

  let network;
  let tx;
  let receipt;
  try {
    [network, tx, receipt] = await Promise.all([
      provider.getNetwork(),
      provider.getTransaction(normalizedTxHash),
      provider.getTransactionReceipt(normalizedTxHash),
    ]);
  } catch (_rpcErr) {
    throw new VerificationError('Unable to reach Avalanche Fuji RPC.', {
      statusCode: 503,
      code: 'RPC_UNAVAILABLE',
    });
  }

  if (Number(network?.chainId) !== FUJI_CHAIN_ID) {
    throw new VerificationError('Transaction must be on Avalanche Fuji (Chain ID 43113).', {
      statusCode: 400,
      code: 'WRONG_CHAIN',
    });
  }

  if (!tx || !receipt) {
    throw new VerificationError('Transaction is pending or not found on Avalanche Fuji.', {
      statusCode: 409,
      code: 'TX_PENDING',
    });
  }

  if (Number(receipt.status) !== 1) {
    throw new VerificationError('Transaction reverted on-chain.', {
      statusCode: 422,
      code: 'TX_REVERTED',
    });
  }

  const txTo = (tx.to || receipt.to || '').toLowerCase();
  if (txTo !== contractAddress.toLowerCase()) {
    throw new VerificationError('Transaction was not sent to the deployed SafarTrust contract.', {
      statusCode: 400,
      code: 'WRONG_CONTRACT',
    });
  }

  if (
    expectedCaller &&
    tx.from &&
    tx.from.toLowerCase() !== expectedCaller.toLowerCase()
  ) {
    throw new VerificationError('Transaction sender does not match the expected participant.', {
      statusCode: 403,
      code: 'CALLER_MISMATCH',
    });
  }

  const events = parseContractEvents(receipt.logs, contractAddress);
  let resolvedBookingId = booking.onChainBookingId ? String(booking.onChainBookingId) : null;

  const expectedStartSec = Math.floor(new Date(booking.serviceStartTime).getTime() / 1000);
  const expectedEndSec = Math.floor(new Date(booking.serviceEndTime).getTime() / 1000);
  const expectedCutoffSec = Math.floor(new Date(booking.cancellationCutoffTime).getTime() / 1000);

  if (operation === 'createBooking') {
    const ev = events.find((e) => e.name === 'BookingCreated');
    if (!ev) {
      throw new VerificationError('BookingCreated event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }

    const evBookingId = String(ev.args.bookingId);
    if (resolvedBookingId && resolvedBookingId !== evBookingId) {
      throw new VerificationError('On-chain bookingId does not match this booking record.', {
        statusCode: 422,
        code: 'BOOKING_ID_MISMATCH',
      });
    }
    if (String(ev.args.tourist).toLowerCase() !== booking.touristWallet.toLowerCase()) {
      throw new VerificationError('BookingCreated tourist does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (String(ev.args.provider).toLowerCase() !== booking.providerWallet.toLowerCase()) {
      throw new VerificationError('BookingCreated provider does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (String(ev.args.amount) !== String(booking.amountWei)) {
      throw new VerificationError('BookingCreated amount does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (
      Number(ev.args.serviceStartTime) !== expectedStartSec ||
      Number(ev.args.serviceEndTime) !== expectedEndSec ||
      Number(ev.args.cancellationCutoffTime) !== expectedCutoffSec
    ) {
      throw new VerificationError('BookingCreated timestamps do not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (String(ev.args.termsHash).toLowerCase() !== booking.termsHash.toLowerCase()) {
      throw new VerificationError('BookingCreated termsHash does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }

    resolvedBookingId = evBookingId;
  } else if (operation === 'acceptBooking') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing acceptance.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'BookingAccepted');
    if (!ev) {
      throw new VerificationError('BookingAccepted event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('BookingAccepted bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'fundBooking') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing funding.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'BookingFunded');
    if (!ev) {
      throw new VerificationError('BookingFunded event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('BookingFunded bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (String(ev.args.tourist).toLowerCase() !== booking.touristWallet.toLowerCase()) {
      throw new VerificationError('BookingFunded tourist does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (String(ev.args.amount) !== String(booking.amountWei)) {
      throw new VerificationError('BookingFunded amount does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'startService') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing service start.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'ServiceStarted');
    if (!ev) {
      throw new VerificationError('ServiceStarted event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('ServiceStarted bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'confirmCompletion') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing completion.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'CompletionConfirmed');
    if (!ev) {
      throw new VerificationError('CompletionConfirmed event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('CompletionConfirmed bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    if (
      expectedCaller &&
      String(ev.args.confirmedBy).toLowerCase() !== expectedCaller.toLowerCase()
    ) {
      throw new VerificationError('CompletionConfirmed caller does not match participant.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'cancelBooking') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing cancellation.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'BookingCancelled');
    if (!ev) {
      throw new VerificationError('BookingCancelled event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('BookingCancelled bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'declineBooking') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing decline.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'BookingDeclined');
    if (!ev) {
      throw new VerificationError('BookingDeclined event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('BookingDeclined bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'expireUnpaidBooking') {
    if (!resolvedBookingId) {
      throw new VerificationError('Booking must be created on-chain before syncing expiry.', {
        statusCode: 409,
        code: 'MISSING_ONCHAIN_ID',
      });
    }
    const ev = events.find((e) => e.name === 'BookingExpired');
    if (!ev) {
      throw new VerificationError('BookingExpired event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    if (String(ev.args.bookingId) !== resolvedBookingId) {
      throw new VerificationError('BookingExpired bookingId does not match booking.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  }

  let onChainBooking;
  try {
    onChainBooking = await contract.getBooking(BigInt(resolvedBookingId));
  } catch (_rpcErr) {
    throw new VerificationError('Failed to read booking state from SafarTrustEscrow contract.', {
      statusCode: 503,
      code: 'RPC_UNAVAILABLE',
    });
  }

  const onChainStatusIndex = Number(onChainBooking.status);
  const onChainStatusName = CONTRACT_BOOKING_STATUS[onChainStatusIndex];
  if (!onChainStatusName) {
    throw new VerificationError('Unknown on-chain booking status.', {
      statusCode: 422,
      code: 'INVALID_ONCHAIN_STATE',
    });
  }

  if (
    String(onChainBooking.id) !== resolvedBookingId ||
    String(onChainBooking.tourist).toLowerCase() !== booking.touristWallet.toLowerCase() ||
    String(onChainBooking.provider).toLowerCase() !== booking.providerWallet.toLowerCase() ||
    String(onChainBooking.amount) !== String(booking.amountWei) ||
    String(onChainBooking.termsHash).toLowerCase() !== booking.termsHash.toLowerCase()
  ) {
    throw new VerificationError('On-chain booking state does not match stored booking terms.', {
      statusCode: 422,
      code: 'ONCHAIN_STATE_MISMATCH',
    });
  }

  const allowedStatuses = ALLOWED_CURRENT_STATUSES[operation] || [];
  if (!allowedStatuses.includes(onChainStatusName)) {
    throw new VerificationError(
      `On-chain status ${onChainStatusName} is not valid for ${operation}.`,
      {
        statusCode: 422,
        code: 'ONCHAIN_STATUS_MISMATCH',
      }
    );
  }

  const deadlineSec = Number(onChainBooking.paymentDeadline || 0);
  return {
    normalizedTxHash,
    onChainBookingId: resolvedBookingId,
    verifiedOnChainStatus: onChainStatusName,
    touristConfirmed: Boolean(onChainBooking.touristConfirmed),
    providerConfirmed: Boolean(onChainBooking.providerConfirmed),
    paymentDeadline: deadlineSec > 0 ? new Date(deadlineSec * 1000) : null,
  };
}

module.exports = {
  FUJI_CHAIN_ID,
  CONTRACT_BOOKING_STATUS,
  VerificationError,
  escrowInterface,
  verifyBookingOperation,
};
