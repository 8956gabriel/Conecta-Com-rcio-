-- =============================================================================
-- VOTAÇÃO — EDITAR / EXCLUIR CADA COMÉRCIO SEPARADO (painel admin)
-- Rode depois do supabase-votacao-largada.sql. Supabase → SQL Editor → New
-- query → Run. Pode rodar mais de uma vez.
--
-- admin_opcao_enquete(votação, posição, dados, ação):
--   ação 'editar'    → muda nome, título, legenda, promoção, foto ou vídeo
--   ação 'excluir'   → tira o comércio da votação (some para o público)
--   ação 'restaurar' → devolve o comércio para a votação
-- Os votos já dados ficam guardados. Se o comércio veio de uma inscrição do
-- Comércio Iluminado, a inscrição também é atualizada (as duas ficam iguais).
-- =============================================================================

create or replace function public.admin_opcao_enquete(
  p_enquete uuid,
  p_idx integer,
  p_dados jsonb default '{}'::jsonb,
  p_acao text default 'editar'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_op jsonb;
  v_novo jsonb;
  v_insc uuid;
  k text;
  v_val text;
begin
  if not exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo = 'admin') then
    raise exception 'Apenas o administrador pode editar a votação.';
  end if;

  select e.opcoes -> p_idx into v_op from public.enquetes e where e.id = p_enquete for update;
  if v_op is null then
    raise exception 'Comércio não encontrado nesta votação.';
  end if;
  v_insc := nullif(v_op ->> 'inscricao_id', '')::uuid;

  if p_acao = 'excluir' then
    update public.enquetes set opcoes = jsonb_set(opcoes, array[p_idx::text, 'oculta'], 'true'::jsonb) where id = p_enquete;
    if v_insc is not null then
      update public.iluminado_inscricoes set status = 'recusada' where id = v_insc;
    end if;

  elsif p_acao = 'restaurar' then
    update public.enquetes set opcoes = jsonb_set(opcoes, array[p_idx::text], (opcoes -> p_idx) - 'oculta') where id = p_enquete;
    if v_insc is not null then
      update public.iluminado_inscricoes set status = 'aprovada' where id = v_insc;
    end if;

  else
    v_novo := v_op;
    foreach k in array array['texto', 'titulo', 'legenda', 'promocao', 'foto_url', 'video_url'] loop
      if p_dados ? k then
        v_val := nullif(trim(coalesce(p_dados ->> k, '')), '');
        if v_val is null then
          if k = 'texto' then raise exception 'O nome do comércio não pode ficar vazio.'; end if;
          v_novo := v_novo - k;
        else
          v_novo := jsonb_set(v_novo, array[k], to_jsonb(v_val));
        end if;
      end if;
    end loop;

    update public.enquetes
       set opcoes = jsonb_set(opcoes, array[p_idx::text],
                              v_novo || jsonb_build_object('votos', coalesce((opcoes -> p_idx ->> 'votos')::int, 0)))
     where id = p_enquete;

    if v_insc is not null then
      update public.iluminado_inscricoes i
         set nome_comercio = v_novo ->> 'texto',
             titulo = v_novo ->> 'titulo',
             legenda = v_novo ->> 'legenda',
             promocao = v_novo ->> 'promocao',
             video_url = v_novo ->> 'video_url',
             fotos = case
                       when v_novo ->> 'foto_url' is null then i.fotos
                       when jsonb_array_length(coalesce(i.fotos, '[]'::jsonb)) > 0 then jsonb_set(i.fotos, '{0}', to_jsonb(v_novo ->> 'foto_url'))
                       else jsonb_build_array(v_novo ->> 'foto_url')
                     end
       where i.id = v_insc;
    end if;
  end if;

  return (select opcoes from public.enquetes where id = p_enquete);
end;
$$;

grant execute on function public.admin_opcao_enquete(uuid, integer, jsonb, text) to authenticated;
