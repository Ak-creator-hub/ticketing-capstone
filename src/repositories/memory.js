import { DomainError } from '../domain/errors.js';

function copy(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryRepository() {
  const events = new Map();
  const tiers = new Map();
  const bookings = new Map();
  const bookingReferences = new Map();
  const users = new Map();
  const usersByEmail = new Map();
  const waitlistEntries = new Map();

  return {
    async saveEvent(event) {
      events.set(event.id, copy(event));
      return copy(event);
    },
    async getEvent(id) {
      return copy(events.get(id));
    },
    async listEvents() {
      return [...events.values()].map(copy);
    },
    async saveTier(tier) {
      tiers.set(tier.id, copy(tier));
      return copy(tier);
    },
    async reserveTierSeats(id, quantity) {
      const tier = tiers.get(id);
      if (!tier || tier.sold + quantity > tier.capacity) {
        return false;
      }
      tier.sold += quantity;
      return true;
    },
    async getTier(id) {
      return copy(tiers.get(id));
    },
    async listTiersForEvent(eventId) {
      return [...tiers.values()].filter((tier) => tier.eventId === eventId).map(copy);
    },
    async saveBooking(booking) {
      bookings.set(booking.id, copy(booking));
      bookingReferences.set(booking.reference, booking.id);
      return copy(booking);
    },
    async claimBookingRefund(reference, amountCents) {
      const id = bookingReferences.get(reference);
      const booking = id === undefined ? undefined : bookings.get(id);
      if (!booking || booking.status !== 'paid' || booking.refundClaimed) return false;
      booking.refundClaimed = true;
      booking.refundCents = amountCents;
      return true;
    },
    async releaseBookingRefundClaim(reference) {
      const id = bookingReferences.get(reference);
      const booking = id === undefined ? undefined : bookings.get(id);
      if (!booking || booking.status !== 'paid' || !booking.refundClaimed) return false;
      booking.refundClaimed = false;
      booking.refundCents = undefined;
      return true;
    },
    async completeBookingCancellation(reference, expectedStatus, nextStatus, {
      expiredAt,
      refundCents
    } = {}) {
      const id = bookingReferences.get(reference);
      const booking = id === undefined ? undefined : bookings.get(id);
      if (!booking || booking.status !== expectedStatus) return undefined;
      const tier = tiers.get(booking.tierId);
      if (!tier || tier.sold < booking.quantity) {
        throw new DomainError('INVALID_STATE', 'Booking seats could not be released.');
      }
      tier.sold -= booking.quantity;
      booking.status = nextStatus;
      if (expiredAt !== undefined) booking.expiredAt = expiredAt;
      if (refundCents !== undefined) booking.refundCents = refundCents;
      if (nextStatus === 'refunded') booking.refundClaimed = false;
      return { booking: copy(booking), tierId: tier.id, quantity: booking.quantity };
    },
    async listExpiredPendingBookings(now) {
      return [...bookings.values()]
        .filter((booking) => booking.status === 'pending' && booking.holdExpiresAt <= now)
        .map(copy);
    },
    async getBookingByReference(reference) {
      const id = bookingReferences.get(reference);
      return id === undefined ? undefined : copy(bookings.get(id));
    },
    async checkInBooking(reference, eventId, checkedInAt) {
      const id = bookingReferences.get(reference);
      const booking = id === undefined ? undefined : bookings.get(id);
      if (!booking || booking.eventId !== eventId || booking.status !== 'paid') return false;
      booking.status = 'checked_in';
      booking.checkedInAt = checkedInAt;
      return true;
    },
    async listBookingsByUser(userId) {
      return [...bookings.values()].filter((booking) => booking.userId === userId).map(copy);
    },
    async createWaitlistEntry(entry) {
      const tier = tiers.get(entry.tierId);
      if (!tier || tier.eventId !== entry.eventId) {
        throw new DomainError('NOT_FOUND', 'Ticket tier was not found.');
      }
      if (tier.sold < tier.capacity) {
        throw new DomainError('NOT_SOLD_OUT', 'Join the waitlist only when the tier is sold out.');
      }
      const duplicate = [...waitlistEntries.values()].some((existing) =>
        existing.tierId === entry.tierId &&
        existing.userId === entry.userId &&
        ['waiting', 'offered'].includes(existing.status)
      );
      if (duplicate) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist.');
      }
      waitlistEntries.set(entry.id, copy(entry));
      return copy(entry);
    },
    async getWaitlistEntry(id) {
      return copy(waitlistEntries.get(id));
    },
    async offerNextWaitlistEntry(tierId, now, offerExpiresAt) {
      const tier = tiers.get(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier was not found.');
      const activeOffer = [...waitlistEntries.values()].find((entry) =>
        entry.tierId === tierId && entry.status === 'offered'
      );
      if (activeOffer) return copy(activeOffer);

      const next = [...waitlistEntries.values()]
        .filter((entry) => entry.tierId === tierId && entry.status === 'waiting')
        .sort((left, right) => left.createdAt - right.createdAt)[0];
      if (!next || tier.capacity - tier.sold < next.quantity) return undefined;

      tier.sold += next.quantity;
      next.status = 'offered';
      next.offeredAt = now;
      next.offerExpiresAt = offerExpiresAt;
      return copy(next);
    },
    async listActiveWaitlistOffers(userId) {
      return [...waitlistEntries.values()]
        .filter((entry) => entry.userId === userId && entry.status === 'offered')
        .map(copy);
    },
    async expireWaitlistOffer(id, now) {
      const entry = waitlistEntries.get(id);
      if (!entry || entry.status !== 'offered' || entry.offerExpiresAt > now) return undefined;
      const tier = tiers.get(entry.tierId);
      if (!tier || tier.sold < entry.quantity) {
        throw new DomainError('INVALID_STATE', 'Waitlist offer seats could not be released.');
      }
      tier.sold -= entry.quantity;
      entry.status = 'expired';
      return { tierId: entry.tierId, quantity: entry.quantity };
    },
    async listExpiredWaitlistOffers(now) {
      return [...waitlistEntries.values()]
        .filter((entry) => entry.status === 'offered' && entry.offerExpiresAt <= now)
        .map(copy);
    },
    async acceptWaitlistOffer(id, userId, now, booking) {
      const entry = waitlistEntries.get(id);
      if (!entry || entry.userId !== userId) return { status: 'not_found' };
      if (entry.status !== 'offered') return { status: 'not_offered' };
      if (entry.offerExpiresAt <= now) {
        const tier = tiers.get(entry.tierId);
        if (!tier || tier.sold < entry.quantity) {
          throw new DomainError('INVALID_STATE', 'Waitlist offer seats could not be released.');
        }
        tier.sold -= entry.quantity;
        entry.status = 'expired';
        return { status: 'expired', tierId: entry.tierId };
      }
      entry.status = 'accepted';
      entry.bookingReference = booking.reference;
      bookings.set(booking.id, copy(booking));
      bookingReferences.set(booking.reference, booking.id);
      return { status: 'accepted', booking: copy(booking), tierId: entry.tierId };
    },
    async hasBookingReference(reference) {
      return bookingReferences.has(reference);
    },
    async findUserByEmail(email) {
      const id = usersByEmail.get(email);
      return id === undefined ? undefined : copy(users.get(id));
    },
    async getUserById(id) {
      return copy(users.get(id));
    },
    async createUser(user) {
      if (usersByEmail.has(user.email)) {
        throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.');
      }
      users.set(user.id, copy(user));
      usersByEmail.set(user.email, user.id);
      return copy(user);
    }
  };
}
