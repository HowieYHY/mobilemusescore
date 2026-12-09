-- 10 Dec 2026: the owner's own devices send their playback log (taps, sound gaps, page drawing, samples), so
-- a bug that cannot be reproduced can be read afterwards. A new table only (nothing existing is changed).
-- Run once, BEFORE deploying the Worker that writes to it:
--   npx wrangler d1 execute pocketscore-usage --remote --file=migrations/002-logs.sql
CREATE TABLE IF NOT EXISTS logs (
  id     TEXT NOT NULL,     -- the install's random id (as in sessions)
  t      INTEGER NOT NULL,  -- ms, the device's clock when the entry was made
  kind   TEXT NOT NULL,
  detail TEXT NOT NULL,
  v      TEXT NOT NULL,     -- app version
  got    INTEGER NOT NULL,  -- ms, the Worker's clock when it arrived
  UNIQUE (id, t, kind)      -- a resend after a lost reply is ignored
);
CREATE INDEX IF NOT EXISTS logs_t ON logs (t);
