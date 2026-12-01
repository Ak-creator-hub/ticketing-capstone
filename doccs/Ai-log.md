# AI Log

## Build 1: Domain core

### Entry 1: The Build 1 prompt

**What I asked:**
I gave my AI tool README.md and docs/build-1.md, then pasted the Build 1
prompt from the doc. It asked for errors.js, ids.js, waitlistQueue.js,
inventory.js, scripts/demo.js and scripts/benchmark-lookup.js, with
"type": "module" in package.json.

**What came back:**
All the requested files, plus demo and benchmark scripts in package.json.
Both scripts ran.

**What was wrong:**
The first version of the demo never showed a refused booking, which the
"Done when" list requires. It only showed the event selling out, the
waitlist, the cancellation and the next person in line.

**What I changed:**
I asked the AI to add a step where a booking is refused with SOLD_OUT after
the event sells out, and to confirm that a failed booking changes no seats.
The demo now prints refusals for Bayo and Femi and the line
"The refused booking changed no seats (3 of 3 remain sold)."

**Code review checks:**
- Math.random in src: [not found]
- array.shift() in waitlistQueue.js: [not found]
- Private fields (#) in waitlistQueue.js: [not found]
- Cancelling the same booking twice: [not found]

**Benchmark result:**
500 lookups among 100,000 bookings: Array.find took 1017.331 ms and Map.get
took 0.104 ms. Map.get is O(1) because it jumps straight to the booking by
its reference. Array.find is O(n) because it checks bookings one by one.
## Build 2: Search, sorting and the first tests

### Entry 1: The Build 2 prompt

**What I asked:**
I gave my AI tool README.md, docs/user-stories.md, docs/build-2.md and
src/domain/, then pasted the Build 2 prompt. First I added acceptance
criteria for S04 (publishing), which the doc left for the class to write.
The prompt asked for a hand-written merge sort, publishing and listing
events, search, filter and sort functions, tests, and an "npm test" script.

**What came back:**
sorting.js, eventSearch.js, changes to inventory.js and 27 tests. All 27
pass, and npm run demo still prints the full Build 1 story.

**What I checked:**
- No .sort( in my src files, so the merge sort is written by hand.
- mergeSort copies its input and uses <= 0 when merging, so it is stable and
  does not change the original list. A stability test exists.
- Tests cover INVALID_STATE for publishing with no tiers, a date-only "to"
  including the whole day, events with no tiers left out of price filters,
  no-price events sorted last, id tie-breaks, and a pending booking in cents.

**What was wrong:**
Nothing.

**What the AI added that I did not ask for:**
An unpublish function and a test for it. The S04 title mentions
unpublishing, so I kept it.

**What I changed:**
Nothing.
## Build 3: Architecture, state machine and server skeleton

### Entry 1: The Build 3 prompt

**What I asked:**
I asked for the three architecture diagrams, a tested booking state machine,
and a small Node.js HTTP server with health and static-file handling.

**What came back:**
The requested architecture, domain, HTTP, configuration, and test files were
added without changing the existing inventory rules.

**What was wrong:**
Nothing identified during implementation. The repository's documentation
folder is named `doccs/`, although its README and this build use `docs/`.

**What I changed:**
I kept the existing `doccs/` files in place, added the requested architecture
document under `docs/`, and updated this existing AI log.





## Build 4: Working REST API (in memory)

### Entry 1: The Build 4 prompt

**What I asked:**
I gave my AI tool README.md, docs/user-stories.md, docs/build-4.md,
docs/architecture.md and src/, then pasted the Build 4 prompt. It asked for
an in-memory repository, event and booking services, a mock payment gateway,
the API routes, docs/api-examples.md and API tests.

**What came back:**
All the requested files. npm test: ___ tests, all passing.

**What I tested with curl:**
I ran the calls in order in Git Bash: create event (draft), add tier
(2500 cents, capacity 100), publish, search with filters and sorting, book 2
tickets (pending, 5000 cents), and pay (paid). I booked 1 more ticket and
cancelled it while unpaid. Errors always came back as
{"error":{"code","message"}}, for example NOT_FOUND for an unknown event and
VALIDATION when x-user-id was missing.

**What was wrong:**
POST /api/events first returned "Route not found". It was fixed by Ai agent, multiple servers were turned on

**What I changed:**

**What I learned:**
The curl examples use placeholders (EVENT_ID, TIER_ID, BOOKING_REFERENCE)
that must be replaced with real values from earlier responses. Data is held
in memory, so restarting the server erases it.






## Build 5: SQLite and the overselling fix

### Entry 1: Prompt 1 (SQLite and reproducing the problem)

**What I asked:**
Prompt 1 from docs/build-5.md: move storage to SQLite with constraints, a
seed script and an oversell demo, without fixing overselling yet.

**What came back:**
src/db/schema.sql and connection.js, src/repositories/sqlite.js, seed.js
and oversell-demo.js, with "seed" and "oversell" scripts in package.json.

**What was wrong:**
The demo showed 50 of 50 bookings succeeding for 1 seat, while the counter
said 1/1. This was the intended bug: each request read the tier, checked
for room in JavaScript and then saved, so all 50 passed the check before
any of them saved.

**What I changed:**
Nothing yet. Prompt 2 fixes it.

### Entry 2: Prompt 2 (the fix)

**What I asked:**
Prompt 2 from docs/build-5.md: reserve seats with one atomic UPDATE, use
the changed-rows count to decide SOLD_OUT, add test/oversell.test.js, and
explain why a lock variable and checking twice do not work.

**What came back:**
An atomic UPDATE ticket_tiers SET sold = sold + ? ... WHERE sold + ? <=
capacity with a changed-rows check, and test/oversell.test.js.

**Result:**
Before the fix: 50 of 50 bookings succeeded. After the fix: 1 of 50
succeeded, 1 seat reserved, counter 1/1. npm test: 37 passed, 0 failed.

**What I checked:**
- The oversell test passes: exactly one of 50 simultaneous requests gets
  the last seat.
- A test confirms events, tiers and bookings survive after the database
  connection is reopened, so data survives a restart.
- All earlier tests (Builds 2 to 4) still pass.
- I added a .gitignore with data/ so the database file is not committed.

**What was wrong:**
The AI changed bookingService.js, which the prompt did not list. I read the
diff: it removed the JavaScript capacity check (tier.capacity - tier.sold <
quantity). That check was the read-then-check pattern that caused the
overselling, so keeping it would have been "checking twice". The seat check
now happens only in the atomic UPDATE.

**What I changed:**
Nothing myself. I reviewed and kept the AI's change to bookingService.js.

**What I learned:**
The check and the change must happen together in one atomic database
statement. A JavaScript check followed by a save leaves a gap that other
requests can use, and a lock variable does not protect a shared database.

## Build 6: Frontend on mock data

### Entry 1: Build 6 prompt

**What I asked:**
I gave the AI the Build 6 prompt and the repository's actual Build 6
document, user stories, API examples and README. It was asked to build the
plain HTML, CSS and JavaScript website using mock data.

**What came back:**
The `public/` browse page, event page, DOM helper, mock API and mock data,
responsive CSS, and booking/payment interactions.

**What was wrong:**
No implementation existed before this entry. The repository documentation
folder is named `doccs/`, while the prompt and README references use
`docs/`.

**What I changed:**
The implementation is kept in `public/` and the existing `doccs/` AI log is
updated directly. Any remaining browser behavior should be verified with the
running server and a browser.

## Build 7: Login, roles and a connected app

### Entry 1: Build 7 prompt

**What I asked:**
I asked for password hashing, signed expiring HS256 bearer tokens, signup and
login, role and ownership guards, persistent users, and attendee and
organizer pages connected to the API.

**What came back:**
The API now authenticates users through SQLite-backed accounts and the
frontend uses bearer-token requests instead of mock data. Tests cover signup,
login, invalid and expired tokens, rejected algorithms, role checks and
booking privacy.

**What was wrong:**
The prior Build 6 checkout countdown described a mock-only expiry. The real
Build 4 booking API does not expire or release unpaid bookings; that behavior
belongs to Build 8. Showing the old countdown against the real API would have
promised a seat release that the server does not perform.

**What I changed:**
Checkout now reports that the booking is reserved and asks the attendee to
complete mock payment, without showing a misleading expiry timer. I replaced
the mock API data with server requests and documented the required
`JWT_SECRET` environment variable in the API examples.

## Build 8: Refunds, waitlists and expiring holds

### Entry 1: Build 8 prompt

**What I asked:**
I asked for a controllable clock, the refund policy and paid-booking
cancellation, timed FIFO waitlist offers, unpaid-hold expiry, API routes,
frontend changes and tests.

**What came back:**
The API now calculates whole-cent refunds at the 7-day and 2-day boundaries,
claims paid refunds atomically, releases seats in the same transaction as the
booking status change, and holds released seats for timed waitlist offers.
The maintenance job expires unpaid bookings and offers and runs every 30
seconds in the server. The attendee pages show refund previews, hold and
offer countdowns, and waitlist actions.

**What I checked:**
- `npm test`: 50 tests passed.
- Refund boundary tests cover exactly 7 days, 6 days 23 hours, exactly 2 days,
  and 1 day 23 hours.
- SQLite-backed tests cover concurrent repeat cancellation, FIFO offers,
  offer expiry and pass-on, held seats, and unpaid hold expiry.
- An API test exercises waitlist join, refund cancellation, listing an offer
  and accepting it.

**What remains unspecified:**
The Build 8 prompt does not set hold or offer durations; both are 10 minutes.
Waitlist quantity is also unspecified; it defaults to one, and the sold-out
tier button requests one ticket.

The debugging-exercise file mentioned in the Build 8 handout was not present
in the supplied repository, so no exercise write-up was added.
