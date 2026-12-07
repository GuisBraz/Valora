-- Valora: estrutura inicial.
-- O banco só guarda dados cifrados no aparelho. Nenhuma coluna tem valor, descrição ou categoria legíveis.
-- Rode no Supabase: SQL Editor → cole este arquivo → Run.

-- Cofre: o segredo de 32 bytes do usuário, cifrado com a senha e com o código de recuperação.
create table if not exists public.cofres (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  versao            smallint not null default 1,
  cofre_senha       text not null check (length(cofre_senha) between 40 and 200),
  cofre_recuperacao text not null check (length(cofre_recuperacao) between 40 and 200),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

-- Registros: cada lançamento, boleto, lista de regras etc. vira uma linha cifrada.
-- id = HMAC do id real (o banco não consegue ligar linhas a transações do banco).
create table if not exists public.registros (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id            uuid not null,
  colecao       text not null check (colecao in ('config', 'categorias', 'regras', 'transacao', 'boleto')),
  dados         text not null default '' check (length(dados) <= 200000),
  excluido      boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);

create or replace function public.valora_tocar_atualizado() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists tocar on public.cofres;
create trigger tocar before update on public.cofres for each row execute function public.valora_tocar_atualizado();
drop trigger if exists tocar on public.registros;
create trigger tocar before update on public.registros for each row execute function public.valora_tocar_atualizado();

-- Segurança por linha: cada usuário só enxerga e altera o que é dele.
alter table public.cofres enable row level security;
alter table public.registros enable row level security;

drop policy if exists "cofre: dono le" on public.cofres;
drop policy if exists "cofre: dono cria" on public.cofres;
drop policy if exists "cofre: dono altera" on public.cofres;
create policy "cofre: dono le" on public.cofres for select to authenticated using ((select auth.uid()) = user_id);
create policy "cofre: dono cria" on public.cofres for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "cofre: dono altera" on public.cofres for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- sem policy de delete: o cofre só some junto com a conta

drop policy if exists "registros: dono le" on public.registros;
drop policy if exists "registros: dono cria" on public.registros;
drop policy if exists "registros: dono altera" on public.registros;
create policy "registros: dono le" on public.registros for select to authenticated using ((select auth.uid()) = user_id);
create policy "registros: dono cria" on public.registros for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "registros: dono altera" on public.registros for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- exclusão é lógica (excluido = true): assim o tempo real avisa os outros aparelhos sem vazar nada

-- Acesso pela API só para quem está logado (anônimo não vê nada). Sem DELETE: nem o próprio app apaga linhas.
revoke all on public.cofres, public.registros from anon, authenticated;
grant select, insert, update on public.cofres, public.registros to authenticated;

-- Tempo real: avisa os aparelhos conectados quando um registro muda.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'registros') then
    alter publication supabase_realtime add table public.registros;
  end if;
end $$;
