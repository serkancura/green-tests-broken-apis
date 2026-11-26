DROP TABLE IF EXISTS rsvps;
DROP TABLE IF EXISTS events;

CREATE TABLE events (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  capacity   INTEGER NOT NULL,
  starts_at  TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE rsvps (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id   TEXT NOT NULL REFERENCES events(id),
  email      TEXT NOT NULL,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('confirmed', 'waitlisted', 'cancelled')),
  created_at TEXT NOT NULL
);

CREATE INDEX idx_rsvps_event ON rsvps(event_id, status, id);
