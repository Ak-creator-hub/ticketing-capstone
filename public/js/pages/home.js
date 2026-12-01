import { el, formatPriceCents } from '../ui.js';
import { listEvents } from '../api.js';

const filterRoot = document.querySelector('#filters');
const listRoot = document.querySelector('#event-list');
const statusRoot = document.querySelector('#status');

const searchInput = el('input', { id: 'search', name: 'search', type: 'search', placeholder: 'Search title or venue' });
const citySelect = el('select', { id: 'city', name: 'city' });
const maxPriceInput = el('input', { id: 'max-price', name: 'maxPriceCents', type: 'number', min: '0', step: '1', placeholder: 'Cents' });
const sortSelect = el('select', { id: 'sort', name: 'sortBy' }, [
  el('option', { value: 'date' }, ['Date']),
  el('option', { value: 'price' }, ['Price']),
  el('option', { value: 'availability' }, ['Availability'])
]);

function labelControl(id, text, control) {
  return el('div', { className: 'field' }, [
    el('label', { for: id }, [text]),
    control
  ]);
}

citySelect.append(el('option', { value: '' }, ['All cities']));

filterRoot.append(el('form', { id: 'filter-form', className: 'filter-form' }, [
  labelControl('search', 'Search', searchInput),
  labelControl('city', 'City', citySelect),
  labelControl('max-price', 'Maximum price (cents)', maxPriceInput),
  labelControl('sort', 'Sort by', sortSelect),
  el('button', { type: 'submit', className: 'primary-button' }, ['Apply filters'])
]));

async function loadEvents() {
  statusRoot.textContent = 'Loading events...';
  listRoot.replaceChildren();
  const response = await listEvents({
    q: searchInput.value,
    city: citySelect.value,
    maxPriceCents: maxPriceInput.value,
    sortBy: sortSelect.value
  }).catch((error) => {
    statusRoot.textContent = error.error?.message ?? 'Could not load events.';
    return null;
  });

  if (!response) return;
  const cities = [...new Set(response.events.map((event) => event.city))].sort();
  const selectedCity = citySelect.value;
  citySelect.replaceChildren(el('option', { value: '' }, ['All cities']));
  for (const city of cities) {
    citySelect.append(el('option', { value: city }, [city]));
  }
  citySelect.value = selectedCity;

  statusRoot.textContent = response.events.length
    ? `${response.events.length} event${response.events.length === 1 ? '' : 's'} found`
    : 'No events match your filters.';

  for (const event of response.events) {
    const date = new Date(event.startsAt).toLocaleString('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
    const card = el('article', { className: 'event-card' }, [
      el('p', { className: 'eyebrow' }, [event.city]),
      el('h2', {}, [el('a', { href: `/event.html?id=${encodeURIComponent(event.id)}` }, [event.title])]),
      el('p', {}, [event.venue]),
      el('p', { className: 'event-date' }, [date]),
      el('p', { className: 'event-price' }, [
        `From ${formatPriceCents(event.minPriceCents ?? 0)}`
      ]),
      el('p', {}, [event.seatsLeft > 0 ? `${event.seatsLeft} seats left` : 'Sold out'])
    ]);
    listRoot.append(card);
  }
}

document.querySelector('#filter-form').addEventListener('submit', (event) => {
  event.preventDefault();
  loadEvents();
});

loadEvents();
