# 3. Spec first

```
Write tests from the specification, not from the current API responses.

Read the "Business rules" section in this collection's description. Create a new folder called "Business rules" with one scenario per rule:

1. Capacity: create an event with capacity 2, RSVP three different people. The third RSVP must return status "waitlisted" with waitlist_position 1. Then GET the event: confirmed_count 2, waitlist_count 1, remaining 0.
2. One RSVP per email: RSVP the same email twice (second time in uppercase). The second call must return 409 with error.code "ALREADY_REGISTERED".
3. Cancellation frees a seat: create an event with capacity 2, RSVP one person, check remaining is 1, cancel the RSVP, check remaining is 2. Also: with capacity 1, RSVP two people, cancel the first, then confirmed_count must be 1 and waitlist_count 0.
4. Valid emails only: RSVP with email "not-an-email" must return 400 with error.code "INVALID_EMAIL".

Each scenario must create its own event and its own unique emails. Set every variable in a pre-request script before it is used. Assert exact values, not just status codes. Do not change existing requests. If a test fails, do not change the assertion to make it pass. Report it as a possible bug.
```

Result: the rules fail against the buggy API (`BUGS=on`) and pass against the fixed one (`BUGS=off`, 42/42).
