-- One row per user; preferences only, no presentation data.
create table "public"."user_settings" (
  "user_id"                  uuid                     not null,
  "theme"                    text                     not null default 'system',
  "accent_color"             text                     not null default 'purple',
  "confirm_cloud_writes"     boolean                  not null default true,
  "show_key_hints"           boolean                  not null default true,
  "default_order_key"        text                     not null default 'lastModified',
  "default_order_direction"  text                     not null default 'desc',
  "default_view"             text                     not null default 'grid',
  "created_at"               timestamp with time zone not null default now(),
  "updated_at"               timestamp with time zone not null default now(),
  constraint "user_settings_pkey" primary key ("user_id"),
  constraint "user_settings_user_id_fkey" foreign key ("user_id") references auth.users(id) on update cascade on delete cascade,
  constraint "user_settings_theme_check" check ("theme" in ('light', 'dark', 'system')),
  constraint "user_settings_accent_color_check" check ("accent_color" in ('purple', 'blue', 'green', 'peach', 'pink', 'teal')),
  constraint "user_settings_default_order_key_check" check ("default_order_key" in ('lastModified', 'createdAt')),
  constraint "user_settings_default_order_direction_check" check ("default_order_direction" in ('asc', 'desc')),
  constraint "user_settings_default_view_check" check ("default_view" in ('grid', 'list'))
);

alter table "public"."user_settings" enable row level security;

-- Users can only read and write their own row.
create policy "Enable users to view their own settings only"
on "public"."user_settings"
as PERMISSIVE
for SELECT
to authenticated
using (
  (select auth.uid()) = user_id
);

create policy "Enable users to insert their own settings only"
on "public"."user_settings"
as PERMISSIVE
for INSERT
to authenticated
with check (
  (select auth.uid()) = user_id
);

create policy "Enable users to update their own settings only"
on "public"."user_settings"
as PERMISSIVE
for UPDATE
to authenticated
using (
  (select auth.uid()) = user_id
)
with check (
  (select auth.uid()) = user_id
);

-- No anon access: settings are per-user and authenticated-only.
revoke all on table "public"."user_settings" from anon;
grant select, insert, update on table "public"."user_settings" to authenticated;
grant all on table "public"."user_settings" to service_role;

create or replace function public.touch_user_settings_updated_at()
returns trigger as $$
begin
  new.updated_at := now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_touch_user_settings_updated_at on public.user_settings;
create trigger trg_touch_user_settings_updated_at
before update on public.user_settings
for each row execute function public.touch_user_settings_updated_at();
