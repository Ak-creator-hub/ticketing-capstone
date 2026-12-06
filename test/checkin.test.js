import assert from 'node:assert/strict';
import { once } from 'node:events';
import { describe, it } from 'node:test';
import { createApp } from '../src/http/app.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';

process.env.JWT_SECRET = 'checkin-test-login-secret-at-least-32-bytes';
process.env.TICKET_TOKEN_SECRET = 'checkin-test-ticket-secret-different-32-bytes';

async function startServer(context) {
  const repository = createSqliteRepository(':memory:');
  const server = createApp({ repository });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => {
      repository.close();
      if (error) reject(error);
      else resolve();
    });
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

async function request(baseUrl, route, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return {
    status: response.status,
    body: await response.json(),
    headers: response.headers
  };
}

async function signup(baseUrl, email, role) {
  const result = await request(baseUrl, '/api/auth/signup', {
    method: 'POST',
    body: { email, password: 'valid-password', role }
  });
  assert.equal(result.status, 201);
  return result.body.token;
}

async function makeEvent(baseUrl, organizerToken, capacity = 5) {
  const event = await request(baseUrl, '/api/events', {
    method: 'POST',
    token: organizerToken,
    body: {
      title: 'Check-in Test Event',
      city: 'Lagos',
      venue: 'Test Hall',
      startsAt: '2099-12-05T17:00:00Z'
    }
  });
  const tier = await request(baseUrl, `/api/events/${event.body.id}/tiers`, {
    method: 'POST',
    token: organizerToken,
    body: { name: 'General', priceCents: 5000, capacity }
  });
  await request(baseUrl, `/api/events/${event.body.id}/publish`, {
    method: 'POST',
    token: organizerToken
  });
  return { eventId: event.body.id, tierId: tier.body.id };
}

async function createBooking(baseUrl, attendeeToken, event, { pay = false } = {}) {
  const booking = await request(baseUrl, '/api/bookings', {
    method: 'POST',
    token: attendeeToken,
    body: { eventId: event.eventId, tierId: event.tierId, quantity: 1 }
  });
  assert.equal(booking.status, 201);
  if (pay) {
    const paid = await request(baseUrl, `/api/bookings/${booking.body.reference}/pay`, {
      method: 'POST',
      token: attendeeToken
    });
    assert.equal(paid.status, 200);
  }
  return booking.body;
}

describe('Build 9 ticket check-in', () => {
  it('rejects forged, wrong-role, wrong-event and cancelled ticket codes', async (context) => {
    const baseUrl = await startServer(context);
    const organizerToken = await signup(baseUrl, 'organizer@checkin.test', 'organizer');
    const staffToken = await signup(baseUrl, 'staff@checkin.test', 'staff');
    const attendeeToken = await signup(baseUrl, 'attendee@checkin.test', 'attendee');
    const event = await makeEvent(baseUrl, organizerToken);
    const paidBooking = await createBooking(baseUrl, attendeeToken, event, { pay: true });

    const listing = await request(baseUrl, '/api/bookings', { token: attendeeToken });
    const ticket = listing.body.bookings.find((booking) => booking.reference === paidBooking.reference);
    assert.equal(typeof ticket.ticketToken, 'string');
    assert.deepEqual(Object.keys(verifyTicketToken(ticket.ticketToken)).sort(), ['iat', 'reference']);

    const [header, , signature] = ticket.ticketToken.split('.');
    const forgedCode = `${header}.${Buffer.from(JSON.stringify({
      reference: 'made-up-booking',
      iat: Math.floor(Date.now() / 1000)
    })).toString('base64url')}.${signature}`;
    const forged = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      token: staffToken,
      body: { code: forgedCode, eventId: event.eventId }
    });
    assert.equal(forged.status, 400);
    assert.equal(forged.body.error.code, 'INVALID');

    const wrongRole = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      token: attendeeToken,
      body: { code: ticket.ticketToken, eventId: event.eventId }
    });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.body.error.code, 'FORBIDDEN');

    const wrongEvent = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      token: staffToken,
      body: { code: ticket.ticketToken, eventId: 'another-event' }
    });
    assert.equal(wrongEvent.status, 400);
    assert.equal(wrongEvent.body.error.code, 'INVALID');

    const unpaidBooking = await createBooking(baseUrl, attendeeToken, event);
    const cancelled = await request(
      baseUrl,
      `/api/bookings/${unpaidBooking.reference}/cancel`,
      { method: 'POST', token: attendeeToken }
    );
    assert.equal(cancelled.body.status, 'cancelled');
    const cancelledTicket = signTicketToken(unpaidBooking.reference);
    const cancelledScan = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      token: staffToken,
      body: { code: cancelledTicket, eventId: event.eventId }
    });
    assert.equal(cancelledScan.status, 400);
    assert.equal(cancelledScan.body.error.code, 'INVALID');

    const refundedBooking = await createBooking(baseUrl, attendeeToken, event, { pay: true });
    const refunded = await request(
      baseUrl,
      `/api/bookings/${refundedBooking.reference}/cancel`,
      { method: 'POST', token: attendeeToken }
    );
    assert.equal(refunded.body.status, 'refunded');
    const refundedScan = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      token: staffToken,
      body: {
        code: signTicketToken(refundedBooking.reference),
        eventId: event.eventId
      }
    });
    assert.equal(refundedScan.status, 400);
    assert.equal(refundedScan.body.error.code, 'INVALID');
  });

  it('admits only one of two simultaneous scans and reports the first use time', async (context) => {
    const baseUrl = await startServer(context);
    const organizerToken = await signup(baseUrl, 'organizer-race@checkin.test', 'organizer');
    const staffToken = await signup(baseUrl, 'staff-race@checkin.test', 'staff');
    const attendeeToken = await signup(baseUrl, 'attendee-race@checkin.test', 'attendee');
    const event = await makeEvent(baseUrl, organizerToken);
    const booking = await createBooking(baseUrl, attendeeToken, event, { pay: true });
    const listing = await request(baseUrl, '/api/bookings', { token: attendeeToken });
    const code = listing.body.bookings.find((item) => item.reference === booking.reference).ticketToken;
    const payload = { code, eventId: event.eventId };

    const results = await Promise.all([
      request(baseUrl, '/api/checkin', { method: 'POST', token: staffToken, body: payload }),
      request(baseUrl, '/api/checkin', { method: 'POST', token: staffToken, body: payload })
    ]);

    assert.equal(results.filter((result) => result.status === 200).length, 1);
    const duplicate = results.find((result) => result.status === 409);
    assert.ok(duplicate);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_SCAN');
    assert.match(duplicate.body.error.message, /already used at .*Z\./);
  });

  it('sets security headers and rate-limits login attempts per IP', async (context) => {
    const baseUrl = await startServer(context);
    const response = await request(baseUrl, '/health');
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    for (let attempt = 0; attempt < 10; attempt += 1) {
      assert.equal((await request(baseUrl, '/api/auth/login', {
        method: 'POST',
        body: {}
      })).status, 400);
    }
    const limited = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: {}
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error.code, 'RATE_LIMITED');

    for (let attempt = 0; attempt < 30; attempt += 1) {
      assert.equal((await request(baseUrl, '/api/checkin', {
        method: 'POST',
        body: {}
      })).status, 401);
    }
    const checkinLimited = await request(baseUrl, '/api/checkin', {
      method: 'POST',
      body: {}
    });
    assert.equal(checkinLimited.status, 429);
    assert.equal(checkinLimited.body.error.code, 'RATE_LIMITED');
  });
});
