# Green Tests, Broken APIs

Demo for the talk **"Green Tests, Broken APIs: Can We Trust AI-Written API Tests?"**
Postman *Agents & APIs* Istanbul Meetup, 28 November 2026 · Serkan Cura

A tiny meetup RSVP API with **four bugs planted on purpose**. An AI agent writes tests for it, every test passes, and the bugs ship anyway. Then the same agent, pointed at the spec's business rules, catches all of them.

Live: **https://rsvp.serkancura.com**

## The API

| Method | Path | What it does |
|---|---|---|
| `POST` | `/events` | Creates an event with a capacity |
| `GET` | `/events/{id}` | Live seat counts: confirmed, waitlisted, remaining |
| `POST` | `/events/{id}/rsvp` | Confirms, or waitlists when the event is full |
| `DELETE` | `/events/{id}/rsvp/{email}` | Cancels and frees the seat |
| `GET` | `/health` | Shows whether the bugs are on or off |

The business rules are written at the top of [`openapi.yaml`](openapi.yaml).

## The four planted bugs (`BUGS=on`)

| # | Bug | What the spec says |
|---|---|---|
| 1 | Capacity is never checked; everyone is `confirmed` | A full event puts new RSVPs on the waitlist |
| 2 | The same email can RSVP twice | `409 ALREADY_REGISTERED` |
| 3 | Cancelling doesn't free the seat | `remaining` goes up by one |
| 4 | Any string is accepted as an email | `400 INVALID_EMAIL` |

Every bug returns a believable status code, which is why tests that only check status codes and shapes never see them.

## Results

| Test suite | API with bugs | API without bugs |
|---|---|---|
| Status codes and shapes (`scripts/verify.mjs`, naive) | 6 / 6 passed | 6 / 6 passed |
| Business rules (`scripts/verify.mjs`, strict) | 0 / 5 passed | 5 / 5 passed |
| Postman Agent Mode, naive prompt | all passed | all passed |
| Postman Agent Mode, spec-first prompt | rules fail | 42 / 42 passed |

A suite that gives the same answer in both columns has measured nothing.

## Prompts

The exact prompts used with Postman Agent Mode are in [`prompts/`](prompts):

1. [`1-naive.md`](prompts/1-naive.md): "Write tests for this collection."
2. [`2-fix-the-flow.md`](prompts/2-fix-the-flow.md): ordering and variables, still no rules
3. [`3-spec-first.md`](prompts/3-spec-first.md): tests from the business rules
4. [`4-critic.md`](prompts/4-critic.md): a second pass that hunts for gaps

## Run it yourself

Requires Node 20+ and a Cloudflare account.

```bash
npm install
npm run db:init        # local D1 tables
npm run dev            # http://localhost:8787, bugs on
npm run dev:fixed      # same API, bugs off
npm run verify         # naive vs strict suites against localhost:8787
```

Deploy your own copy: create a D1 database (`npx wrangler d1 create meetup-rsvp`), put its id in `wrangler.toml`, change or remove the `routes` entry for your own domain, then `npm run db:init:remote && npm run deploy`. `setup.sh` does all of this in one go for the original setup.

Toggle the bugs on a deployed Worker:

```bash
npx wrangler deploy --var BUGS:off   # fixed
npm run deploy                       # bugs back on
```

## Try it in Postman

Import `openapi.yaml` (Import → file). Postman creates a collection with the four requests and sets `baseUrl` to the live API.

## License

MIT
