const isLocalHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1');

export const API_BASE_URL =
  import.meta.env?.VITE_API_URL ||
  (isLocalHost
    ? 'http://localhost:5001'
    : 'https://safartrust-plateform-production.up.railway.app');

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export async function fetchCurrentUser() {
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonSafe(response);
  if (response.status === 401) {
    return { authenticated: false, user: null };
  }
  if (!response.ok) {
    throw new Error(data.error || 'Failed to restore session.');
  }
  return { authenticated: true, user: data.user };
}

export async function requestAuthNonce(walletAddress, chainId) {
  const response = await fetch(`${API_BASE_URL}/api/auth/nonce`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress, chainId }),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to request authentication nonce.');
  }
  return data;
}

export async function verifyAuthSignature({
  walletAddress,
  chainId,
  message,
  nonce,
  signature,
}) {
  const response = await fetch(`${API_BASE_URL}/api/auth/verify`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      walletAddress,
      chainId,
      message,
      nonce,
      signature,
    }),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Signature verification failed.');
  }
  return data;
}

export async function logoutSession() {
  const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Logout failed.');
  }
  return data;
}
