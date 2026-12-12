-- Valora: cada convite vale para UMA conta só (desde a 2.12).
-- O intermediário grava aqui, com o login da própria pessoa, qual convite ela usou.
-- Se outra conta tentar usar o mesmo código (link repassado), a chave primária recusa.
-- Rode no Supabase: SQL Editor → cole este arquivo → Run.

create table if not exists public.convites_uso (
  convite_id text primary key check (length(convite_id) between 4 and 80),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  usado_em   timestamptz not null default now()
);

alter table public.convites_uso enable row level security;
drop policy if exists "convites: dono le" on public.convites_uso;
drop policy if exists "convites: dono usa" on public.convites_uso;
create policy "convites: dono le" on public.convites_uso for select to authenticated using ((select auth.uid()) = user_id);
create policy "convites: dono usa" on public.convites_uso for insert to authenticated with check ((select auth.uid()) = user_id);

revoke all on public.convites_uso from anon, authenticated;
grant select, insert on public.convites_uso to authenticated;
