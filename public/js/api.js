import { mockEvents } from './mockData.js';

const bookings = new Map();
let bookingNumber = 0;

function clone(value) {
  return structuredClone(value);
}

function eventSummary(event) {
  const tiers = event.tiers;
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    status: event.status,
    tierCount: tiers.length,
    minPriceCents: tiers.length ? Math.min(...tiers.map((tier) => tier.priceCents)) : null,
    seatsLeft: tiers.reduce((sum, tier) => sum + tier.capacity - tier.sold, 0)
  };
}

function mergeSort(items, compare) {
  if (items.length < 2) return [...items];
  const middle = Math.floor(items.length / 2);
  const left = mergeSort(items.slice(0, middle), compare);
  const right = mergeSort(items.slice(middle), compare);
  const result = [];
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    if (compare(left[leftIndex], right[rightIndex]) <= 0) {
      result.push(left[leftIndex++]);
    } else {
      result.push(right[rightIndex++]);
    }
  }
  return result.concat(left.slice(leftIndex), right.slice(rightIndex));
}

function apiError(code, message) {
  return { error: { code, message } };
}

export async function listEvents(criteria = {}) {
  const q = String(criteria.q ?? '').trim().toLowerCase();
  const city = String(criteria.city ?? '').trim().toLowerCase();
  const maxPriceCents = criteria.maxPriceCents;
  let items = mockEvents.filter((event) => event.status === 'published').map(eventSummary);

  if (q) {
    items = items.filter((event) =>
      `${event.title} ${event.venue}`.toLowerCase().includes(q)
    );
  }
  if (city) {
    items = items.filter((event) => event.city.toLowerCase() === city);
  }
  if (maxPriceCents !== undefined && maxPriceCents !== '') {
    const maxPrice = Number(maxPriceCents);
    if (!Number.isSafeInteger(maxPrice) || maxPrice < 0) {
      throw apiError('VALIDATION', 'maxPriceCents must be a non-negative whole number.');
    }
    items = items.filter((event) => event.minPriceCents !== null && event.minPriceCents <= maxPrice);
  }
  if (criteria.onlyAvailable === true || criteria.onlyAvailable === 'true') {
    items = items.filter((event) => event.seatsLeft > 0);
  }

  const sortBy = criteria.sortBy ?? 'date';
  const compareText = (left, right) => left.localeCompare(right, 'en');
  const sorters = {
    date: (left, right) => new Date(left.startsAt) - new Date(right.startsAt) || compareText(left.title, right.title),
    price: (left, right) => (left.minPriceCents ?? Infinity) - (right.minPriceCents ?? Infinity) || compareText(left.title, right.title),
    availability: (left, right) => right.seatsLeft - left.seatsLeft || compareText(left.title, right.title)
  };
  if (!Object.hasOwn(sorters, sortBy)) {
    throw apiError('VALIDATION', 'Unknown event sort option.');
  }
  return { events: mergeSort(items, sorters[sortBy]) };
}

export async function getEvent(eventId) {
  const event = mockEvents.find((item) => item.id === eventId);
  if (!event) throw apiError('NOT_FOUND', `Event "${eventId}" was not found.`);
  return clone(event);
}

export async function createBooking(details) {
  if (!details || typeof details !== 'object') {
    throw apiError('VALIDATION', 'Booking request must be an object.');
  }
  const event = mockEvents.find((item) => item.id === details.eventId);
  if (!event) throw apiError('NOT_FOUND', `Event "${details.eventId}" was not found.`);
  const tier = event.tiers.find((item) => item.id === details.tierId);
  if (!tier) throw apiError('NOT_FOUND', `Ticket tier "${details.tierId}" was not found.`);
  if (!Number.isSafeInteger(details.quantity) || details.quantity < 1 || details.quantity > 10) {
    throw apiError('VALIDATION', 'A booking must contain between 1 and 10 tickets.');
  }
  const seatsLeft = tier.capacity - tier.sold;
  if (seatsLeft < details.quantity) {
    throw apiError('SOLD_OUT', `Only ${seatsLeft} ticket(s) remain.`);
  }

  tier.sold += details.quantity;
  bookingNumber += 1;
  const booking = {
    id: `booking-${bookingNumber}`,
    reference: `TKT-${String(bookingNumber).padStart(6, '0')}`,
    eventId: event.id,
    tierId: tier.id,
    quantity: details.quantity,
    totalCents: tier.priceCents * details.quantity,
    status: 'pending',
    heldUntil: Date.now() + 10 * 60 * 1000
  };
  bookings.set(booking.reference, booking);
  return clone(booking);
}

export async function pay(reference, details = {}) {
  const booking = bookings.get(reference);
  if (!booking) throw apiError('NOT_FOUND', `Booking "${reference}" was not found.`);
  if (booking.status === 'cancelled') throw apiError('INVALID_TRANSITION', 'Cancelled bookings cannot be paid.');
  if (booking.status === 'paid') throw apiError('INVALID_TRANSITION', 'This booking is already paid.');
  if (booking.heldUntil <= Date.now()) throw apiError('INVALID_STATE', 'The seat hold has expired.');
  if (typeof details.decline !== 'boolean') {
    throw apiError('VALIDATION', 'decline must be a boolean.');
  }
  if (details.decline) {
    throw apiError('PAYMENT_DECLINED', 'The mock payment was declined. Please try again.');
  }
  booking.status = 'paid';
  return clone(booking);
}
