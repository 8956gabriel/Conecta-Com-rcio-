-- =============================================================================
-- CUPOM COM QR CODE NO CAIXA
-- Supabase → SQL Editor → New query → Run. Pode rodar mais de uma vez.
--
-- Cada pessoa que toca em "Pegar cupom" no perfil da empresa ganha um código
-- só dela (ex.: K7Q2PM) e um QR Code. No caixa, o comerciante lê o QR com a
-- câmera do celular (ou digita o código) e confirma o uso — dá pra informar o
-- valor da venda. Assim o comerciante vê quantas vendas o Conecta trouxe.
-- Cada código vale uma vez.
-- =============================================================================

create table if not exists public.cupom_resgates (
  id uuid primary key default gen_random_uuid(),
  cupom_id uuid not null references public.cupons(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  codigo text not null unique,
  aparelho text not null,
  criado_em timestamptz not null default now(),
  usado_em timestamptz,
  usado_por uuid,
  valor_venda numeric(10,2)
);
create index if not exists cupom_resgates_empresa_idx on public.cupom_resgates (empresa_id, criado_em desc);
create index if not exists cupom_resgates_aparelho_idx on public.cupom_resgates (aparelho, cupom_id);

alter table public.cupom_resgates enable row level security;
drop policy if exists "dono e equipe veem resgates" on public.cupom_resgates;
create policy "dono e equipe veem resgates" on public.cupom_resgates for select using (
  exists (select 1 from public.empresas e where e.id = empresa_id and e.dono_id = auth.uid())
  or exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor', 'visualizador'))
);

-- Pegar o cupom: devolve o código desta pessoa (o mesmo, se ela já pegou e não usou)
create or replace function public.pegar_cupom(p_cupom uuid, p_aparelho text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.cupons%rowtype;
  v_cod text;
  v_tent int := 0;
  r public.cupom_resgates%rowtype;
begin
  if coalesce(length(p_aparelho), 0) < 8 then
    return jsonb_build_object('ok', false, 'erro', 'Não foi possível identificar o aparelho.');
  end if;
  select * into c from public.cupons where id = p_cupom;
  if not found or not c.ativo then
    return jsonb_build_object('ok', false, 'erro', 'Este cupom não está mais disponível.');
  end if;
  if c.validade is not null and c.validade < (now() at time zone 'America/Sao_Paulo')::date then
    return jsonb_build_object('ok', false, 'erro', 'Este cupom já venceu.');
  end if;

  select * into r from public.cupom_resgates
   where cupom_id = p_cupom and aparelho = p_aparelho and usado_em is null
   order by criado_em desc limit 1;
  if found then
    return jsonb_build_object('ok', true, 'codigo', r.codigo, 'novo', false);
  end if;
  if exists (select 1 from public.cupom_resgates where cupom_id = p_cupom and aparelho = p_aparelho and usado_em is not null) then
    return jsonb_build_object('ok', false, 'erro', 'Você já usou este cupom. Fique de olho nas próximas ofertas!');
  end if;
  if (select count(*) from public.cupom_resgates where aparelho = p_aparelho and criado_em > now() - interval '1 day') >= 20 then
    return jsonb_build_object('ok', false, 'erro', 'Muitos cupons hoje. Tente amanhã.');
  end if;

  loop
    v_tent := v_tent + 1;
    v_cod := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.cupom_resgates where codigo = v_cod) or v_tent > 10;
  end loop;

  insert into public.cupom_resgates (cupom_id, empresa_id, codigo, aparelho)
  values (p_cupom, c.empresa_id, v_cod, p_aparelho);
  return jsonb_build_object('ok', true, 'codigo', v_cod, 'novo', true);
end;
$$;
grant execute on function public.pegar_cupom(uuid, text) to anon, authenticated;

-- Consultar um código (cliente mostrando / caixa conferindo)
create or replace function public.ver_cupom(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.cupom_resgates%rowtype;
  c public.cupons%rowtype;
  e public.empresas%rowtype;
  v_pode boolean;
begin
  select * into r from public.cupom_resgates where codigo = upper(trim(p_codigo));
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Código não encontrado. Confira as letras.');
  end if;
  select * into c from public.cupons where id = r.cupom_id;
  select * into e from public.empresas where id = r.empresa_id;
  v_pode := e.dono_id = auth.uid() or exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor'));
  return jsonb_build_object(
    'ok', true,
    'codigo', r.codigo,
    'titulo', c.titulo, 'descricao', c.descricao, 'desconto_percentual', c.desconto_percentual, 'validade', c.validade,
    'empresa', e.nome, 'empresa_id', e.id,
    'status', case when r.usado_em is not null then 'usado'
                   when not c.ativo then 'inativo'
                   when c.validade is not null and c.validade < (now() at time zone 'America/Sao_Paulo')::date then 'vencido'
                   else 'valido' end,
    'usado_em', r.usado_em, 'valor_venda', case when v_pode then r.valor_venda end,
    'pode_confirmar', v_pode
  );
end;
$$;
grant execute on function public.ver_cupom(text) to anon, authenticated;

-- Confirmar o uso no caixa (só o dono da empresa ou a equipe)
create or replace function public.usar_cupom(p_codigo text, p_valor numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.cupom_resgates%rowtype;
  c public.cupons%rowtype;
  e public.empresas%rowtype;
begin
  select * into r from public.cupom_resgates where codigo = upper(trim(p_codigo)) for update;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'Código não encontrado.');
  end if;
  select * into e from public.empresas where id = r.empresa_id;
  if not (e.dono_id = auth.uid() or exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo in ('admin', 'editor'))) then
    return jsonb_build_object('ok', false, 'erro', 'Este cupom é de outra empresa (' || e.nome || ').');
  end if;
  if r.usado_em is not null then
    return jsonb_build_object('ok', false, 'erro', 'Este cupom já foi usado em ' || to_char(r.usado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.');
  end if;
  select * into c from public.cupons where id = r.cupom_id;
  if c.validade is not null and c.validade < (now() at time zone 'America/Sao_Paulo')::date then
    return jsonb_build_object('ok', false, 'erro', 'Este cupom venceu em ' || to_char(c.validade, 'DD/MM/YYYY') || '.');
  end if;
  update public.cupom_resgates
     set usado_em = now(), usado_por = auth.uid(), valor_venda = case when p_valor is not null and p_valor > 0 then round(p_valor, 2) end
   where id = r.id;
  update public.cupons set usos_atuais = coalesce(usos_atuais, 0) + 1 where id = r.cupom_id;
  return jsonb_build_object('ok', true, 'titulo', c.titulo, 'desconto_percentual', c.desconto_percentual);
end;
$$;
grant execute on function public.usar_cupom(text, numeric) to authenticated;
