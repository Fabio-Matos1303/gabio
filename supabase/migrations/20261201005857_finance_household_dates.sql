-- Match implicit correction dates to the household timezone used by both finance views.
-- No historical entries or permissions are changed.
alter function public.execute_finance_command(uuid,jsonb,text) set timezone='America/Bahia';
