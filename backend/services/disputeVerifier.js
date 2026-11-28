const path = require('path');
const { ethers } = require('ethers');
const {
  FUJI_CHAIN_ID,
  CONTRACT_BOOKING_STATUS,
  VerificationError,
  escrowInterface,
} = require('./escrowVerifier');

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;
const CONTRACT_ARTIFACT = require(path.resolve(
  __dirname,
  '../../frontend/src/contracts/abi/SafarTrustEscrow.json'
));
const ESCROW_ABI = CONTRACT_ARTIFACT.abi || CONTRACT_ARTIFACT;

const VOTE_CHOICE_NAMES = {
  1: 'ReleaseToProvider',
  2: 'RefundToTourist',
};

const ALLOWED_DISPUTE_STATUSES = {
  openDispute: [
    'Arbitration',
    'Released',
    'Refunded',
    'Deadlocked',
    'DeadlockSettled',
  ],
  castVote: ['Arbitration', 'Released', 'Refunded', 'Deadlocked', 'DeadlockSettled'],
  replaceInactiveArbitrators: [
    'Arbitration',
    'Released',
    'Refunded',
    'Deadlocked',
    'DeadlockSettled',
  ],
  proposeDeadlockSettlement: ['Deadlocked', 'DeadlockSettled'],
  acceptDeadlockSettlement: ['DeadlockSettled'],
};

let cachedProvider = null;
let cachedContract = null;

function getDefaultClients() {
  const rpcUrl = process.env.RPC_URL;
  const addr = process.env.CONTRACT_ADDRESS;
  if (!rpcUrl || !addr || !ethers.isAddress(addr)) {
    throw new VerificationError('RPC_URL or CONTRACT_ADDRESS is not configured.', {
      statusCode: 500,
      code: 'CONFIG_ERROR',
    });
  }
  const contractAddress = ethers.getAddress(addr);
  if (!cachedProvider) cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
  if (!cachedContract) {
    cachedContract = new ethers.Contract(contractAddress, ESCROW_ABI, cachedProvider);
  }
  return { provider: cachedProvider, contract: cachedContract, contractAddress };
}

function parseContractEvents(logs, contractAddress) {
  const expected = contractAddress.toLowerCase();
  const events = [];
  for (const log of logs || []) {
    if (!log?.address || log.address.toLowerCase() !== expected) continue;
    try {
      const parsed = escrowInterface.parseLog({
        topics: log.topics,
        data: log.data,
      });
      if (parsed) events.push(parsed);
    } catch {
      // Ignore unrecognized logs
    }
  }
  return events;
}

async function verifyDisputeOperation({
  operation,
  txHash,
  dispute,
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
  if (!ALLOWED_DISPUTE_STATUSES[operation]) {
    throw new VerificationError('Unsupported dispute sync operation.', {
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
  } catch {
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
  if (expectedCaller && tx.from && tx.from.toLowerCase() !== expectedCaller.toLowerCase()) {
    throw new VerificationError('Transaction sender does not match authenticated wallet.', {
      statusCode: 403,
      code: 'CALLER_MISMATCH',
    });
  }

  const events = parseContractEvents(receipt.logs, contractAddress);
  const targetBookingId = String(dispute.onChainBookingId);
  let voteDetail = null;
  let deadlockEvent = null;

  if (operation === 'openDispute') {
    const ev = events.find((e) => e.name === 'DisputeOpened');
    const assignEv = events.find((e) => e.name === 'ArbitratorsAssigned');
    if (!ev || !assignEv) {
      throw new VerificationError(
        'DisputeOpened or ArbitratorsAssigned event missing from receipt.',
        { statusCode: 422, code: 'MISSING_EVENT' }
      );
    }
    if (
      String(ev.args.bookingId) !== targetBookingId ||
      String(ev.args.reasonHash).toLowerCase() !== dispute.reasonHash.toLowerCase()
    ) {
      throw new VerificationError('DisputeOpened event arguments do not match dispute.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'castVote') {
    const ev = events.find((e) => e.name === 'VoteCast');
    if (!ev) {
      throw new VerificationError('VoteCast event missing from transaction receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    const voteInt = Number(ev.args.vote);
    if (
      String(ev.args.bookingId) !== targetBookingId ||
      String(ev.args.arbitrator).toLowerCase() !== expectedCaller.toLowerCase() ||
      !VOTE_CHOICE_NAMES[voteInt]
    ) {
      throw new VerificationError('VoteCast event arguments do not match.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    voteDetail = {
      round: Number(ev.args.round),
      arbitrator: String(ev.args.arbitrator).toLowerCase(),
      vote: VOTE_CHOICE_NAMES[voteInt],
      txHash: normalizedTxHash,
    };
  } else if (operation === 'replaceInactiveArbitrators') {
    const assignEv = events.find((e) => e.name === 'ArbitratorsAssigned');
    const deadlockEv = events.find((e) => e.name === 'DisputeDeadlocked');
    if (!assignEv && !deadlockEv) {
      throw new VerificationError(
        'Expected ArbitratorsAssigned or DisputeDeadlocked event in receipt.',
        { statusCode: 422, code: 'MISSING_EVENT' }
      );
    }
    const evId = assignEv ? assignEv.args.bookingId : deadlockEv.args.bookingId;
    if (String(evId) !== targetBookingId) {
      throw new VerificationError('Replacement event bookingId mismatch.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
  } else if (operation === 'proposeDeadlockSettlement') {
    const ev = events.find((e) => e.name === 'DeadlockSettlementProposed');
    if (!ev) {
      throw new VerificationError('DeadlockSettlementProposed event missing from receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    const tAmt = BigInt(ev.args.touristAmount);
    const pAmt = BigInt(ev.args.providerAmount);
    if (
      String(ev.args.bookingId) !== targetBookingId ||
      tAmt + pAmt !== BigInt(booking.amountWei)
    ) {
      throw new VerificationError('Deadlock proposal amounts do not match escrow total.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    deadlockEvent = {
      proposer: String(ev.args.proposer).toLowerCase(),
      touristAmountWei: tAmt.toString(),
      providerAmountWei: pAmt.toString(),
      active: true,
    };
  } else if (operation === 'acceptDeadlockSettlement') {
    const ev = events.find((e) => e.name === 'DeadlockSettlementAccepted');
    if (!ev) {
      throw new VerificationError('DeadlockSettlementAccepted event missing from receipt.', {
        statusCode: 422,
        code: 'MISSING_EVENT',
      });
    }
    const tAmt = BigInt(ev.args.touristAmount);
    const pAmt = BigInt(ev.args.providerAmount);
    if (
      String(ev.args.bookingId) !== targetBookingId ||
      tAmt + pAmt !== BigInt(booking.amountWei)
    ) {
      throw new VerificationError('Deadlock accepted amounts do not match escrow total.', {
        statusCode: 422,
        code: 'EVENT_ARG_MISMATCH',
      });
    }
    deadlockEvent = {
      proposer: dispute.deadlockProposal?.proposer || null,
      touristAmountWei: tAmt.toString(),
      providerAmountWei: pAmt.toString(),
      active: false,
    };
  }

  let onChainBooking;
  let onChainDispute;
  let onChainProposal = null;
  try {
    [onChainBooking, onChainDispute] = await Promise.all([
      contract.getBooking(BigInt(targetBookingId)),
      contract.getDispute(BigInt(targetBookingId)),
    ]);
    if (
      operation === 'proposeDeadlockSettlement' ||
      operation === 'acceptDeadlockSettlement'
    ) {
      onChainProposal = await contract.deadlockProposals(BigInt(targetBookingId));
    }
  } catch {
    throw new VerificationError('Failed to read dispute state from SafarTrustEscrow.', {
      statusCode: 503,
      code: 'RPC_UNAVAILABLE',
    });
  }

  const statusName = CONTRACT_BOOKING_STATUS[Number(onChainBooking.status)];
  if (!ALLOWED_DISPUTE_STATUSES[operation].includes(statusName)) {
    throw new VerificationError(
      `On-chain status ${statusName} is not valid for ${operation}.`,
      { statusCode: 422, code: 'ONCHAIN_STATUS_MISMATCH' }
    );
  }

  const assignedArbitrators = Array.from(onChainDispute.arbitrators || [])
    .map((a) => String(a).toLowerCase())
    .filter((a) => a !== ethers.ZeroAddress);

  const deadlineSec = Number(onChainDispute.votingDeadline || 0);

  const deadlockProposal = onChainProposal
    ? {
        proposer: String(onChainProposal.proposer).toLowerCase(),
        touristAmountWei: String(onChainProposal.touristAmount),
        providerAmountWei: String(onChainProposal.providerAmount),
        active: Boolean(onChainProposal.active),
      }
    : deadlockEvent;

  return {
    normalizedTxHash,
    status: statusName,
    round: Number(onChainDispute.round || 0),
    votingDeadline: deadlineSec > 0 ? new Date(deadlineSec * 1000) : null,
    assignedArbitrators,
    releaseVotes: Number(onChainDispute.releaseVotes || 0),
    refundVotes: Number(onChainDispute.refundVotes || 0),
    voteDetail,
    deadlockProposal,
  };
}

module.exports = {
  verifyDisputeOperation,
};
