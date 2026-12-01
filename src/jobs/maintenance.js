import { createSeatService } from '../services/seatService.js';
import { createWaitlistService } from '../services/waitlistService.js';
import { systemClock } from '../lib/clock.js';

export function createMaintenanceJob(repository, {
  clock = systemClock,
  seatService,
  waitlistService
} = {}) {
  const resolvedWaitlistService = waitlistService ?? createWaitlistService(repository, { clock });
  const resolvedSeatService = seatService ?? createSeatService(repository, resolvedWaitlistService, { clock });

  return {
    async run() {
      const expiredOffers = await resolvedWaitlistService.expireOffers();
      const expiredBookings = await resolvedSeatService.expirePendingBookings();
      return { expiredOffers, expiredBookings };
    }
  };
}
