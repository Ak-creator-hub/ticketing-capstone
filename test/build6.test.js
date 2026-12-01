import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createBooking, getEvent, listEvents, pay } from '../public/js/api.js';

describe('Build 6 mock API', () => {
  it('filters published events and identifies a sold-out tier', async () => {
    const result = await listEvents({
      city: 'lagos',
      maxPriceCents: 300000,
      onlyAvailable: true,
      sortBy: 'price'
    });
    assert.equal(result.events.some((event) => event.id === 'lagos-art'), false);
    assert.equal(result.events.some((event) => event.id === 'summer-sounds'), true);

    const event = await getEvent('lagos-art');
    const tier = event.tiers.find((item) => item.id === 'art-day-pass');
    assert.equal(tier.capacity - tier.sold, 0);
  });

  it('creates a pending booking and allows a declined card to be retried', async () => {
    const event = await getEvent('summer-sounds');
    const tier = event.tiers.find((item) => item.id === 'summer-general');
    const booking = await createBooking({
      eventId: event.id,
      tierId: tier.id,
      quantity: 2
    });

    assert.equal(booking.status, 'pending');
    assert.equal(booking.totalCents, tier.priceCents * 2);

    await assert.rejects(
      pay(booking.reference, { decline: true }),
      (error) => error.error.code === 'PAYMENT_DECLINED'
    );
    const paid = await pay(booking.reference, { decline: false });
    assert.equal(paid.status, 'paid');
    assert.equal(paid.reference, booking.reference);
  });

  it('rejects quantities above ten and sold-out bookings', async () => {
    await assert.rejects(
      createBooking({ eventId: 'summer-sounds', tierId: 'summer-general', quantity: 11 }),
      (error) => error.error.code === 'VALIDATION'
    );
    await assert.rejects(
      createBooking({ eventId: 'lagos-art', tierId: 'art-day-pass', quantity: 1 }),
      (error) => error.error.code === 'SOLD_OUT'
    );
  });
});
