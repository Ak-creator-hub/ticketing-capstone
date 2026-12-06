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
    status: row.status,
    createdAt: row.created_at,
    holdExpiresAt: row.hold_expires_at,
    expiredAt: row.expired_at,
    refundCents: row.refund_cents,
    refundClaimed: Boolean(row.refund_claimed),
    checkedInAt: row.checked_in_at
  };
}

function waitlistEntryFromRow(row) {
  return row === undefined ? undefined : {
    id: row.id,
    eventId: row.event_id,
    tierId: row.tier_id,
    userId: row.user_id,
    quantity: row.quantity,
    createdAt: row.created_at,
    status: row.status,
    offeredAt: row.offered_at,
    offerExpiresAt: row.offer_expires_at,
    bookingReference: row.booking_reference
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
    INSERT INTO bookings
      (id, reference, user_id, event_id, tier_id, quantity, total_cents, status, created_at, hold_expires_at, expired_at, refund_cents, refund_claimed, checked_in_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      reference = excluded.reference,
      user_id = excluded.user_id,
      event_id = excluded.event_id,
      tier_id = excluded.tier_id,
      quantity = excluded.quantity,
      total_cents = excluded.total_cents,
      status = excluded.status,
      created_at = excluded.created_at,
      hold_expires_at = excluded.hold_expires_at,
      expired_at = excluded.expired_at,
      refund_cents = excluded.refund_cents,
      refund_claimed = excluded.refund_claimed,
      checked_in_at = excluded.checked_in_at
  `);
  const getBookingByReference = database.prepare(`
    SELECT id, reference, user_id, event_id, tier_id, quantity, total_cents, status,
      created_at, hold_expires_at, expired_at, refund_cents, refund_claimed, checked_in_at
    FROM bookings WHERE reference = ?
  `);
  const hasBookingReference = database.prepare('SELECT 1 FROM bookings WHERE reference = ?');
  const listBookingsByUser = database.prepare(`
    SELECT id, reference, user_id, event_id, tier_id, quantity, total_cents, status,
      created_at, hold_expires_at, expired_at, refund_cents, refund_claimed, checked_in_at
    FROM bookings WHERE user_id = ? ORDER BY rowid DESC
  `);
  const waitlistColumns = `
    id, event_id, tier_id, user_id, quantity, created_at, status,
    offered_at, offer_expires_at, booking_reference
  `;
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

  function runTransaction(action) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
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
        booking.status,
        booking.createdAt ?? 0,
        booking.holdExpiresAt ?? Number.MAX_SAFE_INTEGER,
        booking.expiredAt ?? null,
        booking.refundCents ?? null,
        booking.refundClaimed ? 1 : 0,
        booking.checkedInAt ?? null
      );
      return structuredClone(booking);
    },
    async checkInBooking(reference, eventId, checkedInAt) {
      return database.prepare(`
        UPDATE bookings SET status = 'checked_in', checked_in_at = ?
        WHERE reference = ? AND event_id = ? AND status = 'paid'
      `).run(checkedInAt, reference, eventId).changes === 1;
    },
    async claimBookingRefund(reference, amountCents) {
      return database.prepare(`
        UPDATE bookings SET refund_claimed = 1, refund_cents = ?
        WHERE reference = ? AND status = 'paid' AND refund_claimed = 0
      `).run(amountCents, reference).changes === 1;
    },
    async releaseBookingRefundClaim(reference) {
      return database.prepare(`
        UPDATE bookings SET refund_claimed = 0, refund_cents = NULL
        WHERE reference = ? AND status = 'paid' AND refund_claimed = 1
      `).run(reference).changes === 1;
    },
    async completeBookingCancellation(reference, expectedStatus, nextStatus, {
      expiredAt,
      refundCents
    } = {}) {
      return runTransaction(() => {
        const row = getBookingByReference.get(reference);
        if (!row || row.status !== expectedStatus) return undefined;
        const changed = database.prepare(`
          UPDATE bookings
          SET status = ?, expired_at = COALESCE(?, expired_at),
            refund_cents = COALESCE(?, refund_cents),
            refund_claimed = CASE WHEN ? = 'refunded' THEN 0 ELSE refund_claimed END
          WHERE reference = ? AND status = ?
        `).run(nextStatus, expiredAt ?? null, refundCents ?? null, nextStatus, reference, expectedStatus).changes;
        if (changed !== 1) return undefined;
        const released = database.prepare(`
          UPDATE ticket_tiers SET sold = sold - ?
          WHERE id = ? AND sold >= ?
        `).run(row.quantity, row.tier_id, row.quantity).changes;
        if (released !== 1) {
          throw new DomainError('INVALID_STATE', 'Booking seats could not be released.');
        }
        const booking = bookingFromRow(getBookingByReference.get(reference));
        return { booking, tierId: row.tier_id, quantity: row.quantity };
      });
    },
    async listExpiredPendingBookings(now) {
      return database.prepare(`
        SELECT id, reference, user_id, event_id, tier_id, quantity, total_cents, status,
          created_at, hold_expires_at, expired_at, refund_cents, refund_claimed, checked_in_at
        FROM bookings WHERE status = 'pending' AND hold_expires_at <= ?
        ORDER BY hold_expires_at, rowid
      `).all(now).map(bookingFromRow);
    },
    async getBookingByReference(reference) {
      return bookingFromRow(getBookingByReference.get(reference));
    },
    async listBookingsByUser(userId) {
      return listBookingsByUser.all(userId).map(bookingFromRow);
    },
    async createWaitlistEntry(entry) {
      return runTransaction(() => {
        const tier = getTier.get(entry.tierId);
        if (!tier || tier.event_id !== entry.eventId) {
          throw new DomainError('NOT_FOUND', 'Ticket tier was not found.');
        }
        if (tier.sold < tier.capacity) {
          throw new DomainError('NOT_SOLD_OUT', 'Join the waitlist only when the tier is sold out.');
        }
        const duplicate = database.prepare(`
          SELECT 1 FROM waitlist_entries
          WHERE tier_id = ? AND user_id = ? AND status IN ('waiting', 'offered')
        `).get(entry.tierId, entry.userId);
        if (duplicate) {
          throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist.');
        }
        database.prepare(`
          INSERT INTO waitlist_entries
            (id, event_id, tier_id, user_id, quantity, created_at, status)
          VALUES (?, ?, ?, ?, ?, ?, 'waiting')
        `).run(entry.id, entry.eventId, entry.tierId, entry.userId, entry.quantity, entry.createdAt);
        return structuredClone(entry);
      });
    },
    async getWaitlistEntry(id) {
      return waitlistEntryFromRow(database.prepare(`
        SELECT ${waitlistColumns} FROM waitlist_entries WHERE id = ?
      `).get(id));
    },
    async offerNextWaitlistEntry(tierId, now, offerExpiresAt) {
      return runTransaction(() => {
        const active = database.prepare(`
          SELECT ${waitlistColumns} FROM waitlist_entries
          WHERE tier_id = ? AND status = 'offered' ORDER BY rowid LIMIT 1
        `).get(tierId);
        if (active) return waitlistEntryFromRow(active);

        const tier = getTier.get(tierId);
        if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier was not found.');
        const next = database.prepare(`
          SELECT ${waitlistColumns} FROM waitlist_entries
          WHERE tier_id = ? AND status = 'waiting'
          ORDER BY created_at, rowid LIMIT 1
        `).get(tierId);
        if (!next || tier.capacity - tier.sold < next.quantity) return undefined;

        const reserved = database.prepare(`
          UPDATE ticket_tiers SET sold = sold + ?
          WHERE id = ? AND sold + ? <= capacity
        `).run(next.quantity, tierId, next.quantity).changes;
        if (reserved !== 1) return undefined;
        const updated = database.prepare(`
          UPDATE waitlist_entries SET status = 'offered', offered_at = ?, offer_expires_at = ?
          WHERE id = ? AND status = 'waiting'
        `).run(now, offerExpiresAt, next.id).changes;
        if (updated !== 1) {
          throw new DomainError('INVALID_STATE', 'Waitlist entry could not be offered.');
        }
        return waitlistEntryFromRow(database.prepare(`
          SELECT ${waitlistColumns} FROM waitlist_entries WHERE id = ?
        `).get(next.id));
      });
    },
    async listActiveWaitlistOffers(userId) {
      return database.prepare(`
        SELECT ${waitlistColumns} FROM waitlist_entries
        WHERE user_id = ? AND status = 'offered' ORDER BY offered_at, rowid
      `).all(userId).map(waitlistEntryFromRow);
    },
    async listExpiredWaitlistOffers(now) {
      return database.prepare(`
        SELECT ${waitlistColumns} FROM waitlist_entries
        WHERE status = 'offered' AND offer_expires_at <= ?
        ORDER BY offer_expires_at, rowid
      `).all(now).map(waitlistEntryFromRow);
    },
    async expireWaitlistOffer(id, now) {
      return runTransaction(() => {
        const entry = database.prepare(`
          SELECT ${waitlistColumns} FROM waitlist_entries
          WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?
        `).get(id, now);
        if (!entry) return undefined;
        const released = database.prepare(`
          UPDATE ticket_tiers SET sold = sold - ?
          WHERE id = ? AND sold >= ?
        `).run(entry.quantity, entry.tier_id, entry.quantity).changes;
        if (released !== 1) {
          throw new DomainError('INVALID_STATE', 'Waitlist offer seats could not be released.');
        }
        database.prepare(`
          UPDATE waitlist_entries SET status = 'expired'
          WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?
        `).run(id, now);
        return { tierId: entry.tier_id, quantity: entry.quantity };
      });
    },
    async acceptWaitlistOffer(id, userId, now, booking) {
      return runTransaction(() => {
        const entry = database.prepare(`
          SELECT ${waitlistColumns} FROM waitlist_entries WHERE id = ?
        `).get(id);
        if (!entry || entry.user_id !== userId) return { status: 'not_found' };
        if (entry.status !== 'offered') return { status: 'not_offered' };
        if (entry.offer_expires_at <= now) {
          const released = database.prepare(`
            UPDATE ticket_tiers SET sold = sold - ?
            WHERE id = ? AND sold >= ?
          `).run(entry.quantity, entry.tier_id, entry.quantity).changes;
          if (released !== 1) {
            throw new DomainError('INVALID_STATE', 'Waitlist offer seats could not be released.');
          }
          database.prepare(`
            UPDATE waitlist_entries SET status = 'expired'
            WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?
          `).run(id, now);
          return { status: 'expired', tierId: entry.tier_id };
        }
        ensureUser.run(booking.userId);
        saveBooking.run(
          booking.id,
          booking.reference,
          booking.userId,
          booking.eventId,
          booking.tierId,
          booking.quantity,
          booking.totalCents,
          booking.status,
          booking.createdAt,
          booking.holdExpiresAt,
          booking.expiredAt ?? null,
          booking.refundCents ?? null,
          booking.refundClaimed ? 1 : 0,
          booking.checkedInAt ?? null
        );
        database.prepare(`
          UPDATE waitlist_entries SET status = 'accepted', booking_reference = ?
          WHERE id = ? AND status = 'offered'
        `).run(booking.reference, id);
        return { status: 'accepted', booking: structuredClone(booking), tierId: entry.tier_id };
      });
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
