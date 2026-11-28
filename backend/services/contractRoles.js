const { ethers } = require('ethers');

const SAFAR_TRUST_ROLE_ABI = [
  'function isArbitrator(address) view returns (bool)',
  'function getArbitratorPool() view returns (address[])',
  'function owner() view returns (address)',
];

let cachedProvider = null;
let cachedContract = null;

function getContractClient() {
  const rpcUrl = process.env.RPC_URL;
  const contractAddress = process.env.CONTRACT_ADDRESS;

  if (!rpcUrl || !contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error('RPC_URL or CONTRACT_ADDRESS is not configured.');
  }

  if (!cachedProvider) {
    cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
  }
  if (!cachedContract) {
    cachedContract = new ethers.Contract(
      contractAddress,
      SAFAR_TRUST_ROLE_ABI,
      cachedProvider
    );
  }

  return cachedContract;
}

/**
 * Verifies arbitrator and curator (contract owner) status against the deployed
 * SafarTrustEscrow contract on Avalanche Fuji.
 * Fails closed: on RPC error, returns false for both privileged flags.
 */
async function getOnChainRoleFlags(walletAddress) {
  try {
    const contract = getContractClient();
    const checksumAddress = ethers.getAddress(walletAddress);

    const [isArbitrator, ownerAddress] = await Promise.all([
      contract.isArbitrator(checksumAddress),
      contract.owner(),
    ]);

    return {
      isArbitrator: Boolean(isArbitrator),
      isCurator: ownerAddress.toLowerCase() === checksumAddress.toLowerCase(),
      rpcError: null,
    };
  } catch (err) {
    return {
      isArbitrator: false,
      isCurator: false,
      rpcError: err?.shortMessage || err?.message || 'Blockchain verification failed.',
    };
  }
}

module.exports = {
  SAFAR_TRUST_ROLE_ABI,
  getOnChainRoleFlags,
};
