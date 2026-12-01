import { systemClock } from '../lib/clock.js';

export const BOOKING_HOLD_MS = 10 * 60 * 1000;

export function createSeatService(repository, waitlistService, {
  clock = systemClock
} = {}) {
  return {
    async releaseBooking(reference, expectedStatus, nextStatus, options = {}) {
      const released = await repository.completeBookingCancellation(
        reference,
        expectedStatus,
        nextStatus,
        {
          expiredAt: options.expired ? clock.now() : undefined,
          refundCents: options.refundCents
        }
      );
      if (!released) return undefined;
      await waitlistService.offerFreedSeats(released.tierId);
      return released.booking;
    },

    async expirePendingBookings() {
      const now = clock.now();
      const expiredBookings = await repository.listExpiredPendingBookings(now);
      let expiredCount = 0;
      for (const booking of expiredBookings) {
        const expired = await this.releaseBooking(
          booking.reference,
          'pending',
          'cancelled',
          { expired: true }
        );
        if (expired) expiredCount += 1;
      }
      return expiredCount;
    }
  };
}
