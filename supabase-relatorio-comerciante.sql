-- =============================================================================
-- RELATÓRIO DO COMERCIANTE (mês a mês)
-- Rode depois do supabase-visitas-cliques.sql. Supabase → SQL Editor → New
-- query → Run. Pode rodar mais de uma vez.
--
-- relatorio_empresa(empresa, início, fim) devolve, para o período:
--   visitas ao perfil, visitantes únicos, cliques (WhatsApp, Instagram, mapa,
--   telefone, site, Facebook), comparação com o período anterior, visitas por
--   dia, posição na categoria, favoritos, avaliações e produtos.
-- Quem pode ver: o dono da empresa e a equipe (admin, editor, visualizador).
-- Não grava nada e não mostra dado pessoal de visitante.
-- =============================================================================

create or replace function public.relatorio_empresa(p_empresa uuid, p_inicio date, p_fim date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  e public.empresas%rowtype;
  v_ini timestamptz;
  v_fim timestamptz;
  v_ini_ant timestamptz;
  v_dias int;
  v_id text := p_empresa::text;
  r jsonb;
begin
  select * into e from public.empresas where id = p_empresa;
  if not found then
    raise exception 'Empresa não encontrada.';
  end if;
  if not (e.dono_id = auth.uid()
          or exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor', 'visualizador'))) then
    raise exception 'Sem permissão para ver o relatório desta empresa.';
  end if;

  -- período em horário de Brasília (fim inclusivo)
  v_ini := (p_inicio::timestamp at time zone 'America/Sao_Paulo');
  v_fim := ((p_fim + 1)::timestamp at time zone 'America/Sao_Paulo');
  v_dias := greatest(1, (p_fim - p_inicio) + 1);
  v_ini_ant := v_ini - make_interval(days => v_dias);

  with pv as (
    select tipo, alvo_tipo, visitante, criado_em
      from public.page_views
     where criado_em >= v_ini_ant and criado_em < v_fim
       and (alvo_id = v_id or (alvo_id is null and tipo = 'clique' and lower(alvo) = lower(e.nome)))
  ),
  atual as (select * from pv where criado_em >= v_ini),
  anterior as (select * from pv where criado_em < v_ini),
  ranking as (
    select x.alvo_id, count(*) as n
      from public.page_views x
      join public.empresas em on em.id::text = x.alvo_id and em.status = 'aprovada' and em.categoria = e.categoria
     where x.tipo = 'perfil' and x.criado_em >= v_ini and x.criado_em < v_fim
     group by x.alvo_id
  )
  select jsonb_build_object(
    'empresa', jsonb_build_object('id', e.id, 'nome', e.nome, 'categoria', e.categoria, 'whatsapp', e.whatsapp, 'visualizacoes_total', coalesce(e.visualizacoes, 0)),
    'periodo', jsonb_build_object('inicio', p_inicio, 'fim', p_fim, 'dias', v_dias),
    'visitas', (select count(*) from atual where tipo = 'perfil'),
    'visitantes', (select count(distinct visitante) from atual where tipo = 'perfil'),
    'visitas_antes', (select count(*) from anterior where tipo = 'perfil'),
    'cliques', (select count(*) from atual where tipo = 'clique'),
    'cliques_antes', (select count(*) from anterior where tipo = 'clique'),
    'cliques_por_tipo', coalesce((select jsonb_object_agg(alvo_tipo, n) from (
        select coalesce(alvo_tipo, 'outro') as alvo_tipo, count(*) as n from atual where tipo = 'clique' group by 1) t), '{}'::jsonb),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dia', d::date, 'visitas', coalesce(v.n, 0)) order by d)
        from generate_series(p_inicio::timestamp, p_fim::timestamp, interval '1 day') d
        left join (select (criado_em at time zone 'America/Sao_Paulo')::date as dia, count(*) as n
                     from atual where tipo = 'perfil' group by 1) v on v.dia = d::date), '[]'::jsonb),
    'posicao_categoria', (select pos from (select alvo_id, rank() over (order by n desc) as pos from ranking) z where z.alvo_id = v_id),
    'empresas_na_categoria', (select count(*) from public.empresas where status = 'aprovada' and categoria = e.categoria),
    'favoritos', (select count(*) from public.favoritos where empresa_id = e.id),
    'favoritos_novos', (select count(*) from public.favoritos where empresa_id = e.id and criado_em >= v_ini and criado_em < v_fim),
    'avaliacoes', (select count(*) from public.avaliacoes where empresa_id = e.id and status = 'aprovado' and criado_em >= v_ini and criado_em < v_fim),
    'nota_media', (select round(avg(nota)::numeric, 1) from public.avaliacoes where empresa_id = e.id and status = 'aprovado'),
    'produtos', (select count(*) from public.produtos where empresa_id = e.id and coalesce(ativo, true)),
    'fotos', coalesce(array_length(e.fotos_urls, 1), 0)
  ) into r;
  return r;
end;
$$;

grant execute on function public.relatorio_empresa(uuid, date, date) to authenticated;
