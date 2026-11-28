import { API_BASE_URL } from './authApi.js';

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

export function isServiceBookableInMvp(service) {
  return Boolean(
    service &&
      service.isActive === true &&
      service.currency === 'AVAX' &&
      service.providerProfile?.approvalStatus === 'approved'
  );
}

export async function createService(payload) {
  const response = await fetch(`${API_BASE_URL}/api/services`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to create service.');
  }
  return data;
}

export async function fetchMyServices({ page, limit } = {}) {
  const params = new URLSearchParams();
  if (page) params.set('page', String(page));
  if (limit) params.set('limit', String(limit));

  const qs = params.toString();
  const response = await fetch(
    `${API_BASE_URL}/api/services/mine${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load your services.');
  }
  return data;
}

export async function fetchPublicServices({
  category,
  city,
  search,
  page,
  limit,
} = {}) {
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

export async function fetchPublicServiceById(id) {
  const response = await fetch(
    `${API_BASE_URL}/api/services/${encodeURIComponent(id)}`,
    {
      method: 'GET',
      credentials: 'include',
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to load service details.');
  }
  return data;
}

export async function updateService(id, payload) {
  const response = await fetch(
    `${API_BASE_URL}/api/services/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to update service.');
  }
  return data;
}

export async function updateServiceStatus(id, isActive) {
  const response = await fetch(
    `${API_BASE_URL}/api/services/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive }),
    }
  );
  const data = await parseJsonSafe(response);
  if (!response.ok) {
    throw new Error(data.error || 'Failed to update service status.');
  }
  return data;
}
