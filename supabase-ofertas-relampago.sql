-- =============================================================================
-- OFERTAS RELÂMPAGO — promoção que vale só por algumas horas
-- Supabase → SQL Editor → New query → Run. Pode rodar mais de uma vez.
--
-- O comerciante publica no painel dele (título, preço de/por, foto, duração).
-- Aparece na página inicial e em "Hoje" com contagem regressiva e some sozinha
-- quando acaba. No máximo 2 ofertas no ar ao mesmo tempo por empresa.
-- =============================================================================

create table if not exists public.ofertas_relampago (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  titulo text not null check (length(titulo) between 2 and 80),
  descricao text check (descricao is null or length(descricao) <= 300),
  preco_de numeric(10,2),
  preco_por numeric(10,2),
  foto_url text,
  inicio timestamptz not null default now(),
  fim timestamptz not null,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  check (fim > inicio and fim <= inicio + interval '3 days')
);
create index if not exists ofertas_relampago_fim_idx on public.ofertas_relampago (fim desc);

alter table public.ofertas_relampago enable row level security;

-- Todos veem as ofertas ativas de empresas aprovadas
drop policy if exists "todos veem ofertas relampago" on public.ofertas_relampago;
create policy "todos veem ofertas relampago" on public.ofertas_relampago for select using (
  ativa and exists (select 1 from public.empresas e where e.id = empresa_id and e.status = 'aprovada')
);

-- O dono da empresa vê e cuida das ofertas dele
drop policy if exists "dono cuida das ofertas" on public.ofertas_relampago;
create policy "dono cuida das ofertas" on public.ofertas_relampago for all
  using (exists (select 1 from public.empresas e where e.id = empresa_id and e.dono_id = auth.uid()))
  with check (exists (select 1 from public.empresas e where e.id = empresa_id and e.dono_id = auth.uid()));

-- A equipe (admin e editor) vê e modera tudo
drop policy if exists "equipe modera ofertas" on public.ofertas_relampago;
create policy "equipe modera ofertas" on public.ofertas_relampago for all
  using (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor')))
  with check (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor')));

-- No máximo 2 ofertas no ar ao mesmo tempo por empresa
create or replace function public.ofertas_relampago_limite()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ativa and (select count(*) from public.ofertas_relampago
                     where empresa_id = new.empresa_id and ativa and fim > now() and id <> new.id) >= 2 then
    raise exception 'Você já tem 2 ofertas relâmpago no ar. Encerre uma para publicar outra.';
  end if;
  return new;
end;
$$;
drop trigger if exists ofertas_relampago_limite on public.ofertas_relampago;
create trigger ofertas_relampago_limite before insert or update of ativa on public.ofertas_relampago
  for each row execute function public.ofertas_relampago_limite();
