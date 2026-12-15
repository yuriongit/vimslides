-- Dashboard sidebar visibility on load. Default open, matching the
-- previous behavior before this setting existed.
alter table "public"."user_settings"
  add column if not exists "sidebar_open" boolean not null default true;
