CREATE TABLE roast_experience_date_requests (
  id TEXT PRIMARY KEY,
  voucher_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  state TEXT NOT NULL CHECK (state IN ('requested','offered','confirming','confirmed','canceling','canceled','declined')),
  record TEXT NOT NULL CHECK (json_valid(record)),
  next_notice TEXT CHECK (next_notice IS NULL OR json_valid(next_notice)),
  updated_at INTEGER NOT NULL
) STRICT;

CREATE UNIQUE INDEX roast_experience_date_requests_active_voucher
  ON roast_experience_date_requests(voucher_id)
  WHERE state NOT IN ('canceled','declined');

CREATE TABLE roast_experience_date_request_notices (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES roast_experience_date_requests(id),
  message TEXT NOT NULL CHECK (json_valid(message)),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TRIGGER roast_experience_date_request_notice
AFTER UPDATE OF revision ON roast_experience_date_requests
WHEN NEW.next_notice IS NOT NULL
BEGIN
  INSERT INTO roast_experience_date_request_notices(id,request_id,message,created_at)
  VALUES(json_extract(NEW.next_notice,'$.id'),NEW.id,NEW.next_notice,NEW.updated_at);
END;
