-- Valora: permite guardar as conexões de banco (Open Finance), sempre cifradas como os demais registros.
alter table public.registros drop constraint if exists registros_colecao_check;
alter table public.registros add constraint registros_colecao_check
  check (colecao in ('config', 'categorias', 'regras', 'transacao', 'boleto', 'conexao'));
