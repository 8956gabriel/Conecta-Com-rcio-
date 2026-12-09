-- =============================================================================
-- COMÉRCIO ILUMINADO — INSCRIÇÃO DOS COMERCIANTES (link público, sem login)
-- Rode este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Pode rodar mais de uma vez sem problema.
-- Precisa já ter rodado: supabase-votacao-publica.sql e
-- supabase-votacao-resultado-admin.sql (a votação em si).
--
-- Como funciona:
--   1) O comerciante abre o link  seusite/#/iluminado  e preenche a inscrição
--      (nome do comércio, responsável, WhatsApp, endereço, fotos da vitrine).
--   2) A inscrição chega no Painel Admin → Enquetes → "Inscrições do
--      Comércio Iluminado", como "pendente".
--   3) O admin aprova e clica em "Pôr na votação": o comércio vira uma opção
--      da votação, com foto, título e legenda.
--   4) A população vota no link  seusite/#/votacao  (sem cadastro).
-- O público NÃO consegue ler as inscrições (telefone etc. ficam protegidos).
-- =============================================================================

create table if not exists public.iluminado_inscricoes (
  id uuid primary key default gen_random_uuid(),
  nome_comercio text not null,
  responsavel text not null,
  whatsapp text not null,
  endereco text,
  instagram text,
  titulo text,
  legenda text,
  promocao text,
  fotos jsonb not null default '[]'::jsonb,
  video_url text,
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  criado_em timestamptz not null default now()
);
create index if not exists iluminado_inscricoes_criado_idx on public.iluminado_inscricoes (criado_em desc);

alter table public.iluminado_inscricoes enable row level security;

drop policy if exists "admin gerencia inscricoes iluminado" on public.iluminado_inscricoes;
create policy "admin gerencia inscricoes iluminado" on public.iluminado_inscricoes
  for all using (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo = 'admin'))
  with check (exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo = 'admin'));

-- Editor (se o perfil existir no seu banco) também cuida das enquetes
do $$
begin
  if exists (select 1 from pg_proc where proname = 'central_e_editor') then
    execute 'drop policy if exists "editor gerencia inscricoes iluminado" on public.iluminado_inscricoes';
    execute 'create policy "editor gerencia inscricoes iluminado" on public.iluminado_inscricoes
               for all using (public.central_e_editor()) with check (public.central_e_editor())';
  end if;
end $$;
-- Não existe policy de INSERT pública: a inscrição só entra pela função abaixo.

-- -----------------------------------------------------------------------------
-- Função de inscrição (chamada pelo site sem login)
-- -----------------------------------------------------------------------------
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
  p_video_url text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_zap text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_id uuid;
begin
  if length(trim(coalesce(p_nome_comercio, ''))) < 2 then
    return jsonb_build_object('ok', false, 'erro', 'Informe o nome do comércio.');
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
    (nome_comercio, responsavel, whatsapp, endereco, instagram, titulo, legenda, promocao, fotos, video_url)
  values (
    left(trim(p_nome_comercio), 120), left(trim(p_responsavel), 120), left(trim(p_whatsapp), 30),
    left(nullif(trim(coalesce(p_endereco, '')), ''), 200), left(nullif(trim(coalesce(p_instagram, '')), ''), 80),
    left(nullif(trim(coalesce(p_titulo, '')), ''), 120), left(nullif(trim(coalesce(p_legenda, '')), ''), 1500),
    left(nullif(trim(coalesce(p_promocao, '')), ''), 200), p_fotos, nullif(trim(coalesce(p_video_url, '')), '')
  );
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.inscrever_iluminado(text, text, text, text, text, text, text, text, jsonb, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Fotos/vídeo da inscrição: quem não tem login pode ENVIAR arquivo só na
-- pasta "iluminado/" do bucket público "uploads" (não pode apagar nem trocar).
-- -----------------------------------------------------------------------------
drop policy if exists "publico envia fotos iluminado" on storage.objects;
create policy "publico envia fotos iluminado" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'uploads' and name like 'iluminado/%');

-- CONFERÊNCIA (só leitura) — rode depois, se quiser:
-- select nome_comercio, responsavel, status, criado_em from public.iluminado_inscricoes order by criado_em desc;
