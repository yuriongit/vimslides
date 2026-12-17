-- Slide image mirrors: external image URLs are copied once into S3 under
-- mirrors/{sha256(normalized url)}.{ext}. Global (not per user): the same
-- URL is fetched once regardless of who references it.
create table if not exists public.mirrors (
  url_hash text primary key,
  original_url text not null,
  s3_key text,
  content_type text,
  size_bytes bigint,
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'failed')),
  failure_reason text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- No RLS policies: anon/authenticated get default-deny. Every access flows
-- through the API's service-role client, so clients can neither read nor
-- write the table directly.
alter table public.mirrors enable row level security;

-- Trigger scans look up rows by status with a freshness check.
create index if not exists mirrors_status_updated_idx
  on public.mirrors (status, updated_at);
