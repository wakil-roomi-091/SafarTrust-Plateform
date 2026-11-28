import { API_BASE_URL } from './authApi.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export async function prepareDispute({
  bookingRef,
  reason,
  explanation,
  evidenceSummary,
  evidenceUrl,
}) {
  const response = await fetch(`${API_BASE_URL}/api/disputes`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bookingRef,
      reason,
      explanation,
      evidenceSummary,
      evidenceUrl,
    }),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to prepare dispute.');
  }
  return data;
}

export async function fetchDisputes({ role = 'participant' } = {}) {
  const qs = role ? `?role=${encodeURIComponent(role)}` : '';
  const response = await fetch(`${API_BASE_URL}/api/disputes${qs}`, {
    method: 'GET',
    credentials: 'include',
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to fetch disputes.');
  }
  return data;
}

export async function fetchDisputeByRef(bookingRef) {
  const response = await fetch(
    `${API_BASE_URL}/api/disputes/${encodeURIComponent(bookingRef)}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to fetch dispute details.');
  }
  return data;
}

export async function submitDisputeEvidence(bookingRef, { summary, url = '' }) {
  const response = await fetch(
    `${API_BASE_URL}/api/disputes/${encodeURIComponent(bookingRef)}/evidence`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary, url }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to submit supporting evidence.');
  }
  return data;
}

export async function syncDisputeTransaction(
  bookingRef,
  { operation, txHash, rationale = '' }
) {
  const response = await fetch(
    `${API_BASE_URL}/api/disputes/${encodeURIComponent(bookingRef)}/sync`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, txHash, rationale }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    const err = new Error(data.error || 'Failed to sync dispute transaction.');
    err.code = data.code || 'SYNC_FAILED';
    throw err;
  }
  return data;
}
