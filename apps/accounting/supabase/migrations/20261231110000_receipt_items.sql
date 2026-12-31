alter table public.transactions add column items jsonb check (pg_column_size(items) < 16384);
