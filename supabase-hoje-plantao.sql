-- =============================================================================
-- HOJE EM IVATUBA — farmácia de plantão
-- Supabase → SQL Editor → New query → Run. Pode rodar mais de uma vez.
--
-- Tabela farmacia_plantao: o admin/editor cadastra o plantão (de um dia até
-- outro) e a página "Hoje em Ivatuba" (#/hoje) mostra a farmácia do dia.
-- Todos podem ler; só a equipe cadastra.
-- =============================================================================

create table if not exists public.farmacia_plantao (
  id uuid primary key default gen_random_uuid(),
  farmacia text not null,
  telefone text,
  endereco text,
  data_inicio date not null,
  data_fim date not null,
  criado_em timestamptz not null default now(),
  check (data_fim >= data_inicio)
);
create index if not exists farmacia_plantao_datas_idx on public.farmacia_plantao (data_inicio, data_fim);

alter table public.farmacia_plantao enable row level security;

drop policy if exists "todos leem plantao" on public.farmacia_plantao;
create policy "todos leem plantao" on public.farmacia_plantao for select using (true);

drop policy if exists "equipe gerencia plantao" on public.farmacia_plantao;
create policy "equipe gerencia plantao" on public.farmacia_plantao
  for all using (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor')))
  with check (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor')));
