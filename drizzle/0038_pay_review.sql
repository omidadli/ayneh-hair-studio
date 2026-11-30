-- Customer review requests for card-to-card payments. When an automatic confirmation does not
-- happen within the 10-minute window (late or missing bank SMS/notification, phone offline), the
-- customer can report what they paid — amount, name, phone and a note — so the owner can review it
-- in the AynehPay app or /admin. Linked to an order when the amount/ref matches an open one.
CREATE TABLE pay_review (
  id TEXT PRIMARY KEY,                  -- random uuid
  ref TEXT,                             -- order ref the customer typed, if any
  amount INTEGER,                       -- rials, as the customer reported (nullable)
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  order_id TEXT,                        -- matched order, when the amount/ref lines up
  status TEXT NOT NULL DEFAULT 'open',  -- open | resolved
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX pay_review_open ON pay_review(status, created_at DESC);
