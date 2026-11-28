export const SAFAR_TRUST_CONTRACT_ADDRESS =
  import.meta.env?.VITE_CONTRACT_ADDRESS ||
  '0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19';

export const FUJI_CHAIN_ID = 43113;
export const FUJI_CHAIN_ID_HEX = '0xa869';
export const NETWORK_NAME = 'Avalanche Fuji';

export const FUJI_NETWORK_PARAMS = {
  chainId: FUJI_CHAIN_ID_HEX,
  chainName: 'Avalanche Fuji Testnet',
  nativeCurrency: {
    name: 'AVAX',
    symbol: 'AVAX',
    decimals: 18,
  },
  rpcUrls: ['https://api.avax-test.network/ext/bc/C/rpc'],
  blockExplorerUrls: ['https://testnet.snowtrace.io/'],
};

export const CONTRACT_CONFIG = {
  address: SAFAR_TRUST_CONTRACT_ADDRESS,
  chainId: FUJI_CHAIN_ID,
  networkName: NETWORK_NAME,
};
