-- =============================================================================
-- VOTAÇÃO INTERNA (só por link) — ex.: "Sala mais bonita da Prefeitura"
-- Rode depois do supabase-votacao-galeria.sql. Supabase → SQL Editor → New
-- query → Run. Pode rodar mais de uma vez.
--
-- - enquetes.interna: não aparece em #/votacao, na faixa do site nem em
--   nenhuma lista pública. Só abre pelo link direto (#/votacao-<id>).
-- - Inscrição própria por link (#/inscricao-<id>): a inscrição vai direto
--   para aquela votação (não se mistura com o Comércio Iluminado).
-- - enquetes.nome_item: como chamar cada participante (ex.: "sala").
-- - enquetes.logo_url: logo própria da votação (ex.: Sala Iluminada).
-- - Cria a votação "Sala Iluminada 2026" (interna, aguardando
--   largada, resultado só para o admin), se ainda não existir.
-- =============================================================================

alter table public.enquetes
  add column if not exists interna boolean not null default false,
  add column if not exists nome_item text,
  add column if not exists logo_url text;

-- Leitura pública: esconde as internas, a não ser a que veio pelo link
drop function if exists public.enquetes_publicas();
drop function if exists public.enquetes_publicas(uuid);
create function public.enquetes_publicas(p_incluir uuid default null)
returns table (
  id uuid, pergunta text, descricao text, opcoes jsonb, ativa boolean,
  exigir_localizacao boolean, encerra_em timestamptz, mostrar_resultado boolean, criada_em timestamptz,
  inicia_em timestamptz, interna boolean, nome_item text, recebe_iluminado boolean, logo_url text
)
language sql
security definer
set search_path = public
as $$
  select e.id, e.pergunta, e.descricao,
         case when e.mostrar_resultado then e.opcoes
              else coalesce((select jsonb_agg(o - 'votos' order by ord) from jsonb_array_elements(e.opcoes) with ordinality as t(o, ord)), '[]'::jsonb) end,
         e.ativa, e.exigir_localizacao, e.encerra_em, e.mostrar_resultado, e.criada_em, e.inicia_em,
         e.interna, e.nome_item, e.recebe_iluminado, e.logo_url
  from public.enquetes e
  where not e.interna or e.id = p_incluir
  order by e.criada_em desc;
$$;
grant execute on function public.enquetes_publicas(uuid) to anon, authenticated;

-- Sincronização: inscrição sem votação definida vai só para votação pública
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

-- Inscrição: agora aceita a votação de destino (p_enquete)
drop function if exists public.inscrever_iluminado(text, text, text, text, text, text, text, text, jsonb, text);
create or replace function public.inscrever_iluminado(
  p_nome_comercio text,
  p_responsavel text,
  p_whatsapp text,
  p_endereco text default null,
  p_instagram text default null,
  p_titulo text default null,
  p_legenda text default null,
  p_promocao text default null,
  p_fotos jsonb default '[]'::jsonb,
  p_video_url text default null,
  p_enquete uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_zap text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_id uuid;
begin
  -- Inscrição para uma votação específica (ex.: votação interna por link)
  if p_enquete is not null and not exists (
    select 1 from public.enquetes where id = p_enquete and recebe_iluminado and ativa
  ) then
    return jsonb_build_object('ok', false, 'erro', 'As inscrições desta votação estão fechadas.');
  end if;

  if length(trim(coalesce(p_nome_comercio, ''))) < 2 then
    return jsonb_build_object('ok', false, 'erro', 'Informe o nome.');
  end if;
  if length(trim(coalesce(p_responsavel, ''))) < 2 then
    return jsonb_build_object('ok', false, 'erro', 'Informe o nome do responsável.');
  end if;
  if length(v_zap) < 10 then
    return jsonb_build_object('ok', false, 'erro', 'Informe um WhatsApp com DDD.');
  end if;
  if jsonb_typeof(coalesce(p_fotos, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_fotos, '[]'::jsonb)) < 1 then
    return jsonb_build_object('ok', false, 'erro', 'Envie pelo menos 1 foto da decoração.');
  end if;
  if jsonb_array_length(p_fotos) > 5 then
    return jsonb_build_object('ok', false, 'erro', 'Envie no máximo 5 fotos.');
  end if;

  -- Mesmo comércio + mesmo WhatsApp já inscrito: atualiza em vez de duplicar
  select id into v_id from public.iluminado_inscricoes
   where lower(trim(nome_comercio)) = lower(trim(p_nome_comercio))
     and regexp_replace(whatsapp, '\D', '', 'g') = v_zap
     and (
       (p_enquete is not null and enquete_id = p_enquete)
       or (p_enquete is null and (enquete_id is null or enquete_id not in (select id from public.enquetes where coalesce(interna, false))))
     )
   limit 1;

  if v_id is not null then
    update public.iluminado_inscricoes set
      responsavel = left(trim(p_responsavel), 120),
      endereco = left(nullif(trim(coalesce(p_endereco, '')), ''), 200),
      instagram = left(nullif(trim(coalesce(p_instagram, '')), ''), 80),
      titulo = left(nullif(trim(coalesce(p_titulo, '')), ''), 120),
      legenda = left(nullif(trim(coalesce(p_legenda, '')), ''), 1500),
      promocao = left(nullif(trim(coalesce(p_promocao, '')), ''), 200),
      fotos = p_fotos,
      video_url = nullif(trim(coalesce(p_video_url, '')), ''),
      status = case when status = 'recusada' then 'pendente' else status end
    where id = v_id;
    return jsonb_build_object('ok', true, 'atualizada', true);
  end if;

  -- Freio contra robô: no máximo 300 inscrições por dia
  if (select count(*) from public.iluminado_inscricoes where criado_em > now() - interval '1 day') >= 300 then
    return jsonb_build_object('ok', false, 'erro', 'Muitas inscrições hoje. Tente novamente amanhã.');
  end if;

  insert into public.iluminado_inscricoes
    (nome_comercio, responsavel, whatsapp, endereco, instagram, titulo, legenda, promocao, fotos, video_url, enquete_id)
  values (
    left(trim(p_nome_comercio), 120), left(trim(p_responsavel), 120), left(trim(p_whatsapp), 30),
    left(nullif(trim(coalesce(p_endereco, '')), ''), 200), left(nullif(trim(coalesce(p_instagram, '')), ''), 80),
    left(nullif(trim(coalesce(p_titulo, '')), ''), 120), left(nullif(trim(coalesce(p_legenda, '')), ''), 1500),
    left(nullif(trim(coalesce(p_promocao, '')), ''), 200), p_fotos, nullif(trim(coalesce(p_video_url, '')), ''),
    p_enquete
  );
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.inscrever_iluminado(text, text, text, text, text, text, text, text, jsonb, text, uuid) to anon, authenticated;

-- Cria a votação interna da Prefeitura (se ainda não existir)
insert into public.enquetes (pergunta, descricao, opcoes, ativa, exigir_localizacao, raio_km, encerra_em, mostrar_resultado, recebe_iluminado, interna, nome_item, inicia_em, logo_url)
select 'Sala Iluminada 2026 — vote na sala mais bonita da Prefeitura',
       'Votação interna entre as salas e repartições da Prefeitura de Ivatuba. Escolha a decoração de Natal mais bonita.',
       '[]'::jsonb, true, false, 12, '2026-12-22 23:59:59-03'::timestamptz, false, true, true, 'sala',
       '2100-01-01T00:00:00Z'::timestamptz, '/sala-iluminada-logo.webp'
where not exists (select 1 from public.enquetes where interna and (pergunta ilike 'Sala mais bonita%' or pergunta ilike 'Sala Iluminada%'));

-- Se a votação já tinha sido criada antes, põe a logo e o nome Sala Iluminada
update public.enquetes
   set logo_url = '/sala-iluminada-logo.webp',
       pergunta = 'Sala Iluminada 2026 — vote na sala mais bonita da Prefeitura'
 where interna and pergunta ilike 'Sala mais bonita da Prefeitura%' and logo_url is null;
