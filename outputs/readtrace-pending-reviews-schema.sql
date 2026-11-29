-- A completed work can wait for its review. Status, date, rating and ownership
-- constraints remain intact; no records or access-control policies are changed.
alter table public.readtrace_records
  drop constraint readtrace_records_completion_check;
