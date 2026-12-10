-- Torque vehicle service management schema.
-- Run this in the Supabase SQL Editor. The browser app uses the anon key and
-- relies on these policies; never expose a service-role key in the frontend.
-- Create staff accounts in Supabase Auth, then grant access by inserting their
-- user IDs into public.staff_access from the SQL Editor.
-- Example:
-- insert into public.staff_access(user_id)
-- select id from auth.users where email = 'staff@example.com'
-- on conflict (user_id) do update set is_active = true;

create table if not exists public.staff_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_active boolean not null default true
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text not null unique check (length(trim(phone)) > 0),
  email text,
  address text,
  created_at timestamptz not null default now()
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  reg_number text not null unique check (length(trim(reg_number)) > 0),
  make text not null check (length(trim(make)) > 0),
  model text not null check (length(trim(model)) > 0),
  year integer check (year between 1886 and 2100),
  fuel_type text check (fuel_type in ('Petrol', 'Diesel', 'CNG', 'Electric')),
  odometer_km integer not null default 0 check (odometer_km >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  service_type text not null check (length(trim(service_type)) > 0),
  mechanic text,
  scheduled_at timestamptz not null,
  notes text,
  status text not null default 'Scheduled'
    check (status in ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.service_records (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  appointment_id uuid unique references public.appointments(id) on delete set null,
  description text not null check (length(trim(description)) > 0),
  service_date timestamptz not null default now(),
  mileage_km integer check (mileage_km >= 0),
  labour_cost numeric(12, 2) not null default 0 check (labour_cost >= 0),
  parts_cost numeric(12, 2) not null default 0 check (parts_cost >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  service_record_id uuid not null unique references public.service_records(id) on delete cascade,
  issued_at timestamptz not null default now(),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  gst_percent numeric(5, 2) not null default 18 check (gst_percent between 0 and 100),
  total numeric(12, 2) not null check (total >= subtotal),
  status text not null default 'Unpaid' check (status in ('Unpaid', 'Paid'))
);

create index if not exists vehicles_customer_id_idx on public.vehicles(customer_id);
create index if not exists appointments_scheduled_at_idx on public.appointments(scheduled_at);
create index if not exists appointments_status_idx on public.appointments(status);
create index if not exists service_records_vehicle_date_idx
  on public.service_records(vehicle_id, service_date desc);
create index if not exists invoices_status_issued_at_idx
  on public.invoices(status, issued_at desc);

alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.appointments enable row level security;
alter table public.service_records enable row level security;
alter table public.invoices enable row level security;
alter table public.staff_access enable row level security;

drop policy if exists "Staff can read their own access" on public.staff_access;
create policy "Staff can read their own access" on public.staff_access
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.staff_access from anon, authenticated;
grant select on public.staff_access to authenticated;

drop policy if exists "Authenticated staff manage customers" on public.customers;
create policy "Authenticated staff manage customers" on public.customers
  for all to authenticated
  using (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ))
  with check (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ));

drop policy if exists "Authenticated staff manage vehicles" on public.vehicles;
create policy "Authenticated staff manage vehicles" on public.vehicles
  for all to authenticated
  using (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ))
  with check (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ));

drop policy if exists "Authenticated staff manage appointments" on public.appointments;
create policy "Authenticated staff manage appointments" on public.appointments
  for all to authenticated
  using (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ))
  with check (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ));

drop policy if exists "Authenticated staff manage service records" on public.service_records;
create policy "Authenticated staff manage service records" on public.service_records
  for all to authenticated
  using (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ))
  with check (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ));

drop policy if exists "Authenticated staff manage invoices" on public.invoices;
create policy "Authenticated staff manage invoices" on public.invoices
  for all to authenticated
  using (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ))
  with check (exists (
    select 1 from public.staff_access
    where user_id = (select auth.uid()) and is_active
  ));

grant select, insert, update, delete on public.customers, public.vehicles,
  public.appointments, public.service_records, public.invoices to authenticated;
