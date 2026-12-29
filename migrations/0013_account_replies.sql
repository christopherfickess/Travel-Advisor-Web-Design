-- Lets people read and answer our replies in their account, not only by email.

-- received_id is the request in inquiries that an entry of somebody's own list is about. It is empty once that is deleted.
ALTER TABLE trip_requests ADD COLUMN received_id INTEGER REFERENCES inquiries (id) ON DELETE SET NULL;
CREATE INDEX trip_requests_by_received ON trip_requests (received_id);
-- Both copies were saved one right after the other, so the time tells which ones belong together.
UPDATE trip_requests SET received_id = (
  SELECT id FROM inquiries WHERE inquiries.user_id = trip_requests.user_id AND abs(inquiries.created_at - trip_requests.created_at) <= 5
  ORDER BY abs(inquiries.created_at - trip_requests.created_at) LIMIT 1
);

-- unread is 1 while the visitor hasn't opened our latest reply in their account.
ALTER TABLE inquiries ADD COLUMN unread INTEGER NOT NULL DEFAULT 0;
