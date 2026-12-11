-- =============================================================================
-- CONCURSOS A PARTIR DE MODELO (Natal, Sala Iluminada, Páscoa, Dia das Mães,
-- melhor prato da festa, concurso livre)
-- Rode depois do supabase-votacao-interna.sql. Supabase → SQL Editor → New
-- query → Run. Pode rodar mais de uma vez.
--
-- - enquetes.tema: cores da página (natal, pascoa, maes, festa, neutro).
-- - Concurso com logo própria ou tema diferente de Natal tem link de
--   inscrição próprio (#/inscricao-<id>) e não recebe as inscrições do
--   Comércio Iluminado (#/iluminado).
-- =============================================================================

alter table public.enquetes
  add column if not exists tema text not null default 'natal';

-- Leitura pública (agora devolve o tema)
drop function if exists public.enquetes_publicas();
drop function if exists public.enquetes_publicas(uuid);
create function public.enquetes_publicas(p_incluir uuid default null)
returns table (
  id uuid, pergunta text, descricao text, opcoes jsonb, ativa boolean,
  exigir_localizacao boolean, encerra_em timestamptz, mostrar_resultado boolean, criada_em timestamptz,
  inicia_em timestamptz, interna boolean, nome_item text, recebe_iluminado boolean, logo_url text, tema text
)
language sql
security definer
set search_path = public
as $$
  select e.id, e.pergunta, e.descricao,
         case when e.mostrar_resultado then e.opcoes
              else coalesce((select jsonb_agg(o - 'votos' order by ord) from jsonb_array_elements(e.opcoes) with ordinality as t(o, ord)), '[]'::jsonb) end,
         e.ativa, e.exigir_localizacao, e.encerra_em, e.mostrar_resultado, e.criada_em, e.inicia_em,
         e.interna, e.nome_item, e.recebe_iluminado, e.logo_url, coalesce(e.tema, 'natal')
  from public.enquetes e
  where not e.interna or e.id = p_incluir
  order by e.criada_em desc;
$$;
grant execute on function public.enquetes_publicas(uuid) to anon, authenticated;

-- Inscrição do #/iluminado vai só para o concurso de Natal "padrão"
create or replace function public.iluminado_sincronizar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  i public.iluminado_inscricoes%rowtype;
  v_enquete uuid;
  v_idx integer;
  v_opcao jsonb;
begin
  select * into i from public.iluminado_inscricoes where id = p_id;
  if not found then return; end if;

  v_enquete := i.enquete_id;
  if v_enquete is null or not exists (select 1 from public.enquetes where id = v_enquete) then
    select id into v_enquete from public.enquetes
     where recebe_iluminado and ativa and not coalesce(interna, false)
       and coalesce(tema, 'natal') = 'natal' and logo_url is null
     order by criada_em desc limit 1;
  end if;
  if v_enquete is null then return; end if;

  v_opcao := jsonb_strip_nulls(jsonb_build_object(
    'texto', i.nome_comercio,
    'titulo', i.titulo,
    'legenda', i.legenda,
    'promocao', i.promocao,
    'foto_url', i.fotos ->> 0,
    'fotos', case when jsonb_array_length(coalesce(i.fotos, '[]'::jsonb)) > 1 then i.fotos end,
    'video_url', i.video_url,
    'inscricao_id', i.id::text,
    'oculta', case when i.status = 'recusada' then true end
  ));

  select (t.ord - 1)::int into v_idx
    from public.enquetes e, jsonb_array_elements(e.opcoes) with ordinality as t(o, ord)
   where e.id = v_enquete and t.o ->> 'inscricao_id' = i.id::text
   limit 1;

  if v_idx is null then
    if i.status = 'recusada' then return; end if; -- recusada e ainda fora: não entra
    update public.enquetes
       set opcoes = coalesce(opcoes, '[]'::jsonb) || jsonb_build_array(v_opcao || '{"votos": 0}'::jsonb)
     where id = v_enquete;
  else
    update public.enquetes
       set opcoes = jsonb_set(opcoes, array[v_idx::text],
                              v_opcao || jsonb_build_object('votos', coalesce((opcoes -> v_idx ->> 'votos')::int, 0)))
     where id = v_enquete;
  end if;

  if i.enquete_id is distinct from v_enquete then
    update public.iluminado_inscricoes set enquete_id = v_enquete where id = i.id;
  end if;
end;
$$;
