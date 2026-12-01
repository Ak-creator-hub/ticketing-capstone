# API examples

Set `JWT_SECRET` to a private value of at least 32 bytes before starting the
server. For example, in PowerShell:

```powershell
$env:JWT_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
npm start
```

In another terminal, sign up to receive a bearer token. Use the returned token
in the `Authorization` header for protected routes.

## Sign up and log in

```sh
curl -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.test","password":"change-this-password","role":"organizer"}'
```

```sh
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.test","password":"change-this-password"}'
```

```sh
curl http://localhost:3000/api/auth/me \
  -H "Authorization: Bearer TOKEN"
```

## Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"title":"Summer Sounds","city":"Lagos","venue":"City Hall","startsAt":"2026-12-05T17:00:00Z"}'
```

Add a tier to the created event:

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"name":"General","priceCents":2500,"capacity":100}'
```

## Publish and search events

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "Authorization: Bearer TOKEN"
```

```sh
curl "http://localhost:3000/api/events?q=sounds&city=lagos&maxPriceCents=3000&onlyAvailable=true&sortBy=price"
```

## Book and pay

Sign up or log in as an attendee, then use that attendee's token:

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ATTENDEE_TOKEN" \
  -d '{"eventId":"EVENT_ID","tierId":"TIER_ID","quantity":2}'
```

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer ATTENDEE_TOKEN" \
  -d '{"decline":false}'
```

To simulate a declined payment, set `"decline":true`; the booking stays pending
and can be retried.

## View and cancel attendee bookings

`GET /api/bookings` returns only the authenticated attendee's bookings.
`GET /api/bookings/BOOKING_REFERENCE` returns `NOT_FOUND` for another attendee's
booking.

```sh
curl http://localhost:3000/api/bookings \
  -H "Authorization: Bearer ATTENDEE_TOKEN"
```

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/cancel \
  -H "Authorization: Bearer ATTENDEE_TOKEN"
```

## Organizer events

```sh
curl http://localhost:3000/api/organizer/events \
  -H "Authorization: Bearer ORGANIZER_TOKEN"
```

The organizer dashboard uses `POST /api/events`, `POST /api/events/EVENT_ID/tiers`,
and `POST /api/events/EVENT_ID/publish`. An organizer can change only events
they own.
