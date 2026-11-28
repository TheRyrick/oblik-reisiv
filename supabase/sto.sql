-- СТО — таблиці для нарядів, клієнтів і машин (спільні для власника й компаньйона).
-- Виконайте один раз: Supabase → SQL Editor → New query → вставте цей файл → Run.
-- Файл можна запускати повторно: нічого не зламає і даних не зітре.
--
-- Хто бачить дані СТО: лише користувачі зі списку sto_members (див. кінець файлу).
-- Решта акаунтів (і будь-хто без входу) не бачить нічого — це перевіряє база (RLS).


-- ---------- Учасники СТО (власник і компаньйон) ----------
create table if not exists public.sto_members (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  initial    text not null check (char_length(initial) between 1 and 2),
  role       text not null default 'partner' check (role in ('owner', 'partner')),
  created_at timestamptz not null default now()
);

-- Чи є поточний користувач учасником СТО (security definer — щоб не зациклити RLS)
create or replace function public.sto_is_member()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sto_members m where m.user_id = (select auth.uid()));
$$;
revoke all on function public.sto_is_member() from public;
grant execute on function public.sto_is_member() to authenticated;

-- ---------- Налаштування (один рядок) ----------
create table if not exists public.sto_settings (
  id         int primary key default 1 check (id = 1),
  rate       numeric(10, 2) not null default 800 check (rate >= 0 and rate <= 100000),
  markup     numeric(5, 2) not null default 15 check (markup >= 0 and markup <= 500),
  updated_at timestamptz not null default now()
);
insert into public.sto_settings (id) values (1) on conflict (id) do nothing;

-- ---------- Клієнти ----------
create table if not exists public.sto_clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 200),
  phone      text check (phone is null or char_length(phone) <= 40),
  note       text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists sto_clients_phone on public.sto_clients (phone);

-- ---------- Машини ----------
create table if not exists public.sto_vehicles (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid references public.sto_clients (id) on delete set null,
  plate      text not null unique check (plate ~ '^[A-Z0-9]{3,12}$'),
  make_model text check (make_model is null or char_length(make_model) <= 120),
  year       int check (year is null or year between 1950 and 2100),
  color      text check (color is null or char_length(color) <= 40),
  kind       text check (kind is null or char_length(kind) <= 80),
  engine     text check (engine is null or char_length(engine) <= 120),
  vin        text check (vin is null or char_length(vin) <= 24),
  reg_info   text check (reg_info is null or char_length(reg_info) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists sto_vehicles_client on public.sto_vehicles (client_id);

-- ---------- Наряди ----------
create table if not exists public.sto_orders (
  id             uuid primary key default gen_random_uuid(),
  number         bigint generated always as identity (start with 100) unique,
  vehicle_id     uuid not null references public.sto_vehicles (id) on delete restrict,
  client_id      uuid references public.sto_clients (id) on delete set null,
  status         text not null default 'new' check (status in ('new', 'work', 'parts', 'ready', 'done', 'cancelled')),
  master_id      uuid references public.sto_members (user_id) on delete set null,
  complaint      text check (complaint is null or char_length(complaint) <= 2000),
  mileage        int check (mileage is null or mileage between 0 and 9999999),
  parts_discount numeric(5, 2) not null default 0 check (parts_discount between 0 and 100),
  approved_at    timestamptz,
  closed_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists sto_orders_status on public.sto_orders (status);
create index if not exists sto_orders_vehicle on public.sto_orders (vehicle_id);

-- Роботи в наряді (нормогодини × ставка)
create table if not exists public.sto_order_works (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.sto_orders (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 300),
  hours      numeric(6, 2) not null default 0 check (hours >= 0 and hours <= 500),
  rate       numeric(10, 2) not null check (rate >= 0 and rate <= 100000),
  worker_id  uuid references public.sto_members (user_id) on delete set null,
  done       boolean not null default false,
  position   int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sto_order_works_order on public.sto_order_works (order_id);

-- Запчастини в наряді (price — для клієнта, cost — закупівля)
create table if not exists public.sto_order_parts (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.sto_orders (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 300),
  article    text check (article is null or char_length(article) <= 80),
  qty        numeric(10, 2) not null default 1 check (qty > 0 and qty <= 100000),
  price      numeric(12, 2) not null default 0 check (price >= 0 and price <= 100000000),
  cost       numeric(12, 2) check (cost is null or (cost >= 0 and cost <= 100000000)),
  source     text not null default 'other' check (source in ('stock', 'bm', 'other')),
  position   int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sto_order_parts_order on public.sto_order_parts (order_id);

-- Оплати по наряду (аванс, доплата; повернення — мінусом)
create table if not exists public.sto_payments (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.sto_orders (id) on delete cascade,
  amount     numeric(12, 2) not null check (amount <> 0 and abs(amount) <= 100000000),
  method     text not null default 'cash' check (method in ('cash', 'card', 'bank')),
  paid_at    timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists sto_payments_order on public.sto_payments (order_id);

-- ---------- Час змін ставить сервер ----------
create or replace function public.sto_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists sto_orders_touch on public.sto_orders;
create trigger sto_orders_touch before update on public.sto_orders
  for each row execute function public.sto_touch();
drop trigger if exists sto_settings_touch on public.sto_settings;
create trigger sto_settings_touch before update on public.sto_settings
  for each row execute function public.sto_touch();

-- ---------- Row Level Security: усе СТО — лише для учасників ----------
alter table public.sto_members     enable row level security;
alter table public.sto_settings    enable row level security;
alter table public.sto_clients     enable row level security;
alter table public.sto_vehicles    enable row level security;
alter table public.sto_orders      enable row level security;
alter table public.sto_order_works enable row level security;
alter table public.sto_order_parts enable row level security;
alter table public.sto_payments    enable row level security;

-- Учасників бачать лише учасники; додавати/змінювати — тільки через SQL Editor (див. нижче)
drop policy if exists "sto members: select" on public.sto_members;
create policy "sto members: select" on public.sto_members
  for select to authenticated using (public.sto_is_member());

-- Налаштування: читати/змінювати можуть учасники (рядок один, нових не створити)
drop policy if exists "sto settings: select" on public.sto_settings;
drop policy if exists "sto settings: update" on public.sto_settings;
create policy "sto settings: select" on public.sto_settings
  for select to authenticated using (public.sto_is_member());
create policy "sto settings: update" on public.sto_settings
  for update to authenticated using (public.sto_is_member()) with check (public.sto_is_member());

do $$
declare t text;
begin
  foreach t in array array['sto_clients', 'sto_vehicles', 'sto_orders', 'sto_order_works', 'sto_order_parts', 'sto_payments'] loop
    execute format('drop policy if exists "sto: members only" on public.%I', t);
    execute format('create policy "sto: members only" on public.%I for all to authenticated using (public.sto_is_member()) with check (public.sto_is_member())', t);
  end loop;
end $$;

-- Права: анонімам — нічого; акаунтам — лише те, що дозволить RLS
revoke all on public.sto_members, public.sto_settings, public.sto_clients, public.sto_vehicles,
  public.sto_orders, public.sto_order_works, public.sto_order_parts, public.sto_payments from anon;
grant select on public.sto_members to authenticated;
grant select, update on public.sto_settings to authenticated;
grant select, insert, update, delete on public.sto_clients, public.sto_vehicles, public.sto_orders,
  public.sto_order_works, public.sto_order_parts, public.sto_payments to authenticated;

-- ---------- Живе оновлення (ви з компаньйоном бачите зміни одне одного одразу) ----------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['sto_orders', 'sto_order_works', 'sto_order_parts', 'sto_payments', 'sto_clients', 'sto_vehicles'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- =====================================================================
-- ДОСТУП: додайте себе й компаньйона (після того як обидва акаунти існують).
-- Компаньйону спершу створіть акаунт: Supabase → Authentication → Users → Add user.
-- Потім замініть пошти нижче на справжні, розкоментуйте (приберіть «-- ») і виконайте:
--
-- insert into public.sto_members (user_id, name, initial, role)
--   select id, 'Власник', 'В', 'owner' from auth.users where email = 'ВАША_ПОШТА@gmail.com'
--   on conflict (user_id) do nothing;
-- insert into public.sto_members (user_id, name, initial, role)
--   select id, 'Компаньйон', 'К', 'partner' from auth.users where email = 'ПОШТА_КОМПАНЬЙОНА@gmail.com'
--   on conflict (user_id) do nothing;
-- =====================================================================
