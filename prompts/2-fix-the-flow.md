# 2. Fixing the flow (still no business rules)

```
Reorder the requests so they run as: Create an event, RSVP to an event, Get an event, Cancel an RSVP. Save the id from Create an event into a collection variable called eventId and use it in the other requests. Use a unique email per run and reuse it in Cancel an RSVP.
```

Result: every test green, all four planted bugs missed. The agent wrote 14 tests in one run and 18 in another.

```
Save the id from "Create an event" into a collection variable called eventId and use {{eventId}} in the other requests. In "RSVP to an event", generate a unique email per run, save it as a collection variable called email, and use {{email}} in "Cancel an RSVP". The Content-Type value of the response should be changed to 'application/json; charset=utf-8'.
```