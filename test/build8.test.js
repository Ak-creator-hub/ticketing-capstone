import assert from 'node:assert/strict';
import { once } from 'node:events';
import { describe, it } from 'node:test';
import { createClock } from '../src/lib/clock.js';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createApp } from '../src/http/app.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService, WAITLIST_OFFER_MS } from '../src/services/waitlistService.js';
import { createMaintenanceJob } from '../src/jobs/maintenance.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const INITIAL_TIME = Date.UTC(2026, 0, 1, 12);
process.env.JWT_SECRET = 'build-8-test-secret-long-enough-for-hs256';

function expectCode(code) {
  return (error) => error instanceof DomainError && error.code === code;
}

async function createSystem(context, { capacity = 1, startsInMs = 10 * DAY_MS } = {}) {
  const repository = createSqliteRepository(':memory:');
  context.after(() => repository.close());
  const clock = createClock(INITIAL_TIME);
  const waitlistService = createWaitlistService(repository, { clock });
  const seatService = createSeatService(repository, waitlistService, { clock });
  const refunds = [];
  const paymentGateway = {
    async charge() {
      return { success: true };
    },
    async refund(request) {
      refunds.push(request);
      return { success: true };
    }
  };
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, paymentGateway, { clock, seatService });
  const maintenance = createMaintenanceJob(repository, { clock, seatService, waitlistService });
  const event = await eventService.createEvent('organizer', {
    title: 'Build 8 Event',
    city: 'Lagos',
    startsAt: new Date(INITIAL_TIME + startsInMs).toISOString()
  });
  const tier = await eventService.addTier('organizer', event.id, {
    name: 'General',
    capacity,
    priceCents: 101
  });
  await eventService.publishEvent('organizer', event.id);
  for (const id of ['attendee-a', 'attendee-b', 'attendee-c']) {
    await repository.createUser({
      id,
      email: `${id}@example.test`,
      passwordHash: 'test-hash',
      role: 'attendee'
    });
  }
  return {
    repository,
    clock,
    event,
    tier,
    bookingService,
    waitlistService,
    maintenance,
    refunds
  };
}

describe('Build 8 refunds and waitlists', () => {
  it('exposes joining, offers, refund cancellation, and acceptance through the API', async (context) => {
    const clock = createClock(INITIAL_TIME);
    const app = createApp({
      clock,
      repository: createMemoryRepository(),
      paymentGateway: {
        async charge() {
          return { success: true };
        },
        async refund() {
          return { success: true };
        }
      }
    });
    app.listen(0, '127.0.0.1');
    await once(app, 'listening');
    context.after(() => new Promise((resolve, reject) => {
      app.close((error) => error ? reject(error) : resolve());
    }));
    const baseUrl = `http://127.0.0.1:${app.address().port}`;
    async function request(route, { method = 'GET', token, body } = {}) {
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
    async function signup(email, role) {
      const response = await request('/api/auth/signup', {
        method: 'POST',
        body: { email, password: 'valid-password', role }
      });
      assert.equal(response.status, 201);
      return response.body.token;
    }

    const organizerToken = await signup('organizer-build8@example.test', 'organizer');
    const firstAttendeeToken = await signup('first-build8@example.test', 'attendee');
    const secondAttendeeToken = await signup('second-build8@example.test', 'attendee');
    const createdEvent = await request('/api/events', {
      method: 'POST',
      token: organizerToken,
      body: {
        title: 'API Waitlist Event',
        city: 'Lagos',
        startsAt: new Date(INITIAL_TIME + 10 * DAY_MS).toISOString()
      }
    });
    const createdTier = await request(`/api/events/${createdEvent.body.id}/tiers`, {
      method: 'POST',
      token: organizerToken,
      body: { name: 'General', capacity: 1, priceCents: 101 }
    });
    await request(`/api/events/${createdEvent.body.id}/publish`, {
      method: 'POST',
      token: organizerToken
    });
    const booking = await request('/api/bookings', {
      method: 'POST',
      token: firstAttendeeToken,
      body: { eventId: createdEvent.body.id, tierId: createdTier.body.id, quantity: 1 }
    });
    await request(`/api/bookings/${booking.body.reference}/pay`, {
      method: 'POST',
      token: firstAttendeeToken
    });
    const joined = await request('/api/waitlist', {
      method: 'POST',
      token: secondAttendeeToken,
      body: { eventId: createdEvent.body.id, tierId: createdTier.body.id }
    });
    assert.equal(joined.status, 201);

    const cancelled = await request(`/api/bookings/${booking.body.reference}/cancel`, {
      method: 'POST',
      token: firstAttendeeToken
    });
    assert.equal(cancelled.body.status, 'refunded');
    assert.equal(cancelled.body.refundCents, 101);
    const offers = await request('/api/waitlist/offers', { token: secondAttendeeToken });
    assert.equal(offers.body.offers[0].id, joined.body.id);
    const accepted = await request(`/api/waitlist/${joined.body.id}/accept`, {
      method: 'POST',
      token: secondAttendeeToken
    });
    assert.equal(accepted.body.status, 'pending');
  });

  it('calculates whole-cent refunds at every policy boundary', () => {
    const startsAt = INITIAL_TIME + 10 * DAY_MS;
    assert.equal(calculateRefund({ amountCents: 101, startsAt, now: startsAt - 7 * DAY_MS }), 101);
    assert.equal(calculateRefund({ amountCents: 101, startsAt, now: startsAt - (7 * DAY_MS - 60 * 60 * 1000) }), 50);
    assert.equal(calculateRefund({ amountCents: 101, startsAt, now: startsAt - 2 * DAY_MS }), 50);
    assert.equal(calculateRefund({ amountCents: 101, startsAt, now: startsAt - (2 * DAY_MS - 60 * 60 * 1000) }), 0);
    assert.throws(
      () => calculateRefund({ amountCents: 101, startsAt: INITIAL_TIME, now: INITIAL_TIME }),
      expectCode('EVENT_STARTED')
    );
  });

  it('refunds a paid booking and releases its seats once under concurrent cancellation', async (context) => {
    const system = await createSystem(context);
    const booking = await system.bookingService.createBooking('attendee-a', {
      eventId: system.event.id,
      tierId: system.tier.id,
      quantity: 1
    });
    await system.bookingService.pay(booking.reference, 'attendee-a');

    const results = await Promise.allSettled([
      system.bookingService.cancel(booking.reference, 'attendee-a'),
      system.bookingService.cancel(booking.reference, 'attendee-a')
    ]);

    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    assert.equal((await system.repository.getBookingByReference(booking.reference)).status, 'refunded');
    assert.equal((await system.repository.getTier(system.tier.id)).sold, 0);
    assert.deepEqual(system.refunds, [{ amountCents: 101 }]);
  });

  it('holds a freed seat for the first waitlisted attendee, then offers it to the next', async (context) => {
    const system = await createSystem(context);
    const booking = await system.bookingService.createBooking('attendee-c', {
      eventId: system.event.id,
      tierId: system.tier.id,
      quantity: 1
    });
    await system.bookingService.pay(booking.reference, 'attendee-c');
    const first = await system.waitlistService.join('attendee-a', {
      eventId: system.event.id,
      tierId: system.tier.id
    });
    const second = await system.waitlistService.join('attendee-b', {
      eventId: system.event.id,
      tierId: system.tier.id
    });
    const third = await system.waitlistService.join('attendee-c', {
      eventId: system.event.id,
      tierId: system.tier.id
    });

    await system.bookingService.cancel(booking.reference, 'attendee-c');
    assert.equal((await system.repository.getWaitlistEntry(first.id)).status, 'offered');
    assert.equal((await system.repository.getWaitlistEntry(second.id)).status, 'waiting');
    assert.equal((await system.repository.getWaitlistEntry(third.id)).status, 'waiting');
    assert.equal((await system.repository.getTier(system.tier.id)).sold, 1);
    await assert.rejects(
      system.bookingService.createBooking('attendee-b', {
        eventId: system.event.id,
        tierId: system.tier.id,
        quantity: 1
      }),
      expectCode('SOLD_OUT')
    );

    system.clock.advance(WAITLIST_OFFER_MS);
    await system.maintenance.run();
    assert.equal((await system.repository.getWaitlistEntry(first.id)).status, 'expired');
    assert.equal((await system.repository.getWaitlistEntry(second.id)).status, 'offered');
    assert.equal((await system.repository.getWaitlistEntry(third.id)).status, 'waiting');
    assert.equal((await system.repository.getTier(system.tier.id)).sold, 1);
    await assert.rejects(
      system.waitlistService.accept('attendee-a', first.id),
      expectCode('OFFER_EXPIRED')
    );

    const accepted = await system.waitlistService.accept('attendee-b', second.id);
    assert.equal(accepted.status, 'pending');
    assert.equal((await system.repository.getTier(system.tier.id)).sold, 1);
  });

  it('rejects joining before sellout and prevents duplicate waitlist entries', async (context) => {
    const system = await createSystem(context, { capacity: 2 });
    await assert.rejects(
      system.waitlistService.join('attendee-a', { eventId: system.event.id, tierId: system.tier.id }),
      expectCode('NOT_SOLD_OUT')
    );
    const booking = await system.bookingService.createBooking('attendee-c', {
      eventId: system.event.id,
      tierId: system.tier.id,
      quantity: 2
    });
    const entry = await system.waitlistService.join('attendee-a', {
      eventId: system.event.id,
      tierId: system.tier.id
    });
    await assert.rejects(
      system.waitlistService.join('attendee-a', { eventId: system.event.id, tierId: system.tier.id }),
      expectCode('ALREADY_ON_WAITLIST')
    );
    assert.equal(entry.status, 'waiting');
    assert.equal(booking.status, 'pending');
  });

  it('expires unpaid holds, releases seats, and rejects payment after the deadline', async (context) => {
    const system = await createSystem(context, { capacity: 2 });
    const pending = await system.bookingService.createBooking('attendee-a', {
      eventId: system.event.id,
      tierId: system.tier.id,
      quantity: 1
    });
    const paid = await system.bookingService.createBooking('attendee-b', {
      eventId: system.event.id,
      tierId: system.tier.id,
      quantity: 1
    });
    await system.bookingService.pay(paid.reference, 'attendee-b');

    system.clock.set(pending.holdExpiresAt);
    const result = await system.maintenance.run();

    assert.equal(result.expiredBookings, 1);
    assert.equal((await system.repository.getBookingByReference(pending.reference)).expiredAt, pending.holdExpiresAt);
    assert.equal((await system.repository.getBookingByReference(paid.reference)).status, 'paid');
    assert.equal((await system.repository.getTier(system.tier.id)).sold, 1);
    await assert.rejects(
      system.bookingService.pay(pending.reference, 'attendee-a'),
      expectCode('BOOKING_EXPIRED')
    );
  });
});
