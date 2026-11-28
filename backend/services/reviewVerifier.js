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

function parseReviewSubmittedEvent(logs, contractAddress) {
  const expected = contractAddress.toLowerCase();
  for (const log of logs || []) {
    if (!log?.address || log.address.toLowerCase() !== expected) continue;
    try {
      const parsed = escrowInterface.parseLog({
        topics: log.topics,
        data: log.data,
      });
      if (parsed?.name === 'ReviewSubmitted') return parsed;
    } catch {
      // Ignore unrelated logs
    }
  }
  return null;
}

async function verifyReviewOperation({ txHash, review, deps = null }) {
  if (!TX_HASH_REGEX.test(String(txHash || ''))) {
    throw new VerificationError('Invalid transaction hash format.', {
      statusCode: 400,
      code: 'INVALID_TX_HASH',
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
    throw new VerificationError('Review transaction reverted on-chain.', {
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
  if (tx.from && tx.from.toLowerCase() !== review.touristWallet.toLowerCase()) {
    throw new VerificationError('Review transaction sender does not match tourist wallet.', {
      statusCode: 403,
      code: 'CALLER_MISMATCH',
    });
  }

  const ev = parseReviewSubmittedEvent(receipt.logs, contractAddress);
  if (!ev) {
    throw new VerificationError('ReviewSubmitted event missing from transaction receipt.', {
      statusCode: 422,
      code: 'MISSING_EVENT',
    });
  }

  const targetBookingId = String(review.onChainBookingId);
  if (
    String(ev.args.bookingId) !== targetBookingId ||
    String(ev.args.tourist).toLowerCase() !== review.touristWallet.toLowerCase() ||
    String(ev.args.provider).toLowerCase() !== review.providerWallet.toLowerCase() ||
    Number(ev.args.rating) !== Number(review.rating) ||
    String(ev.args.reviewHash).toLowerCase() !== review.reviewHash.toLowerCase()
  ) {
    throw new VerificationError('ReviewSubmitted event arguments do not match review.', {
      statusCode: 422,
      code: 'EVENT_ARG_MISMATCH',
    });
  }

  let onChainBooking;
  let onChainReview;
  try {
    [onChainBooking, onChainReview] = await Promise.all([
      contract.getBooking(BigInt(targetBookingId)),
      contract.reviews(BigInt(targetBookingId)),
    ]);
  } catch {
    throw new VerificationError('Failed to verify review state from SafarTrustEscrow.', {
      statusCode: 503,
      code: 'RPC_UNAVAILABLE',
    });
  }

  const statusName = CONTRACT_BOOKING_STATUS[Number(onChainBooking.status)];
  if (
    statusName !== 'Released' ||
    !onChainBooking.providerConfirmed ||
    !onChainBooking.touristConfirmed ||
    !onChainBooking.hasReviewed
  ) {
    throw new VerificationError('On-chain booking is not eligible or not marked reviewed.', {
      statusCode: 422,
      code: 'NOT_ELIGIBLE_FOR_REVIEW',
    });
  }

  if (
    Number(onChainReview.rating) !== Number(review.rating) ||
    String(onChainReview.reviewHash).toLowerCase() !== review.reviewHash.toLowerCase()
  ) {
    throw new VerificationError('On-chain review record does not match.', {
      statusCode: 422,
      code: 'ONCHAIN_STATE_MISMATCH',
    });
  }

  return {
    normalizedTxHash,
    rating: Number(onChainReview.rating),
    reviewHash: String(onChainReview.reviewHash).toLowerCase(),
  };
}

module.exports = {
  verifyReviewOperation,
};
