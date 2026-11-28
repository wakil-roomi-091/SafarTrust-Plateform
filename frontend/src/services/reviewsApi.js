import { API_BASE_URL } from './authApi.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export async function prepareReview({
  bookingRef,
  rating,
  title,
  comment,
  highlights = [],
}) {
  const response = await fetch(`${API_BASE_URL}/api/reviews`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bookingRef,
      rating,
      title,
      comment,
      highlights,
    }),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to prepare review.');
  }
  return data;
}

export async function syncReviewTransaction(bookingRef, { txHash }) {
  const response = await fetch(
    `${API_BASE_URL}/api/reviews/${encodeURIComponent(bookingRef)}/sync`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txHash }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    const err = new Error(data.error || 'Failed to sync review transaction.');
    err.code = data.code || 'SYNC_FAILED';
    throw err;
  }
  return data;
}

export async function fetchMyReviews() {
  const response = await fetch(`${API_BASE_URL}/api/reviews/mine`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load your reviews.');
  }
  return data;
}

export async function fetchProviderReviews(providerWallet) {
  const response = await fetch(
    `${API_BASE_URL}/api/reviews/provider/${encodeURIComponent(providerWallet)}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load provider reviews.');
  }
  return data;
}
