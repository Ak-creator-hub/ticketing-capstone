import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DomainError } from '../src/domain/errors.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

describe('SQLite booking reservations', () => {
  it('lets exactly one of 50 simultaneous requests reserve the last seat', async () => {
    const repository = createSqliteRepository(':memory:');

    try {
      const eventService = createEventService(repository);
      const bookingService = createBookingService(repository, {
        async charge() {
          return { success: true };
        }
      });
      const event = await eventService.createEvent('organizer-1', {
        title: 'Last Seat Test',
        city: 'Lagos',
        startsAt: '2027-06-15T17:00:00Z'
      });
      const tier = await eventService.addTier('organizer-1', event.id, {
        name: 'General',
        capacity: 1,
        priceCents: 2500
      });
      await eventService.publishEvent('organizer-1', event.id);

      const results = await Promise.all(
        Array.from({ length: 50 }, (_, index) =>
          bookingService.createBooking(`attendee-${index + 1}`, {
            eventId: event.id,
            tierId: tier.id,
            quantity: 1
          }).then((booking) => ({ booking })).catch((error) => {
            if (error instanceof DomainError && error.code === 'SOLD_OUT') {
              return { error };
            }
            throw error;
          })
        )
      );

      assert.equal(results.filter((result) => result.booking).length, 1);
      assert.equal(results.filter((result) => result.error?.code === 'SOLD_OUT').length, 49);
      assert.equal((await repository.getTier(tier.id)).sold, 1);
    } finally {
      repository.close();
    }
  });
});
