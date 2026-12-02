-- =============================================================================
-- RELATÓRIO DA RÁDIO — inserções de 30" da Rádio FM Ivatuba
--
-- Aba "Relatório da Rádio" no Painel Admin. Substitui a planilha
-- RELATÓRIO RÁDIO JOTA (uma aba por mês) por lançamentos no banco:
--
--   radio_insercoes  uma linha por conteúdo veiculado em um dia
--                    (data, horários, prestador, conteúdo, texto da inserção,
--                    secretaria solicitante e nº de spots daquela linha)
--   radio_meses      dados do rodapé de cada mês: valor do spot e as duas
--                    assinaturas (ex.: Chefe de Gabinete / Proponente)
--
-- Quem pode ver e mexer: somente administrador (central_e_admin).
--
-- Como usar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Pode rodar mais de uma vez sem problema.
-- =============================================================================

create or replace function public.central_e_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo = 'admin');
$$;

create table if not exists public.radio_insercoes (
  id bigserial primary key,
  data date not null,
  horarios text not null default '',
  prestador text not null default 'Rádio FM Ivatuba - Jota Gonçalves',
  conteudo text not null default 'Informativo',
  insercao text not null default '',
  solicitante text not null default '',
  spots int not null default 0 check (spots >= 0 and spots <= 2000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists radio_insercoes_data_idx on public.radio_insercoes (data);

create table if not exists public.radio_meses (
  mes text primary key check (mes ~ '^\d{4}-\d{2}$'),   -- ex.: 2026-09
  valor_spot numeric(10,2) not null default 9.45,
  assinatura1_nome text not null default '',
  assinatura1_cargo text not null default 'Chefe de Gabinete',
  assinatura2_nome text not null default 'Gonçalo Romão',
  assinatura2_cargo text not null default 'Proponente',
  observacao text not null default '',
  atualizado_em timestamptz not null default now()
);

alter table public.radio_insercoes enable row level security;
alter table public.radio_meses enable row level security;

drop policy if exists "admin gerencia radio_insercoes" on public.radio_insercoes;
create policy "admin gerencia radio_insercoes" on public.radio_insercoes
  for all using (public.central_e_admin()) with check (public.central_e_admin());

drop policy if exists "admin gerencia radio_meses" on public.radio_meses;
create policy "admin gerencia radio_meses" on public.radio_meses
  for all using (public.central_e_admin()) with check (public.central_e_admin());

grant select, insert, update, delete on public.radio_insercoes, public.radio_meses to authenticated;
grant usage, select on sequence public.radio_insercoes_id_seq to authenticated;

-- Textos do relatório editáveis por mês (vazio = automático)
alter table public.radio_meses
  add column if not exists titulo text not null default '',
  add column if not exists texto_periodo text not null default '',
  add column if not exists texto_valor text not null default '';

-- avisa a API do Supabase que há tabelas novas
notify pgrst, 'reload schema';
