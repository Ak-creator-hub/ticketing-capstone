import { getToken } from './session.js';

async function request(path, { method = 'GET', body, authenticated = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (authenticated && getToken()) headers.authorization = `Bearer ${getToken()}`;

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const responseText = await response.text();
  let result;
  try {
    result = responseText ? JSON.parse(responseText) : null;
  } catch {
    throw { error: { code: 'BAD_RESPONSE', message: 'The server returned an invalid response.' } };
  }
  if (!response.ok) {
    throw result?.error
      ? result
      : { error: { code: 'REQUEST_FAILED', message: `Request failed (${response.status}).` } };
  }
  return result;
}

export function listEvents(criteria = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(criteria)) {
    if (value !== '' && value !== undefined && value !== null) params.set(key, value);
  }
  const query = params.toString();
  return request(`/api/events${query ? `?${query}` : ''}`, { authenticated: false });
}

export function getEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}`, { authenticated: false });
}

export function createBooking(details) {
  return request('/api/bookings', { method: 'POST', body: details });
}

export function pay(reference, details) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
    method: 'POST',
    body: details
  });
}

export function signup(details) {
  return request('/api/auth/signup', { method: 'POST', body: details, authenticated: false });
}

export function login(details) {
  return request('/api/auth/login', { method: 'POST', body: details, authenticated: false });
}

export function getCurrentUser() {
  return request('/api/auth/me');
}

export function listMyBookings() {
  return request('/api/bookings');
}

export function getMyBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}`);
}

export function cancelBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
}

export function joinWaitlist(details) {
  return request('/api/waitlist', { method: 'POST', body: details });
}

export function listWaitlistOffers() {
  return request('/api/waitlist/offers');
}

export function acceptWaitlistOffer(offerId) {
  return request(`/api/waitlist/${encodeURIComponent(offerId)}/accept`, { method: 'POST' });
}

export function checkInTicket(code, eventId) {
  return request('/api/checkin', { method: 'POST', body: { code, eventId } });
}

export function listOrganizerEvents() {
  return request('/api/organizer/events');
}

export function createEvent(details) {
  return request('/api/events', { method: 'POST', body: details });
}

export function addTier(eventId, details) {
  return request(`/api/events/${encodeURIComponent(eventId)}/tiers`, {
    method: 'POST',
    body: details
  });
}

export function publishEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/publish`, { method: 'POST' });
}
