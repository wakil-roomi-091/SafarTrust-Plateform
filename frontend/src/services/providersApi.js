import { API_BASE_URL } from './authApi.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export async function applyAsProvider(payload) {
  const response = await fetch(`${API_BASE_URL}/api/providers/apply`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to submit provider application.');
  }
  return data;
}

export async function fetchMyProviderProfile() {
  const response = await fetch(`${API_BASE_URL}/api/providers/me`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to fetch provider profile.');
  }
  return data;
}

export async function fetchApprovedProviders({ category, page, limit } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));

  const qs = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/providers${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load approved providers.');
  }
  return data;
}

export async function fetchApprovedProviderByWallet(walletAddress) {
  const response = await fetch(
    `${API_BASE_URL}/api/providers/${encodeURIComponent(walletAddress)}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load provider profile.');
  }
  return data;
}

export async function fetchPendingProviderApplications({ page, limit } = {}) {
  const params = new URLSearchParams();
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));

  const qs = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/providers/pending${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load pending provider applications.');
  }
  return data;
}

export async function reviewProviderApplication(walletAddress, decision) {
  const response = await fetch(
    `${API_BASE_URL}/api/providers/${encodeURIComponent(walletAddress)}/review`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to review provider application.');
  }
  return data;
}
