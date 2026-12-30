-- ふたり文庫：Supabaseの準備。
-- SupabaseのSQL Editorに、このファイルの中身を丸ごと貼って1回だけ実行する。
-- 実行する前に、貼った先（SQL Editor）で、いちばん下の「名簿」の2行をふたりのものに書き換える。
-- 書き換えるのはSupabaseの画面の上だけ。このファイルには書き込まない。

-- 1. 名簿（この2人だけが読み書きできる）
create table if not exists public.members (
  email   text primary key,
  name    text not null default '',
  user_id uuid
);

-- 2. 棚の中身（1行が1点。中身は data にまとめて入れる）
create table if not exists public.items (
  id         uuid primary key default gen_random_uuid(),
  data       jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. 「名簿に入っている人か」を確かめる関数
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where lower(m.email) = lower(auth.jwt() ->> 'email')
  );
$$;

-- 4. 決まり：名簿の人だけが読み書きできる
alter table public.members enable row level security;
alter table public.items   enable row level security;

drop policy if exists "members read"       on public.members;
drop policy if exists "members update own" on public.members;
drop policy if exists "items all"          on public.items;

create policy "members read" on public.members
  for select to authenticated using (public.is_member());

create policy "members update own" on public.members
  for update to authenticated
  using      (lower(email) = lower(auth.jwt() ->> 'email'))
  with check (lower(email) = lower(auth.jwt() ->> 'email'));

create policy "items all" on public.items
  for all to authenticated
  using (public.is_member()) with check (public.is_member());

-- 5. ログインした人に、表を使う許可を出す（決まりは上の4で絞っている）
grant usage on schema public to authenticated;
grant select, update on public.members to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant execute on function public.is_member() to authenticated;
revoke all on public.members from anon;
revoke all on public.items   from anon;

-- 6. ファイル置き場（PDFなど）。名簿の人だけが上げ下ろしできる
insert into storage.buckets (id, name, public)
values ('files', 'files', false)
on conflict (id) do nothing;

drop policy if exists "files read"   on storage.objects;
drop policy if exists "files insert" on storage.objects;
drop policy if exists "files delete" on storage.objects;

create policy "files read" on storage.objects
  for select to authenticated using (bucket_id = 'files' and public.is_member());
create policy "files insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'files' and public.is_member());
create policy "files delete" on storage.objects
  for delete to authenticated using (bucket_id = 'files' and public.is_member());

-- 7. 相手が入れたものを、開いたままの画面にもすぐ映す
do $$
begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null;
end $$;

-- 8. 名簿：SQL Editorに貼ったあと、その画面の上でだけ、ふたりのメールアドレスと表示名に書き換えて実行する。
--    このファイル（GitHub側）には本物のメールアドレスを書かない。公開のリポジトリなので誰でも読める。
insert into public.members (email, name) values
  ('ひとりめのメールアドレス', 'ひとりめの名前'),
  ('ふたりめのメールアドレス', 'ふたりめの名前')
on conflict (email) do update set name = excluded.name;
