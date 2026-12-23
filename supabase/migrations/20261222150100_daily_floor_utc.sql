-- Cron and a manual recovery must take the same daily lock and use
-- the same seven-day window, regardless of the caller's time zone.
ALTER FUNCTION public.check_kill_floor() SET timezone TO 'UTC';
