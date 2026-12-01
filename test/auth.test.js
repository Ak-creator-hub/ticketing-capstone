import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { describe, it } from 'node:test';
import { createApp } from '../src/http/app.js';
import { signToken } from '../src/lib/token.js';

process.env.JWT_SECRET = 'test-only-secret-that-is-long-enough-123456';

async function startServer(context) {
  const server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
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
  return { status: response.status, body: await response.json() };
}

async function signup(baseUrl, email, role = 'attendee') {
  return request(baseUrl, '/api/auth/signup', {
    method: 'POST',
    body: { email, password: 'correct-horse', role }
  });
}

describe('Build 7 authentication and role guards', () => {
  it('signs up, hashes the password, logs in, and returns the current user', async (context) => {
    const baseUrl = await startServer(context);
    const created = await signup(baseUrl, 'Person@Example.test');
    assert.equal(created.status, 201);
    assert.equal(created.body.user.role, 'attendee');
    assert.equal(typeof created.body.token, 'string');
    assert.equal(JSON.stringify(created.body).includes('correct-horse'), false);
    assert.equal(Object.hasOwn(created.body.user, 'passwordHash'), false);

    const duplicate = await signup(baseUrl, 'person@example.test');
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, 'EMAIL_TAKEN');

    const loggedIn = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'person@example.test', password: 'correct-horse' }
    });
    assert.equal(loggedIn.status, 200);
    assert.equal(typeof loggedIn.body.token, 'string');

    const currentUser = await request(baseUrl, '/api/auth/me', { token: loggedIn.body.token });
    assert.deepEqual(currentUser.body, created.body.user);
  });

  it('returns the same INVALID_CREDENTIALS response for unknown emails and wrong passwords', async (context) => {
    const baseUrl = await startServer(context);
    await signup(baseUrl, 'known@example.test');

    const wrongPassword = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'known@example.test', password: 'incorrect-password' }
    });
    const unknownEmail = await request(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'unknown@example.test', password: 'incorrect-password' }
    });
    assert.equal(wrongPassword.status, 400);
    assert.deepEqual(wrongPassword, unknownEmail);
    assert.equal(wrongPassword.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('rejects missing, edited, and expired bearer tokens', async (context) => {
    const baseUrl = await startServer(context);
    const missing = await request(baseUrl, '/api/auth/me');
    const edited = await request(baseUrl, '/api/auth/me', { token: 'not.a.valid-token' });
    const expiredToken = signToken(
      { id: 'expired-user', role: 'attendee' },
      { expiresInSeconds: 1, now: Date.now() - 5000 }
    );
    const expired = await request(baseUrl, '/api/auth/me', { token: expiredToken });
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      sub: 'forged-user',
      role: 'attendee',
      exp: Math.floor(Date.now() / 1000) + 60
    })).toString('base64url');
    const input = `${header}.${payload}`;
    const signature = createHmac('sha256', process.env.JWT_SECRET).update(input).digest('base64url');
    const wrongAlgorithm = await request(baseUrl, '/api/auth/me', {
      token: `${input}.${signature}`
    });

    for (const result of [missing, edited, expired, wrongAlgorithm]) {
      assert.equal(result.status, 401);
      assert.equal(result.body.error.code, 'UNAUTHENTICATED');
    }
  });

  it('enforces roles on the server and hides another attendee booking', async (context) => {
    const baseUrl = await startServer(context);
    const attendee = await signup(baseUrl, 'attendee-a@example.test');
    const anotherAttendee = await signup(baseUrl, 'attendee-b@example.test');
    const organizer = await signup(baseUrl, 'organizer@example.test', 'organizer');

    const wrongRole = await request(baseUrl, '/api/events', {
      method: 'POST',
      token: attendee.body.token,
      body: {
        title: 'Forbidden event',
        city: 'Lagos',
        venue: 'Hall',
        startsAt: '2027-06-15T17:00:00Z'
      }
    });
    assert.equal(wrongRole.status, 403);
    assert.equal(wrongRole.body.error.code, 'FORBIDDEN');

    const event = await request(baseUrl, '/api/events', {
      method: 'POST',
      token: organizer.body.token,
      body: {
        title: 'Private booking event',
        city: 'Lagos',
        venue: 'Hall',
        startsAt: '2027-06-15T17:00:00Z'
      }
    });
    const tier = await request(baseUrl, `/api/events/${event.body.id}/tiers`, {
      method: 'POST',
      token: organizer.body.token,
      body: { name: 'General', priceCents: 2500, capacity: 5 }
    });
    await request(baseUrl, `/api/events/${event.body.id}/publish`, {
      method: 'POST',
      token: organizer.body.token
    });
    const booking = await request(baseUrl, '/api/bookings', {
      method: 'POST',
      token: attendee.body.token,
      body: { eventId: event.body.id, tierId: tier.body.id, quantity: 1 }
    });

    const privateBooking = await request(baseUrl, `/api/bookings/${booking.body.reference}`, {
      token: anotherAttendee.body.token
    });
    assert.equal(privateBooking.status, 404);
    assert.equal(privateBooking.body.error.code, 'NOT_FOUND');
    const privateCancellation = await request(
      baseUrl,
      `/api/bookings/${booking.body.reference}/cancel`,
      { method: 'POST', token: anotherAttendee.body.token }
    );
    assert.equal(privateCancellation.status, 404);
    assert.equal(privateCancellation.body.error.code, 'NOT_FOUND');
    const ownBookings = await request(baseUrl, '/api/bookings', { token: attendee.body.token });
    assert.deepEqual(ownBookings.body.bookings.map((item) => item.reference), [booking.body.reference]);
  });

  it('rejects an organizer trying to change another organizer event', async (context) => {
    const baseUrl = await startServer(context);
    const owner = await signup(baseUrl, 'event-owner@example.test', 'organizer');
    const other = await signup(baseUrl, 'other-organizer@example.test', 'organizer');
    const event = await request(baseUrl, '/api/events', {
      method: 'POST',
      token: owner.body.token,
      body: {
        title: 'Owned event',
        city: 'Lagos',
        venue: 'Hall',
        startsAt: '2027-06-15T17:00:00Z'
      }
    });
    const forbidden = await request(baseUrl, `/api/events/${event.body.id}/tiers`, {
      method: 'POST',
      token: other.body.token,
      body: { name: 'General', priceCents: 2500, capacity: 5 }
    });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.error.code, 'FORBIDDEN');
  });
});
