import { DomainError } from '../domain/errors.js';
import { systemClock } from '../lib/clock.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

export function createCheckinService(repository, {
  clock = systemClock,
  ticketTokenSecret = process.env.TICKET_TOKEN_SECRET
} = {}) {
  return {
    async checkIn(details) {
      if (details === null || typeof details !== 'object' || Array.isArray(details)) {
        throw new DomainError('VALIDATION', 'A ticket code and event ID are required.');
      }
      const { code, eventId } = details;
      if (
        typeof code !== 'string' ||
        code.trim() === '' ||
        typeof eventId !== 'string' ||
        eventId.trim() === ''
      ) {
        throw new DomainError('VALIDATION', 'A ticket code and event ID are required.');
      }

      let ticket;
      try {
        ticket = verifyTicketToken(code.trim(), { secret: ticketTokenSecret });
      } catch {
        throw new DomainError('INVALID', 'This ticket code is invalid.');
      }

      const checkedInAt = clock.now();
      const updated = await repository.checkInBooking(
        ticket.reference,
        eventId.trim(),
        checkedInAt
      );
      if (updated) {
        return {
          reference: ticket.reference,
          eventId: eventId.trim(),
          checkedInAt
        };
      }

      const booking = await repository.getBookingByReference(ticket.reference);
      if (!booking || booking.eventId !== eventId.trim()) {
        throw new DomainError('INVALID', 'This ticket code is invalid for this event.');
      }
      if (booking.status === 'checked_in') {
        const firstUsedAt = Number.isFinite(booking.checkedInAt)
          ? new Date(booking.checkedInAt).toISOString()
          : 'an unknown time';
        throw new DomainError(
          'DUPLICATE_SCAN',
          `This ticket was already used at ${firstUsedAt}.`
        );
      }
      throw new DomainError('INVALID', 'This ticket is not valid for check-in.');
    }
  };
}
