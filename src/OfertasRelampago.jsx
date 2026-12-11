// =============================================================================
// OFERTAS RELÂMPAGO — promoção que vale só por algumas horas.
// - OfertasRelampagoVitrine: faixa na página inicial e em "Hoje" (contagem
//   regressiva ao vivo, botão WhatsApp). Some quando não há oferta no ar.
// - PainelOfertasRelampago: o comerciante cria/encerra no painel dele.
// - AdminOfertasRelampago: a equipe vê e encerra qualquer oferta.
// Banco: supabase-ofertas-relampago.sql
// =============================================================================
import React, { useEffect, useState } from "react";
import { supabase, supabaseConfigurado } from "./supabaseClient";
import { imagemCompativel } from "./shared/imagemCompativel";

const TINTA = "#243447";
const LINHA = "#E1E8EF";
const CINZA = "#66768A";
const RAIO = "#F59E0B";
const RAIO_ESCURO = "#B45309";

const reais = (v) => (v == null || v === "" ? "" : `R$ ${Number(v).toFixed(2).replace(".", ",")}`);
const zap = (n, texto) => {
  const d = String(n || "").replace(/\D/g, "");
  return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? "55" + d : d}?text=${encodeURIComponent(texto)}` : null;
};

function useRelogio(ms = 1000) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return agora;
}

function faltam(fim, agora) {
  const s = Math.max(0, Math.floor((new Date(fim).getTime() - agora) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sg = s % 60;
  return { s, texto: h > 0 ? `${h}h ${String(m).padStart(2, "0")}min` : `${String(m).padStart(2, "0")}:${String(sg).padStart(2, "0")}` };
}

// -----------------------------------------------------------------------------
// Vitrine pública
// -----------------------------------------------------------------------------
export function OfertasRelampagoVitrine({ compacto = false }) {
  const [ofertas, setOfertas] = useState(null);
  const agora = useRelogio(1000);

  useEffect(() => {
    if (!supabaseConfigurado) { setOfertas([]); return; }
    const buscar = () => supabase.from("ofertas_relampago")
      .select("*, empresas(id, nome, whatsapp, logo_url)")
      .eq("ativa", true).lte("inicio", new Date().toISOString()).gt("fim", new Date().toISOString())
      .order("fim").limit(12)
      .then(({ data, error }) => setOfertas(error ? [] : data || []));
    buscar();
    const t = setInterval(buscar, 60000);
    return () => clearInterval(t);
  }, []);

  const noAr = (ofertas || []).filter((o) => new Date(o.fim).getTime() > agora);
  if (!noAr.length) return null;

  return (
    <section className={compacto ? "" : "cg-container mx-auto px-4 md:px-6 py-8"}>
      <div className="rounded-3xl p-4 md:p-5" style={{ background: "linear-gradient(135deg, #FFF7E6, #FFEFD2)", border: `2px solid ${RAIO}` }}>
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h2 className="font-display font-extrabold text-lg md:text-xl flex items-center gap-2" style={{ color: TINTA }}>
            <span className="text-2xl animate-pulse">⚡</span> Ofertas relâmpago
          </h2>
          <span className="font-body text-xs font-bold px-2.5 py-1 rounded-full" style={{ background: RAIO, color: "#fff" }}>Só por poucas horas</span>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
          {noAr.map((o) => {
            const f = faltam(o.fim, agora);
            const urgente = f.s < 3600;
            const desconto = o.preco_de && o.preco_por && Number(o.preco_de) > Number(o.preco_por) ? Math.round((1 - o.preco_por / o.preco_de) * 100) : null;
            const link = zap(o.empresas?.whatsapp, `Olá! Vi a oferta relâmpago "${o.titulo}" no Conecta Comércio. Ainda está valendo?`);
            return (
              <article key={o.id} className="snap-start shrink-0 w-64 rounded-2xl bg-white overflow-hidden border flex flex-col" style={{ borderColor: LINHA }}>
                <div className="relative h-32" style={{ background: "#FDF3E1" }}>
                  {o.foto_url ? <img src={o.foto_url} alt="" loading="lazy" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-5xl">⚡</div>}
                  {desconto && <span className="absolute top-2 left-2 font-display font-extrabold text-sm px-2 py-0.5 rounded-lg text-white" style={{ background: "#DC2626" }}>-{desconto}%</span>}
                  <span className="absolute bottom-2 right-2 font-body text-[11px] font-extrabold px-2 py-1 rounded-lg tabular-nums" style={{ background: urgente ? "#DC2626" : "rgba(0,0,0,.7)", color: "#fff" }}>
                    ⏱ acaba em {f.texto}
                  </span>
                </div>
                <div className="p-3 flex flex-col flex-1">
                  <p className="font-body text-[11px] font-bold truncate" style={{ color: RAIO_ESCURO }}>{o.empresas?.nome}</p>
                  <p className="font-display font-bold text-sm leading-snug" style={{ color: TINTA }}>{o.titulo}</p>
                  {o.descricao && <p className="font-body text-xs mt-1 line-clamp-2" style={{ color: CINZA }}>{o.descricao}</p>}
                  <div className="flex items-end gap-2 mt-2">
                    {o.preco_de && <span className="font-body text-xs line-through" style={{ color: CINZA }}>{reais(o.preco_de)}</span>}
                    {o.preco_por && <span className="font-display font-extrabold text-lg" style={{ color: "#DC2626" }}>{reais(o.preco_por)}</span>}
                  </div>
                  {link && <a href={link} target="_blank" rel="noreferrer" className="mt-auto pt-3"><span className="block text-center font-body text-xs font-extrabold py-2 rounded-xl text-white" style={{ background: "#25D366" }}>💬 Quero essa oferta</span></a>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// -----------------------------------------------------------------------------
// Painel do comerciante
// -----------------------------------------------------------------------------
const DURACOES = [
  { id: "2h", rotulo: "2 horas", calc: () => new Date(Date.now() + 2 * 3600000) },
  { id: "4h", rotulo: "4 horas", calc: () => new Date(Date.now() + 4 * 3600000) },
  { id: "hoje", rotulo: "Até o fim do dia", calc: () => { const d = new Date(); d.setHours(23, 59, 0, 0); return d; } },
  { id: "amanha", rotulo: "Até amanhã à noite", calc: () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(23, 59, 0, 0); return d; } },
];

export function PainelOfertasRelampago({ empresaId, nomeEmpresa = "", aoPublicar = null }) {
  const vazio = { titulo: "", descricao: "", preco_de: "", preco_por: "", foto_url: "", duracao: "4h" };
  const [f, setF] = useState(vazio);
  const [lista, setLista] = useState(null);
  const [msg, setMsg] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const agora = useRelogio(1000);

  const carregar = () => {
    if (!empresaId || !supabaseConfigurado) { setLista([]); return; }
    supabase.from("ofertas_relampago").select("*").eq("empresa_id", empresaId).order("criado_em", { ascending: false }).limit(20).then(({ data, error }) => {
      if (error) { setMsg({ erro: true, t: /relation|schema cache|does not exist/i.test(error.message) ? "As ofertas relâmpago ainda não foram ativadas. Avise a organização (falta rodar supabase-ofertas-relampago.sql)." : error.message }); setLista([]); return; }
      setLista(data || []);
    });
  };
  useEffect(carregar, [empresaId]);

  const enviarFoto = async (e) => {
    const original = e.target.files?.[0];
    e.target.value = "";
    if (!original) return;
    setEnviandoFoto(true);
    try {
      const arquivo = await imagemCompativel(original);
      const caminho = `relampago/${Date.now()}-${(arquivo.name || "foto").replace(/[^a-zA-Z0-9.]/g, "_")}`;
      const { error } = await supabase.storage.from("fotos-produtos").upload(caminho, arquivo, { contentType: arquivo.type });
      if (error) throw error;
      setF((v) => ({ ...v, foto_url: supabase.storage.from("fotos-produtos").getPublicUrl(caminho).data.publicUrl }));
    } catch (err) {
      setMsg({ erro: true, t: "Não consegui enviar a foto: " + err.message });
    } finally {
      setEnviandoFoto(false);
    }
  };

  const publicar = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (f.titulo.trim().length < 2) { setMsg({ erro: true, t: "Escreva o que está em oferta." }); return; }
    const de = f.preco_de === "" ? null : Number(String(f.preco_de).replace(",", "."));
    const por = f.preco_por === "" ? null : Number(String(f.preco_por).replace(",", "."));
    if (de != null && por != null && por >= de) { setMsg({ erro: true, t: "O preço da oferta precisa ser menor que o preço normal." }); return; }
    const fim = DURACOES.find((d) => d.id === f.duracao).calc();
    setSalvando(true);
    const { data, error } = await supabase.from("ofertas_relampago").insert({
      empresa_id: empresaId, titulo: f.titulo.trim(), descricao: f.descricao.trim() || null,
      preco_de: de, preco_por: por, foto_url: f.foto_url || null, inicio: new Date().toISOString(), fim: fim.toISOString(),
    }).select().single();
    setSalvando(false);
    if (error) { setMsg({ erro: true, t: error.message }); return; }
    setLista((l) => [data, ...(l || [])]);
    aoPublicar?.(data);
    setF(vazio);
    setMsg({ t: "⚡ Oferta no ar! Já aparece na página inicial do Conecta com a contagem regressiva." });
  };

  const encerrar = async (o) => {
    const { error } = await supabase.from("ofertas_relampago").update({ ativa: false }).eq("id", o.id);
    if (error) { setMsg({ erro: true, t: error.message }); return; }
    setLista((l) => l.map((x) => (x.id === o.id ? { ...x, ativa: false } : x)));
  };

  const compartilhar = (o) => {
    const texto = `⚡ *OFERTA RELÂMPAGO* no ${nomeEmpresa}!\n*${o.titulo}*${o.preco_por ? `\n${o.preco_de ? `De ${reais(o.preco_de)} por ` : ""}*${reais(o.preco_por)}*` : ""}\n⏱ Só até ${new Date(o.fim).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}${new Date(o.fim).toDateString() !== new Date().toDateString() ? ` de ${new Date(o.fim).toLocaleDateString("pt-BR")}` : ""}!\n\nVeja no Conecta Comércio: ${window.location.origin}/#/`;
    if (navigator.share) navigator.share({ text: texto }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank");
  };

  const campo = "font-body text-sm border rounded-lg px-3 py-2.5 outline-none bg-white";
  const noAr = (lista || []).filter((o) => o.ativa && new Date(o.fim).getTime() > agora);

  return (
    <div className="max-w-2xl">
      <form onSubmit={publicar} className="rounded-2xl border p-5 flex flex-col gap-3" style={{ borderColor: RAIO, background: "#FFFBF2" }}>
        <p className="font-display font-bold text-sm" style={{ color: TINTA }}>⚡ Nova oferta relâmpago</p>
        <p className="font-body text-xs -mt-2" style={{ color: CINZA }}>Uma oferta que vale só por poucas horas aparece em destaque na página inicial, com contagem regressiva. Até 2 no ar ao mesmo tempo.</p>
        <input value={f.titulo} onChange={(e) => setF((v) => ({ ...v, titulo: e.target.value }))} maxLength={80} placeholder='O que está em oferta? (ex.: "Pizza grande + refri 2L")' className={campo} style={{ borderColor: LINHA }} />
        <textarea value={f.descricao} onChange={(e) => setF((v) => ({ ...v, descricao: e.target.value }))} maxLength={300} rows={2} placeholder="Detalhes (opcional): retirada, entrega, quantidade limitada..." className={campo} style={{ borderColor: LINHA }} />
        <div className="grid grid-cols-2 gap-2">
          <label className="font-body text-xs" style={{ color: "#425A70" }}>Preço normal (opcional)
            <input value={f.preco_de} onChange={(e) => setF((v) => ({ ...v, preco_de: e.target.value }))} inputMode="decimal" placeholder="59,90" className={`${campo} w-full mt-1`} style={{ borderColor: LINHA }} />
          </label>
          <label className="font-body text-xs" style={{ color: "#425A70" }}>Preço da oferta
            <input value={f.preco_por} onChange={(e) => setF((v) => ({ ...v, preco_por: e.target.value }))} inputMode="decimal" placeholder="44,90" className={`${campo} w-full mt-1`} style={{ borderColor: LINHA }} />
          </label>
        </div>
        <div>
          <p className="font-body text-xs mb-1" style={{ color: "#425A70" }}>Quanto tempo vale</p>
          <div className="flex flex-wrap gap-2">
            {DURACOES.map((d) => (
              <button key={d.id} type="button" onClick={() => setF((v) => ({ ...v, duracao: d.id }))} className="font-body text-xs font-bold px-3 py-1.5 rounded-full border"
                style={{ borderColor: f.duracao === d.id ? RAIO_ESCURO : LINHA, background: f.duracao === d.id ? RAIO : "#fff", color: f.duracao === d.id ? "#fff" : TINTA }}>{d.rotulo}</button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-16 h-16 rounded-xl overflow-hidden flex items-center justify-center" style={{ background: "#FDF3E1" }}>
            {f.foto_url ? <img src={f.foto_url} alt="" className="w-full h-full object-cover" /> : <span className="text-2xl">⚡</span>}
          </div>
          <label className="font-body text-xs font-bold px-3 py-2 rounded-lg border cursor-pointer bg-white" style={{ borderColor: LINHA, color: RAIO_ESCURO }}>
            {enviandoFoto ? "Enviando..." : f.foto_url ? "📷 Trocar foto" : "📷 Colocar foto"}
            <input type="file" accept="image/*" className="hidden" onChange={enviarFoto} />
          </label>
        </div>
        {msg && <p className="font-body text-xs font-semibold" style={{ color: msg.erro ? "#B4462F" : "#1E8E5A" }}>{msg.t}</p>}
        <button type="submit" disabled={salvando || enviandoFoto || noAr.length >= 2} className="font-body text-sm font-extrabold rounded-xl py-3 text-white disabled:opacity-60" style={{ background: `linear-gradient(135deg, ${RAIO}, ${RAIO_ESCURO})` }}>
          {noAr.length >= 2 ? "Você já tem 2 ofertas no ar" : salvando ? "Publicando..." : "⚡ Publicar oferta agora"}
        </button>
      </form>

      <p className="font-display font-bold text-sm mt-6 mb-2" style={{ color: TINTA }}>Suas ofertas</p>
      {lista === null && <p className="font-body text-xs" style={{ color: CINZA }}>Carregando...</p>}
      {lista && lista.length === 0 && <p className="font-body text-xs" style={{ color: CINZA }}>Nenhuma oferta ainda.</p>}
      <div className="flex flex-col gap-2">
        {(lista || []).map((o) => {
          const ativaAgora = o.ativa && new Date(o.fim).getTime() > agora;
          return (
            <div key={o.id} className="rounded-xl border p-3 flex items-center justify-between gap-3 bg-white" style={{ borderColor: ativaAgora ? RAIO : LINHA }}>
              <div className="min-w-0">
                <p className="font-body text-sm font-bold truncate" style={{ color: TINTA }}>{o.titulo}</p>
                <p className="font-body text-[11px]" style={{ color: ativaAgora ? RAIO_ESCURO : CINZA }}>
                  {ativaAgora ? `⏱ no ar · acaba em ${faltam(o.fim, agora).texto}` : `Encerrada · ${new Date(o.fim).toLocaleDateString("pt-BR")}`}
                  {o.preco_por ? ` · ${reais(o.preco_por)}` : ""}
                </p>
              </div>
              {ativaAgora && (
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => compartilhar(o)} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg text-white" style={{ background: "#25D366" }}>Divulgar</button>
                  <button type="button" onClick={() => encerrar(o)} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border" style={{ borderColor: LINHA, color: "#B4462F" }}>Encerrar</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Painel Admin: moderação
// -----------------------------------------------------------------------------
export function AdminOfertasRelampago({ notificar = () => {}, empresas = [] }) {
  const [lista, setLista] = useState(null);
  const [empresaSel, setEmpresaSel] = useState("");
  const [criando, setCriando] = useState(false);
  const agora = useRelogio(30000);
  useEffect(() => {
    if (!supabaseConfigurado) { setLista([]); return; }
    supabase.from("ofertas_relampago").select("*, empresas(nome)").order("criado_em", { ascending: false }).limit(30).then(({ data, error }) => setLista(error ? [] : data || []));
  }, []);
  const encerrar = async (o) => {
    const { error } = await supabase.from("ofertas_relampago").update({ ativa: false }).eq("id", o.id);
    if (error) { notificar(error.message, "erro"); return; }
    setLista((l) => l.map((x) => (x.id === o.id ? { ...x, ativa: false } : x)));
    notificar("Oferta encerrada.");
  };
  const empresaEscolhida = empresas.find((e) => String(e.id) === String(empresaSel));
  return (
    <div className="rounded-2xl border p-4 mb-6 max-w-2xl" style={{ borderColor: RAIO, background: "#FFFBF2" }}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="font-display font-bold text-sm" style={{ color: TINTA }}>⚡ Ofertas relâmpago</p>
        {!criando && <button type="button" onClick={() => setCriando(true)} className="font-body text-xs font-bold px-3 py-2 rounded-lg text-white" style={{ background: `linear-gradient(135deg, ${RAIO}, ${RAIO_ESCURO})` }}>+ Criar oferta para um comerciante</button>}
      </div>
      <p className="font-body text-[11px] mb-3" style={{ color: CINZA }}>Os comerciantes publicam pelo painel deles (Vendas → Oferta relâmpago). Aqui você também pode publicar no lugar de um comerciante e encerrar qualquer oferta.</p>
      {criando && (
        <div className="rounded-xl border p-3 mb-4 bg-white" style={{ borderColor: LINHA }}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="font-body text-xs font-bold" style={{ color: TINTA }}>Publicar oferta no lugar do comerciante</p>
            <button type="button" onClick={() => { setCriando(false); setEmpresaSel(""); }} className="font-body text-[11px] font-bold" style={{ color: CINZA }}>✕ fechar</button>
          </div>
          <select value={empresaSel} onChange={(e) => setEmpresaSel(e.target.value)} className="w-full font-body text-sm border rounded-lg px-3 py-2.5 outline-none bg-white mb-3" style={{ borderColor: LINHA }}>
            <option value="">Escolha o comerciante...</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
          {empresaEscolhida && (
            <PainelOfertasRelampago key={empresaEscolhida.id} empresaId={empresaEscolhida.id} nomeEmpresa={empresaEscolhida.nome}
              aoPublicar={(o) => setLista((l) => [{ ...o, empresas: { nome: empresaEscolhida.nome } }, ...(l || [])])} />
          )}
        </div>
      )}
      {lista && lista.length === 0 && <p className="font-body text-xs" style={{ color: CINZA }}>Nenhuma oferta publicada ainda.</p>}
      <div className="flex flex-col gap-1.5">
        {(lista || []).map((o) => {
          const noAr = o.ativa && new Date(o.fim).getTime() > agora;
          return (
            <div key={o.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 bg-white" style={{ borderColor: LINHA }}>
              <span className="font-body text-xs min-w-0" style={{ color: TINTA }}><strong>{o.empresas?.nome}</strong> · {o.titulo} <span style={{ color: noAr ? RAIO_ESCURO : CINZA }}>· {noAr ? `no ar até ${new Date(o.fim).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "encerrada"}</span></span>
              {noAr && <button type="button" onClick={() => encerrar(o)} className="font-body text-[11px] font-bold shrink-0" style={{ color: "#B4462F" }}>encerrar</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
