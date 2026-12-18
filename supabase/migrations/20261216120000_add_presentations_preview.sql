-- Presentation preview thumbnails: the S3 object key of the generated
-- first-slide image and the hash of the inputs that produced it. Both
-- null until the presentation's next save generates a preview.
alter table "public"."presentations"
  add column if not exists "preview_key" text,
  add column if not exists "preview_hash" text;
