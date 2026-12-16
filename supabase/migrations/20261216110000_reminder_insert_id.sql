-- A form keeps its random UUID across retries. The primary key prevents a
-- duplicate if the response is lost after Postgres commits the insert.
-- The planning-account insert policy still applies. IDs remain immutable.
grant insert (id) on public.reminders to authenticated;
