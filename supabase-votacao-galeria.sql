-- =============================================================================
-- VOTAÇÃO — TODAS AS FOTOS DE CADA COMÉRCIO
-- Rode depois do supabase-votacao-opcoes-admin.sql. Supabase → SQL Editor →
-- New query → Run. Pode rodar mais de uma vez.
--
-- Antes só a 1ª foto da inscrição ia para a votação. Agora vão todas (até 5),
-- para o público ver a galeria completa. Os votos não mudam.
-- =============================================================================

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
     where recebe_iluminado and ativa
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

-- Atualiza os comércios que já estão na votação
do $$
declare r record;
begin
  for r in select id from public.iluminado_inscricoes where status <> 'recusada' order by criado_em loop
    perform public.iluminado_sincronizar(r.id);
  end loop;
end $$;
