# 2. Fixing the flow (still no business rules)

```
Reorder the requests so they run as: Create an event, RSVP to an event, Get an event, Cancel an RSVP. Save the id from Create an event into a collection variable called eventId and use it in the other requests. Use a unique email per run and reuse it in Cancel an RSVP.
```

Result: every test green, all four planted bugs missed. The agent wrote 14 tests in one run and 18 in another.
