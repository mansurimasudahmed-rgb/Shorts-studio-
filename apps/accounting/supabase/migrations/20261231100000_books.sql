-- BillSnap Books. Every row belongs to one accountant, and only that accountant can reach it.
-- owner_id points at profiles, and profiles are only created by the "access" function after a
-- valid invite code, so a login without an invite cannot store or read anything.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  role text not null default 'Accountant' check (char_length(role) <= 120),
  firm text not null default '' check (char_length(firm) <= 160),
  is_owner boolean not null default false,
  show_examples boolean not null default true,
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 4096),
  created_at timestamptz not null default now()
);

create table public.clients (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  kind text not null check (kind in ('individual', 'sole_prop', 'company', 'sbc', 'trust', 'turnover')),
  contact text not null default '' check (char_length(contact) <= 200),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 40),
  tax_number text not null default '' check (char_length(tax_number) <= 40),
  vat_number text not null default '' check (char_length(vat_number) <= 40),
  vat_registered boolean not null default false,
  year_end smallint not null default 2 check (year_end between 1 and 12),
  age text not null default 'under65' check (age in ('under65', '65to74', '75plus')),
  notes text not null default '' check (char_length(notes) <= 5000),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);

-- The (client_id, owner_id) pair means a row can never point at another accountant's client.
create table public.documents (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  requested_on date not null,
  due_on date,
  received_on date,
  file_path text check (file_path is null or split_part(file_path, '/', 1) = owner_id::text),
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade
);

create table public.transactions (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid not null,
  date date not null check (date between '1990-01-01' and '2100-12-31'),
  description text not null check (char_length(description) between 1 and 500),
  type text not null check (type in ('income', 'expense')),
  amount bigint not null check (abs(amount) <= 10000000000000),
  vat bigint not null default 0 check (abs(vat) <= abs(amount)),
  treatment text not null default 'none' check (treatment in ('standard', 'zero', 'exempt', 'none')),
  category text check (char_length(category) <= 60),
  category_source text check (category_source in ('ai', 'rule', 'manual')),
  confidence smallint check (confidence between 0 and 100),
  source text not null default 'manual' check (source in ('manual', 'import', 'receipt')),
  file_path text check (file_path is null or split_part(file_path, '/', 1) = owner_id::text),
  created_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade
);

create table public.tax_returns (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid not null,
  type text not null check (type in ('ITR12', 'ITR14', 'ITR12T', 'VAT201', 'IRP6', 'EMP201', 'TT03')),
  period text not null check (char_length(period) between 1 and 60),
  due_on date not null,
  status text not null default 'in_progress' check (status in ('missing_docs', 'in_progress', 'ready', 'filed')),
  amount bigint check (abs(amount) <= 10000000000000),
  workings jsonb check (pg_column_size(workings) < 32768),
  ready_on date,
  filed_on date,
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade
);

create table public.reconciliations (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid not null,
  quarter text not null check (quarter ~ '^\d{4}-Q[1-4]$'),
  opening bigint not null check (abs(opening) <= 10000000000000),
  statement bigint not null check (abs(statement) <= 10000000000000),
  unique (client_id, quarter),
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade
);

create table public.reminders (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid not null,
  channel text not null check (channel in ('whatsapp', 'email', 'copy')),
  message text not null check (char_length(message) <= 4000),
  sent_at timestamptz not null default now(),
  foreign key (client_id, owner_id) references public.clients (id, owner_id) on delete cascade
);

create index clients_owner on public.clients (owner_id);
create index documents_owner on public.documents (owner_id, id);
create index documents_client on public.documents (client_id, owner_id);
create index transactions_owner on public.transactions (owner_id, id);
create index transactions_client on public.transactions (client_id, owner_id);
create index tax_returns_owner on public.tax_returns (owner_id, id);
create index tax_returns_client on public.tax_returns (client_id, owner_id);
create index reconciliations_owner on public.reconciliations (owner_id);
create index reconciliations_client on public.reconciliations (client_id, owner_id);
create index reminders_owner on public.reminders (owner_id, id);
create index reminders_client on public.reminders (client_id, owner_id);

-- Tables only the server functions may touch.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  kind text not null check (kind in ('invite', 'owner_invite', 'reset')),
  label text not null default '' check (char_length(label) <= 200),
  for_user uuid references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null
);
create index invites_created_by on public.invites (created_by);
create index invites_for_user on public.invites (for_user);
create index invites_used_by on public.invites (used_by);

create table public.ai_usage (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  used integer not null default 0,
  primary key (owner_id, day)
);

do $$
declare t text;
begin
  foreach t in array array['profiles', 'clients', 'documents', 'transactions', 'tax_returns', 'reconciliations', 'reminders', 'invites', 'ai_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
  foreach t in array array['clients', 'documents', 'transactions', 'tax_returns', 'reconciliations', 'reminders'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', t);
  end loop;
end $$;

-- People may read their own profile and change these columns only. is_owner is not one of them.
grant select on public.profiles to authenticated;
grant update (full_name, role, firm, show_examples, settings) on public.profiles to authenticated;
create policy "own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "change own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Counts one AI request and says whether it is within today's limit. Server functions only.
create function public.use_ai(p_owner uuid, p_limit integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare v_used integer;
begin
  insert into public.ai_usage as u (owner_id, day, used)
  values (p_owner, (now() at time zone 'Africa/Johannesburg')::date, 1)
  on conflict (owner_id, day) do update set used = u.used + 1 where u.used < p_limit
  returning u.used into v_used;
  return v_used is not null;
end $$;
revoke all on function public.use_ai(uuid, integer) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, integer) to service_role;

-- Private file storage. Each accountant has a folder named after their login.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

create policy "read own files" on storage.objects for select to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
create policy "add own files" on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
create policy "delete own files" on storage.objects for delete to authenticated
  using (bucket_id = 'files' and (storage.foldername(name))[1] = (select auth.uid())::text and exists (select 1 from public.profiles p where p.id = (select auth.uid())));
