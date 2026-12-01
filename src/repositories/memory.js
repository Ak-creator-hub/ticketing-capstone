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
    async getBookingByReference(reference) {
      const id = bookingReferences.get(reference);
      return id === undefined ? undefined : copy(bookings.get(id));
    },
    async listBookingsByUser(userId) {
      return [...bookings.values()].filter((booking) => booking.userId === userId).map(copy);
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
