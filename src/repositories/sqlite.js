import { openDatabase } from '../db/connection.js';
import { DomainError } from '../domain/errors.js';

function eventFromRow(row) {
  return row === undefined ? undefined : {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status
  };
}

function tierFromRow(row) {
  return row === undefined ? undefined : {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    capacity: row.capacity,
    priceCents: row.price_cents,
    sold: row.sold
  };
}

function bookingFromRow(row) {
  return row === undefined ? undefined : {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    totalCents: row.total_cents,
    status: row.status
  };
}

export function createSqliteRepository(databasePath) {
  const database = openDatabase(databasePath);
  const ensureUser = database.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)');
  const saveEvent = database.prepare(`
    INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      organizer_id = excluded.organizer_id,
      title = excluded.title,
      city = excluded.city,
      venue = excluded.venue,
      starts_at = excluded.starts_at,
      status = excluded.status
  `);
  const getEvent = database.prepare(`
    SELECT id, organizer_id, title, city, venue, starts_at, status
    FROM events WHERE id = ?
  `);
  const listEvents = database.prepare(`
    SELECT id, organizer_id, title, city, venue, starts_at, status
    FROM events
  `);
  const saveTier = database.prepare(`
    INSERT INTO ticket_tiers (id, event_id, name, capacity, price_cents, sold)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      event_id = excluded.event_id,
      name = excluded.name,
      capacity = excluded.capacity,
      price_cents = excluded.price_cents,
      sold = excluded.sold
  `);
  const getTier = database.prepare(`
    SELECT id, event_id, name, capacity, price_cents, sold
    FROM ticket_tiers WHERE id = ?
  `);
  const reserveTierSeats = database.prepare(`
    UPDATE ticket_tiers
    SET sold = sold + ?
    WHERE id = ? AND sold + ? <= capacity
  `);
  const listTiersForEvent = database.prepare(`
    SELECT id, event_id, name, capacity, price_cents, sold
    FROM ticket_tiers WHERE event_id = ?
  `);
  const saveBooking = database.prepare(`
    INSERT INTO bookings (id, reference, user_id, event_id, tier_id, quantity, total_cents, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      reference = excluded.reference,
      user_id = excluded.user_id,
      event_id = excluded.event_id,
      tier_id = excluded.tier_id,
      quantity = excluded.quantity,
      total_cents = excluded.total_cents,
      status = excluded.status
  `);
  const getBookingByReference = database.prepare(`
    SELECT id, reference, user_id, event_id, tier_id, quantity, total_cents, status
    FROM bookings WHERE reference = ?
  `);
  const hasBookingReference = database.prepare('SELECT 1 FROM bookings WHERE reference = ?');
  const listBookingsByUser = database.prepare(`
    SELECT id, reference, user_id, event_id, tier_id, quantity, total_cents, status
    FROM bookings WHERE user_id = ? ORDER BY rowid DESC
  `);
  const findUserByEmail = database.prepare(`
    SELECT id, email, password_hash, role FROM users WHERE email = ?
  `);
  const getUserById = database.prepare(`
    SELECT id, email, password_hash, role FROM users WHERE id = ?
  `);
  const createUser = database.prepare(`
    INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)
  `);

  function userFromRow(row) {
    return row === undefined ? undefined : {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      role: row.role
    };
  }

  return {
    async saveEvent(event) {
      ensureUser.run(event.organizerId);
      saveEvent.run(
        event.id,
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.startsAt,
        event.status
      );
      return structuredClone(event);
    },
    async getEvent(id) {
      return eventFromRow(getEvent.get(id));
    },
    async listEvents() {
      return listEvents.all().map(eventFromRow);
    },
    async saveTier(tier) {
      saveTier.run(tier.id, tier.eventId, tier.name, tier.capacity, tier.priceCents, tier.sold);
      return structuredClone(tier);
    },
    async reserveTierSeats(id, quantity) {
      return reserveTierSeats.run(quantity, id, quantity).changes === 1;
    },
    async getTier(id) {
      return tierFromRow(getTier.get(id));
    },
    async listTiersForEvent(eventId) {
      return listTiersForEvent.all(eventId).map(tierFromRow);
    },
    async saveBooking(booking) {
      ensureUser.run(booking.userId);
      saveBooking.run(
        booking.id,
        booking.reference,
        booking.userId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.totalCents,
        booking.status
      );
      return structuredClone(booking);
    },
    async getBookingByReference(reference) {
      return bookingFromRow(getBookingByReference.get(reference));
    },
    async listBookingsByUser(userId) {
      return listBookingsByUser.all(userId).map(bookingFromRow);
    },
    async hasBookingReference(reference) {
      return hasBookingReference.get(reference) !== undefined;
    },
    async findUserByEmail(email) {
      return userFromRow(findUserByEmail.get(email));
    },
    async getUserById(id) {
      return userFromRow(getUserById.get(id));
    },
    async createUser(user) {
      try {
        createUser.run(user.id, user.email, user.passwordHash, user.role);
      } catch (error) {
        if (error.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE') {
          throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists.');
        }
        throw error;
      }
      return structuredClone(user);
    },
    close() {
      database.close();
    }
  };
}
