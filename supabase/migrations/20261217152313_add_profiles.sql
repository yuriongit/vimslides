-- One row per user, created only once the user sets their names; no
-- signup trigger, no backfill. A missing row means "no names yet".
create table "public"."profiles" (
  "user_id"     uuid                     not null,
  "first_name"  text                     not null,
  "last_name"   text                     not null,
  "created_at"  timestamp with time zone not null default now(),
  "updated_at"  timestamp with time zone not null default now(),
  constraint "profiles_pkey" primary key ("user_id"),
  constraint "profiles_user_id_fkey" foreign key ("user_id") references auth.users(id) on update cascade on delete cascade,
  -- Character rules live in the shared schema only (Postgres regex cannot
  -- express Unicode classes); the DB enforces the expressible subset.
  constraint "profiles_first_name_check" check (
    char_length("first_name") between 1 and 50
    and "first_name" = btrim("first_name")
  ),
  constraint "profiles_last_name_check" check (
    char_length("last_name") between 1 and 50
    and "last_name" = btrim("last_name")
  )
);

alter table "public"."profiles" enable row level security;

-- Users can only read and write their own row; deleting the auth user
-- cascades, so there is no delete policy and nothing for anon.
create policy "Enable users to view their own profile only"
on "public"."profiles"
as PERMISSIVE
for SELECT
to authenticated
using (
  (select auth.uid()) = user_id
);

create policy "Enable users to insert their own profile only"
on "public"."profiles"
as PERMISSIVE
for INSERT
to authenticated
with check (
  (select auth.uid()) = user_id
);

create policy "Enable users to update their own profile only"
on "public"."profiles"
as PERMISSIVE
for UPDATE
to authenticated
using (
  (select auth.uid()) = user_id
)
with check (
  (select auth.uid()) = user_id
);

revoke all on table "public"."profiles" from anon;
grant select, insert, update on table "public"."profiles" to authenticated;
grant all on table "public"."profiles" to service_role;

create or replace function public.touch_profiles_updated_at()
returns trigger as $$
begin
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_touch_profiles_updated_at on public.profiles;
create trigger trg_touch_profiles_updated_at
before update on public.profiles
for each row execute function public.touch_profiles_updated_at();
