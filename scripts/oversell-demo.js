import { DomainError } from '../src/domain/errors.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createEventService } from '../src/services/eventService.js';

const repository = createSqliteRepository(':memory:');

try {
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, {
    async charge() {
      return { success: true };
    }
  });

  const event = await eventService.createEvent('demo-organizer', {
    title: 'Last Seat Race',
    city: 'Lagos',
    venue: 'City Hall',
    startsAt: '2027-06-15T17:00:00Z'
  });
  const tier = await eventService.addTier('demo-organizer', event.id, {
    name: 'Last seat',
    capacity: 1,
    priceCents: 2500
  });
  await eventService.publishEvent('demo-organizer', event.id);

  const results = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      bookingService.createBooking(`demo-attendee-${index + 1}`, {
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
  const successfulBookings = results.filter((result) => result.booking);
  const seatsReservedByBookings = successfulBookings.reduce(
    (total, { booking }) => total + booking.quantity,
    0
  );
  const storedTier = await repository.getTier(tier.id);

  console.log(`Booking requests succeeded: ${successfulBookings.length}/50.`);
  console.log(`Seats reserved by successful bookings: ${seatsReservedByBookings}.`);
  console.log(`Inventory counter: ${storedTier.sold}/${storedTier.capacity}.`);
} finally {
  repository.close();
}
