import { API_BASE_URL } from './authApi.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export async function createBookingDraft({
  serviceId,
  amountWei,
  amountAvax,
  serviceStartTime,
  serviceEndTime,
  cancellationCutoffTime,
  notes,
}) {
  const response = await fetch(`${API_BASE_URL}/api/bookings`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      serviceId,
      amountWei,
      amountAvax,
      serviceStartTime,
      serviceEndTime,
      cancellationCutoffTime,
      notes,
    }),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to prepare booking.');
  }
  return data;
}

export async function syncBookingTransaction(bookingRef, { operation, txHash }) {
  const response = await fetch(
    `${API_BASE_URL}/api/bookings/${encodeURIComponent(bookingRef)}/sync`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, txHash }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    const err = new Error(data.error || 'Failed to sync transaction with backend.');
    err.code = data.code || 'SYNC_FAILED';
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function fetchMyBookings({ role, status, page, limit } = {}) {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  if (status) params.set('status', status);
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));

  const qs = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/bookings${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load bookings.');
  }
  return data;
}

export async function fetchBookingByRef(bookingRef) {
  const response = await fetch(
    `${API_BASE_URL}/api/bookings/${encodeURIComponent(bookingRef)}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load booking details.');
  }
  return data;
}

export async function fetchPublicServices({ category, city, search, page, limit } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (city) params.set('city', city);
  if (search) params.set('search', search);
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));

  const qs = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/services${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load services.');
  }
  return data;
}
