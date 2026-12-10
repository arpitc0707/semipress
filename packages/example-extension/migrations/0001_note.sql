-- The hello example extension's notes, synced from <content>/hello/<slug>.md.
create table ext_hello_note (
  slug         text primary key,
  body         text not null,
  content_hash text not null,
  updated_at   timestamptz not null default now()
);
alter table ext_hello_note enable row level security;
create policy ext_hello_note_read_all on ext_hello_note for select using (true);
