-- Run once in the Supabase SQL editor. API connections use the server-only DATABASE_URL.
create extension if not exists pgcrypto;

create table if not exists app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists clients (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists drivers (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  default_vehicle_id uuid, created_at timestamptz not null default now()
);
insert into drivers(name) values ('جمال'), ('عفيفي') on conflict(name) do nothing;
create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(), vehicle_type text not null check (vehicle_type in ('جامبو','دبابة')),
  plate text not null default '', active boolean not null default true, created_at timestamptz not null default now()
);
alter table drivers drop constraint if exists drivers_default_vehicle_id_fkey;
alter table drivers add constraint drivers_default_vehicle_id_fkey foreign key (default_vehicle_id) references vehicles(id) on delete set null;
create table if not exists contractors (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists destinations (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists monthly_records (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete restrict,
  month text not null, year integer not null check(year between 2000 and 2200),
  name text not null, next_trip_number integer not null default 1 check(next_trip_number > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists monthly_records_client_date_idx on monthly_records(client_id, year desc, month);

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references monthly_records(id) on delete restrict,
  number integer not null check(number > 0), trip_date date not null,
  destination_id uuid references destinations(id) on delete set null, destination_name text not null,
  vehicle_id uuid references vehicles(id) on delete set null, vehicle_type text not null,
  contractor_id uuid references contractors(id) on delete set null, contractor_name text not null,
  driver_id uuid references drivers(id) on delete set null, driver_name text not null,
  plate_snapshot text not null,
  base numeric(12,2) not null check(base > 0), overnight numeric(12,2) not null default 0 check(overnight >= 0),
  return_cost numeric(12,2) not null default 0 check(return_cost >= 0), drop_cost numeric(12,2) not null default 0 check(drop_cost >= 0),
  fines numeric(12,2) not null default 0 check(fines >= 0), aging numeric(12,2) not null default 0 check(aging >= 0),
  holiday numeric(12,2) not null default 0 check(holiday >= 0), transfers numeric(12,2) not null default 0 check(transfers >= 0),
  notes text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(record_id, number)
);
create index if not exists trips_record_date_idx on trips(record_id, trip_date desc);

-- Keeps a retry of the same create request from making a second trip. It does not
-- compare trip contents, so two independently submitted identical trips are valid.
create table if not exists idempotency_requests (
  user_id uuid not null references app_users(id) on delete cascade,
  request_key text not null, response_body jsonb,
  created_at timestamptz not null default now(),
  primary key(user_id, request_key)
);

-- Failed and successful login attempts per client address, shared by all API instances.
create table if not exists login_attempts (
  key text primary key, hits integer not null, reset_at timestamptz not null
);
alter table login_attempts enable row level security;

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists monthly_records_set_updated_at on monthly_records;
create trigger monthly_records_set_updated_at before update on monthly_records for each row execute function set_updated_at();
drop trigger if exists trips_set_updated_at on trips;
create trigger trips_set_updated_at before update on trips for each row execute function set_updated_at();
