-- 0016_extension_setting.sql
-- Settings of each extension site.yml turns on, synced by `semi publish`.
-- Readable by anyone, like site_setting: settings are not secret. Secrets
-- live only in the web host's environment.
create table extension_setting (
  extension_id text primary key,
  settings     jsonb,
  content_hash text not null,
  updated_at   timestamptz not null default now()
);

alter table extension_setting enable row level security;
create policy extension_setting_read_all on extension_setting for select using (true);
