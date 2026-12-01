import { cancelBooking, getEvent, getCurrentUser, listMyBookings } from '../api.js';
import { clearSession, redirectToLogin } from '../session.js';
import { el, formatPriceCents } from '../ui.js';

const statusRoot = document.querySelector('#status');
const listRoot = document.querySelector('#ticket-list');

async function loadTickets() {
  statusRoot.textContent = 'Loading your tickets...';
  try {
    const user = await getCurrentUser();
    if (user.role !== 'attendee') {
      statusRoot.textContent = 'This page is for attendee accounts.';
      return;
    }
    const { bookings } = await listMyBookings();
    listRoot.replaceChildren();
    if (bookings.length === 0) {
      statusRoot.textContent = 'You have no bookings yet.';
      return;
    }
    statusRoot.textContent = '';

    for (const booking of bookings) {
      let event;
      try {
        event = await getEvent(booking.eventId);
      } catch {
        event = null;
      }
      const card = el('article', { className: 'event-card' }, [
        el('h2', {}, [event?.title ?? 'Event']),
        el('p', {}, [`Booking reference: ${booking.reference}`]),
        el('p', {}, [`${booking.quantity} ticket(s) - ${formatPriceCents(booking.totalCents)}`]),
        el('p', {}, [`Status: ${booking.status}`])
      ]);
      if (booking.status === 'pending') {
        card.append(el('button', {
          type: 'button',
          className: 'secondary-button',
          onClick: async () => {
            statusRoot.textContent = 'Cancelling booking...';
            try {
              await cancelBooking(booking.reference);
              await loadTickets();
            } catch (error) {
              statusRoot.textContent = error.error?.message ?? 'Could not cancel booking.';
            }
          }
        }, ['Cancel booking']));
      }
      listRoot.append(card);
    }
  } catch (error) {
    if (error.error?.code === 'UNAUTHENTICATED') {
      clearSession();
      redirectToLogin();
      return;
    }
    statusRoot.textContent = error.error?.message ?? 'Could not load your tickets.';
  }
}

loadTickets();
