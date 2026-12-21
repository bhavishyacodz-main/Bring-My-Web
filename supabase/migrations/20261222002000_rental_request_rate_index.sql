-- Support the per-site and per-phone hourly rental request limits without
-- scanning every historical booking for the tenant.
CREATE INDEX IF NOT EXISTS rental_trips_site_phone_created_idx
  ON rental.trips (site, phone, created DESC);
