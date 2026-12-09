-- Opt-in: mini-vim keys in all input-areas (textareas get extended support).
alter table "public"."user_settings"
  add column if not exists "use_mini_vim" boolean not null default false;
