# Security checklist

- [ ] Store login and ticket-signing secrets in environment variables; use separate random values of at least 32 bytes and never commit real secrets.
- [ ] Keep passwords hashed with scrypt; never log or return passwords or password hashes.
- [ ] Sign ticket codes with HMAC-SHA256. Include only the booking reference and issue time, and compare signatures in constant time.
- [ ] Require a valid bearer token and the staff role for check-in; accept tickets only for the selected event and only while paid.
- [ ] Admit a ticket with one conditional database update so concurrent scans cannot check it in twice.
- [ ] Send a Content Security Policy without inline scripts, `X-Content-Type-Options: nosniff`, and a restrictive `Referrer-Policy`.
- [ ] Limit login and check-in attempts per client IP.
- [ ] Run `npm test` locally and in CI on every push and pull request.
