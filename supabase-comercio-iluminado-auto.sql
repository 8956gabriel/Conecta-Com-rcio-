-- =============================================================================
-- COMÉRCIO ILUMINADO — INSCRIÇÃO ENTRA NA VOTAÇÃO NA HORA
-- Rode depois do supabase-comercio-iluminado.sql. Supabase → SQL Editor →
-- New query → Run. Pode rodar mais de uma vez.
--
-- - A votação marcada "Recebe inscrições do Comércio Iluminado" ganha uma
--   opção nova a cada inscrição (com foto, título, legenda e promoção).
-- - Se o comerciante reenviar a inscrição, a opção dele é atualizada.
-- - Recusar (ou excluir) a inscrição tira o comércio da votação; aprovar de
--   novo coloca de volta. Os votos já dados ficam guardados.
-- - Se ainda não existir, cria a votação "Comércio Iluminado 2026" (aberta até
--   22/12/2026 23:59, resultado só para o admin) e já coloca as inscrições
--   que existem.
-- =============================================================================

alter table public.enquetes
  add column if not exists recebe_iluminado boolean not null default false;

alter table public.iluminado_inscricoes
  add column if not exists enquete_id uuid references public.enquetes(id) on delete set null;

-- -----------------------------------------------------------------------------
-- Coloca / atualiza / esconde a opção da inscrição na votação
-- -----------------------------------------------------------------------------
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

create or replace function public.iluminado_trg_sincronizar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.iluminado_sincronizar(new.id);
  return new;
end;
$$;

drop trigger if exists iluminado_sincroniza on public.iluminado_inscricoes;
create trigger iluminado_sincroniza
  after insert or update of nome_comercio, titulo, legenda, promocao, fotos, video_url, status
  on public.iluminado_inscricoes
  for each row execute function public.iluminado_trg_sincronizar();

-- Excluiu a inscrição: esconde a opção (não apaga, para não bagunçar os votos)
create or replace function public.iluminado_trg_excluir()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_idx integer;
begin
  if old.enquete_id is null then return old; end if;
  select (t.ord - 1)::int into v_idx
    from public.enquetes e, jsonb_array_elements(e.opcoes) with ordinality as t(o, ord)
   where e.id = old.enquete_id and t.o ->> 'inscricao_id' = old.id::text
   limit 1;
  if v_idx is not null then
    update public.enquetes set opcoes = jsonb_set(opcoes, array[v_idx::text, 'oculta'], 'true'::jsonb)
     where id = old.enquete_id;
  end if;
  return old;
end;
$$;

drop trigger if exists iluminado_exclui on public.iluminado_inscricoes;
create trigger iluminado_exclui
  before delete on public.iluminado_inscricoes
  for each row execute function public.iluminado_trg_excluir();

-- -----------------------------------------------------------------------------
-- Votar: não aceita voto em opção escondida (resto igual ao
-- supabase-votacao-resultado-admin.sql)
-- -----------------------------------------------------------------------------
create or replace function public.votar_enquete(
  p_enquete uuid,
  p_opcao integer,
  p_dispositivo text,
  p_impressao text default null,
  p_lat double precision default null,
  p_lng double precision default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.enquetes%rowtype;
  v_headers json;
  v_ip text;
  v_ip_hash text;
  v_dist double precision;
  v_qtd_ip integer;
begin
  select * into e from public.enquetes where id = p_enquete for update;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Votação não encontrada.');
  end if;
  if not e.ativa or (e.encerra_em is not null and e.encerra_em < now()) then
    return jsonb_build_object('ok', false, 'erro', 'Esta votação já foi encerrada.');
  end if;
  if p_opcao is null or p_opcao < 0 or p_opcao >= jsonb_array_length(e.opcoes)
     or coalesce((e.opcoes -> p_opcao ->> 'oculta')::boolean, false) then
    return jsonb_build_object('ok', false, 'erro', 'Opção inválida.');
  end if;
  if coalesce(length(p_dispositivo), 0) < 8 then
    return jsonb_build_object('ok', false, 'erro', 'Não consegui identificar o seu aparelho. Recarregue a página.');
  end if;

  if exists (select 1 from public.enquete_votos where enquete_id = p_enquete and dispositivo_id = p_dispositivo) then
    return jsonb_build_object('ok', false, 'ja_votou', true, 'erro', 'Este aparelho já votou nesta votação.');
  end if;

  begin
    v_headers := current_setting('request.headers', true)::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := trim(split_part(coalesce(v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip', v_headers ->> 'x-forwarded-for', ''), ',', 1));
  v_ip_hash := case when v_ip <> '' then md5(v_ip || ':' || p_enquete::text) end;

  if p_impressao is not null and v_ip_hash is not null and exists (
    select 1 from public.enquete_votos
    where enquete_id = p_enquete and impressao = p_impressao and ip_hash = v_ip_hash
  ) then
    return jsonb_build_object('ok', false, 'ja_votou', true, 'erro', 'Este aparelho já votou nesta votação.');
  end if;

  if v_ip_hash is not null then
    select count(*) into v_qtd_ip from public.enquete_votos where enquete_id = p_enquete and ip_hash = v_ip_hash;
    if v_qtd_ip >= 8 then
      return jsonb_build_object('ok', false, 'erro', 'Limite de votos desta rede de internet atingido.');
    end if;
  end if;

  if e.exigir_localizacao and e.centro_lat is not null and e.centro_lng is not null then
    if p_lat is null or p_lng is null then
      return jsonb_build_object('ok', false, 'precisa_localizacao', true, 'erro', 'Ative a localização do celular para votar.');
    end if;
    v_dist := 6371 * 2 * asin(sqrt(
      power(sin(radians(p_lat - e.centro_lat) / 2), 2) +
      cos(radians(e.centro_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - e.centro_lng) / 2), 2)
    ));
    if v_dist > e.raio_km then
      return jsonb_build_object('ok', false, 'fora_da_area', true, 'erro', 'Esta votação é só para quem está na cidade. Sua localização está fora da área permitida.');
    end if;
  end if;

  insert into public.enquete_votos (enquete_id, opcao, dispositivo_id, impressao, ip_hash, latitude, longitude)
  values (p_enquete, p_opcao, p_dispositivo, p_impressao, v_ip_hash, round(p_lat::numeric, 3), round(p_lng::numeric, 3));

  update public.enquetes
     set opcoes = jsonb_set(opcoes, array[p_opcao::text, 'votos'],
                            to_jsonb(coalesce((opcoes -> p_opcao ->> 'votos')::int, 0) + 1))
   where id = p_enquete;

  return jsonb_build_object('ok', true, 'opcoes', (
    select case when x.mostrar_resultado then x.opcoes
                else coalesce((select jsonb_agg(o - 'votos' order by ord) from jsonb_array_elements(x.opcoes) with ordinality as t(o, ord)), '[]'::jsonb) end
    from public.enquetes x where x.id = p_enquete));
exception when unique_violation then
  return jsonb_build_object('ok', false, 'ja_votou', true, 'erro', 'Este aparelho já votou nesta votação.');
end;
$$;

grant execute on function public.votar_enquete(uuid, integer, text, text, double precision, double precision) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Cria a votação do Comércio Iluminado (se ainda não houver) e coloca nela
-- as inscrições que já existem
-- -----------------------------------------------------------------------------
insert into public.enquetes (pergunta, descricao, opcoes, ativa, exigir_localizacao, raio_km, encerra_em, mostrar_resultado, recebe_iluminado)
select 'Comércio Iluminado 2026 — vote na vitrine mais bonita',
       'Escolha a decoração de Natal mais criativa do comércio de Ivatuba. Resultado dia 23/12/2026.',
       '[]'::jsonb, true, true, 12, '2026-12-22 23:59:59-03'::timestamptz, false, true
where not exists (select 1 from public.enquetes where recebe_iluminado);

do $$
declare r record;
begin
  for r in select id from public.iluminado_inscricoes where status <> 'recusada' order by criado_em loop
    perform public.iluminado_sincronizar(r.id);
  end loop;
end $$;
