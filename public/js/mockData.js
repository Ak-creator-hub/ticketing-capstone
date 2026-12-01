export const mockEvents = [
  {
    id: 'summer-sounds',
    title: 'Summer Sounds',
    city: 'Lagos',
    venue: 'City Hall',
    startsAt: '2027-06-15T17:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'summer-general', eventId: 'summer-sounds', name: 'General', priceCents: 250000, capacity: 100, sold: 35 },
      { id: 'summer-vip', eventId: 'summer-sounds', name: 'VIP', priceCents: 500000, capacity: 30, sold: 30 }
    ]
  },
  {
    id: 'lagos-jazz',
    title: 'Lagos Jazz Night',
    city: 'Lagos',
    venue: 'Freedom Park',
    startsAt: '2027-08-20T18:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'jazz-general', eventId: 'lagos-jazz', name: 'General admission', priceCents: 400000, capacity: 80, sold: 22 },
      { id: 'jazz-vip', eventId: 'lagos-jazz', name: 'Front row', priceCents: 800000, capacity: 20, sold: 5 }
    ]
  },
  {
    id: 'abuja-theatre',
    title: 'Abuja Theatre Festival',
    city: 'Abuja',
    venue: 'National Arts Theatre',
    startsAt: '2027-09-04T16:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'theatre-standard', eventId: 'abuja-theatre', name: 'Standard', priceCents: 180000, capacity: 120, sold: 40 }
    ]
  },
  {
    id: 'lagos-art',
    title: 'Lagos Art Fair',
    city: 'Lagos',
    venue: 'City Gallery',
    startsAt: '2027-10-10T10:00:00.000Z',
    status: 'published',
    tiers: [
      { id: 'art-day-pass', eventId: 'lagos-art', name: 'Day pass', priceCents: 90000, capacity: 60, sold: 60 }
    ]
  }
];
