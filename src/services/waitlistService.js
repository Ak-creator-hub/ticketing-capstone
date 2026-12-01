import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { systemClock } from '../lib/clock.js';
import { BOOKING_HOLD_MS } from './seatService.js';

export const WAITLIST_OFFER_MS = 10 * 60 * 1000;

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${label} must be a non-empty string.`);
  }
  return value.trim();
}

export function createWaitlistService(repository, {
  clock = systemClock,
  offerDurationMs = WAITLIST_OFFER_MS,
  bookingHoldMs = BOOKING_HOLD_MS
} = {}) {
  async function offerNext(tierId, now = clock.now()) {
    return repository.offerNextWaitlistEntry(tierId, now, now + offerDurationMs);
  }

  async function expireOffers() {
    const now = clock.now();
    const expiredOffers = await repository.listExpiredWaitlistOffers(now);
    for (const offer of expiredOffers) {
      const released = await repository.expireWaitlistOffer(offer.id, now);
      if (released) await offerNext(released.tierId, now);
    }
    return expiredOffers.length;
  }

  return {
    async join(userId, details) {
      requireNonEmptyString(userId, 'User ID');
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'Waitlist request must be an object.');
      }
      const eventId = requireNonEmptyString(details.eventId, 'Event ID');
      const tierId = requireNonEmptyString(details.tierId, 'Ticket tier ID');
      const quantity = details.quantity === undefined ? 1 : details.quantity;
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError('VALIDATION', 'Waitlist quantity must be between 1 and 10.');
      }
      const event = await repository.getEvent(eventId);
      if (!event || event.status !== 'published') {
        throw new DomainError('NOT_FOUND', 'Event was not found.');
      }

      return repository.createWaitlistEntry({
        id: newId(),
        eventId,
        tierId,
        userId,
        quantity,
        createdAt: clock.now(),
        status: 'waiting'
      });
    },

    async listOffers(userId) {
      requireNonEmptyString(userId, 'User ID');
      const offers = await repository.listActiveWaitlistOffers(userId);
      const detailedOffers = [];
      for (const offer of offers) {
        const event = await repository.getEvent(offer.eventId);
        const tier = await repository.getTier(offer.tierId);
        detailedOffers.push({
          ...offer,
          eventTitle: event?.title ?? 'Event',
          tierName: tier?.name ?? 'Ticket tier',
          priceCents: tier?.priceCents
        });
      }
      return detailedOffers;
    },

    async offerFreedSeats(tierId) {
      await expireOffers();
      return offerNext(tierId);
    },

    async expireOffers() {
      return expireOffers();
    },

    async accept(userId, offerId) {
      requireNonEmptyString(userId, 'User ID');
      requireNonEmptyString(offerId, 'Offer ID');
      const entry = await repository.getWaitlistEntry(offerId);
      if (!entry || entry.userId !== userId) {
        throw new DomainError('NOT_FOUND', 'Waitlist offer was not found.');
      }
      if (entry.status === 'expired' && entry.offerExpiresAt <= clock.now()) {
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired.');
      }
      if (entry.status !== 'offered') {
        throw new DomainError('INVALID_TRANSITION', 'This waitlist offer is no longer available.');
      }

      const tier = await repository.getTier(entry.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier was not found.');
      const now = clock.now();
      let reference;
      do {
        reference = newReference();
      } while (await repository.hasBookingReference(reference));
      const booking = {
        id: newId(),
        reference,
        userId,
        eventId: entry.eventId,
        tierId: entry.tierId,
        quantity: entry.quantity,
        totalCents: tier.priceCents * entry.quantity,
        status: 'pending',
        createdAt: now,
        holdExpiresAt: now + bookingHoldMs
      };
      if (!Number.isSafeInteger(booking.totalCents)) {
        throw new DomainError('VALIDATION', 'Booking total must fit in a safe whole number of cents.');
      }
      const result = await repository.acceptWaitlistOffer(offerId, userId, now, booking);
      if (result.status === 'expired') {
        await offerNext(result.tierId, now);
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired.');
      }
      if (result.status !== 'accepted') {
        throw new DomainError('INVALID_TRANSITION', 'This waitlist offer is no longer available.');
      }
      return result.booking;
    }
  };
}
