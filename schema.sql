-- Run as migration owner. Use a separate non-owner runtime role without BYPASSRLS.
create extension if not exists vector;
create table records(org text not null,k text not null,payload bytea not null, primary key(org,k));
create table passages(org text not null,doc text not null,ord int not null,embedding vector not null,primary key(org,doc,ord));
alter table records enable row level security;
alter table records force row level security;
alter table passages enable row level security;
alter table passages force row level security;
create policy own on records using (org=current_setting('jaber.org',true)) with check (org=current_setting('jaber.org',true));
create policy own on passages using (org=current_setting('jaber.org',true)) with check (org=current_setting('jaber.org',true));
