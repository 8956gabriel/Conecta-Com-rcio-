// =============================================================================
// CUPOM COM QR CODE NO CAIXA
// - PegarCupom: no perfil da empresa, a pessoa toca em "Pegar cupom" e ganha um
//   código só dela + QR Code (abre #/cupom-<código>).
// - PaginaCupom (#/cupom-<código>): o cliente mostra no caixa; se quem abriu é o
//   dono da empresa (leu o QR com a câmera do celular), aparece "Confirmar uso".
// - ValidarCupomCaixa: no painel do comerciante, digita o código, confirma e vê
//   quantas vendas os cupons trouxeram.
// Banco: supabase-cupom-qr.sql
// =============================================================================
import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { supabase, supabaseConfigurado } from "./supabaseClient";

const TINTA = "#243447";
const LINHA = "#E1E8EF";
const CINZA = "#66768A";
const AMBAR = "#E8A23D";
const VERDE = "#1E8E5A";

const reais = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const linkCupom = (codigo) => `${window.location.origin}/#/cupom-${codigo}`;

function QrImagem({ texto, tamanho = 200 }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(texto, { width: tamanho * 2, margin: 1, color: { dark: "#0E2233", light: "#FFFFFF" } }).then(setSrc).catch(() => setSrc(""));
  }, [texto]);
  return src ? <img src={src} alt="QR Code do cupom" style={{ width: tamanho, height: tamanho }} className="mx-auto" /> : <div style={{ width: tamanho, height: tamanho }} className="mx-auto rounded-lg animate-pulse bg-gray-100" />;
}

// Bilhete do cupom (código + QR)
function Bilhete({ codigo, titulo, empresa, validade, desconto }) {
  return (
    <div className="rounded-2xl p-4 text-center bg-white" style={{ border: `2px dashed ${AMBAR}` }}>
      <p className="font-body text-[10px] font-extrabold uppercase tracking-wider" style={{ color: "#8A5A12" }}>Cupom Conecta Comércio</p>
      {empresa && <p className="font-display font-bold text-sm mt-0.5" style={{ color: TINTA }}>{empresa}</p>}
      <p className="font-body text-xs mt-0.5" style={{ color: "#8A5A12" }}>{titulo}{desconto ? ` · ${Number(desconto)}% de desconto` : ""}</p>
      <div className="my-3"><QrImagem texto={linkCupom(codigo)} tamanho={170} /></div>
      <p className="font-display font-extrabold text-2xl tracking-[.3em]" style={{ color: TINTA }}>{codigo}</p>
      <p className="font-body text-[11px] mt-2" style={{ color: CINZA }}>Mostre este QR Code (ou o código) no caixa.{validade ? ` Válido até ${dataBR(validade)}.` : ""} Vale uma vez.</p>
    </div>
  );
}

// -----------------------------------------------------------------------------
// No perfil da empresa
// -----------------------------------------------------------------------------
export function PegarCupom({ cupom, empresaNome, idAparelho }) {
  const [estado, setEstado] = useState(null); // null | "carregando" | {codigo} | {erro}
  const pegar = async () => {
    setEstado("carregando");
    if (!supabaseConfigurado) { setEstado({ codigo: cupom.codigo || "DEMO12" }); return; }
    const { data, error } = await supabase.rpc("pegar_cupom", { p_cupom: cupom.id, p_aparelho: idAparelho() });
    if (error) {
      // Banco ainda sem o cupom com QR: mostra o código fixo, como antes
      if (/function|schema cache/i.test(error.message)) { setEstado({ codigo: cupom.codigo, antigo: true }); return; }
      setEstado({ erro: error.message }); return;
    }
    setEstado(data?.ok ? { codigo: data.codigo } : { erro: data?.erro || "Não foi possível pegar o cupom." });
  };

  return (
    <div className="rounded-xl border p-3" style={{ borderColor: AMBAR, background: "#FFF9EE" }}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-body text-xs font-bold" style={{ color: "#8A5A12" }}>{cupom.titulo}{cupom.desconto_percentual ? ` · ${Number(cupom.desconto_percentual)}% off` : ""}</p>
          {cupom.descricao && <p className="font-body text-[11px] mt-0.5" style={{ color: "#8A5A12" }}>{cupom.descricao}</p>}
        </div>
        {!estado && (
          <button type="button" onClick={pegar} className="font-body text-[11px] font-bold rounded-lg px-3 py-1.5 shrink-0" style={{ background: AMBAR, color: "#0E2233" }}>🎟️ Pegar cupom</button>
        )}
        {estado === "carregando" && <span className="font-body text-[11px]" style={{ color: "#8A5A12" }}>Gerando...</span>}
      </div>
      {estado?.erro && <p className="font-body text-[11px] mt-2 font-semibold" style={{ color: "#B4462F" }}>{estado.erro}</p>}
      {estado?.codigo && (
        <div className="mt-3">
          {estado.antigo ? (
            <p className="font-body text-xs" style={{ color: "#8A5A12" }}>Mostre o código <strong>{estado.codigo}</strong> na loja.{cupom.validade ? ` Válido até ${dataBR(cupom.validade)}.` : ""}</p>
          ) : (
            <>
              <Bilhete codigo={estado.codigo} titulo={cupom.titulo} empresa={empresaNome} validade={cupom.validade} desconto={cupom.desconto_percentual} />
              <a href={`#/cupom-${estado.codigo}`} className="block text-center font-body text-[11px] font-bold mt-2 underline" style={{ color: "#8A5A12" }}>Abrir o cupom em tela cheia (guarde o link)</a>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Página #/cupom-<código>
// -----------------------------------------------------------------------------
export function PaginaCupom() {
  const codigo = (window.location.hash.replace("#/cupom-", "").split(/[/?]/)[0] || "").toUpperCase();
  const [info, setInfo] = useState(null);
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = () => {
    if (!supabaseConfigurado) { setInfo({ ok: false, erro: "Cupons disponíveis com o banco conectado." }); return; }
    supabase.rpc("ver_cupom", { p_codigo: codigo }).then(({ data, error }) => setInfo(error ? { ok: false, erro: error.message } : data));
  };
  useEffect(() => { document.title = `Cupom ${codigo} — Conecta Comércio`; carregar(); }, []);

  const confirmar = async () => {
    setSalvando(true);
    setMsg(null);
    const v = valor ? Number(String(valor).replace(",", ".")) : null;
    const { data, error } = await supabase.rpc("usar_cupom", { p_codigo: codigo, p_valor: v });
    setSalvando(false);
    if (error || !data?.ok) { setMsg({ erro: true, t: error?.message || data?.erro }); return; }
    setMsg({ t: "✅ Cupom confirmado! Desconto liberado." });
    carregar();
  };

  const status = info?.status;
  const corStatus = { valido: VERDE, usado: "#8896A6", vencido: "#B4462F", inativo: "#B4462F" }[status] || CINZA;
  const textoStatus = { valido: "✅ Válido", usado: `Já usado${info?.usado_em ? ` em ${new Date(info.usado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}`, vencido: "Vencido", inativo: "Cupom desativado pela loja" }[status];

  return (
    <div className="max-w-sm mx-auto px-4 pt-8 pb-16">
      {!info && <div className="h-80 rounded-3xl animate-pulse" style={{ background: "#EEF3F8" }} />}
      {info && !info.ok && (
        <div className="rounded-2xl border p-5 text-center bg-white" style={{ borderColor: LINHA }}>
          <p className="text-3xl">🎟️</p>
          <p className="font-display font-bold mt-2" style={{ color: TINTA }}>Cupom {codigo}</p>
          <p className="font-body text-sm mt-1" style={{ color: CINZA }}>{info.erro}</p>
        </div>
      )}
      {info?.ok && (
        <>
          <Bilhete codigo={info.codigo} titulo={info.titulo} empresa={info.empresa} validade={info.validade} desconto={info.desconto_percentual} />
          <p className="text-center font-body text-sm font-extrabold mt-3" style={{ color: corStatus }}>{textoStatus}</p>

          {info.pode_confirmar && status === "valido" && (
            <div className="rounded-2xl border p-4 mt-4 bg-white" style={{ borderColor: VERDE }}>
              <p className="font-display font-bold text-sm" style={{ color: TINTA }}>Caixa · confirmar uso</p>
              <p className="font-body text-xs mt-0.5" style={{ color: CINZA }}>Você está logado como {info.empresa}. Confirme para dar o desconto — o código não poderá ser usado de novo.</p>
              <label className="block font-body text-xs mt-3" style={{ color: "#425A70" }}>Valor da venda (opcional, para o seu relatório)
                <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 85,00" className="w-full mt-1 font-body text-sm border rounded-lg px-3 py-2.5 outline-none" style={{ borderColor: LINHA }} />
              </label>
              <button type="button" onClick={confirmar} disabled={salvando} className="w-full mt-3 font-body text-sm font-extrabold rounded-xl py-3 text-white disabled:opacity-60" style={{ background: VERDE }}>{salvando ? "Confirmando..." : "Confirmar uso do cupom"}</button>
            </div>
          )}
          {msg && <p className="text-center font-body text-sm font-bold mt-3" style={{ color: msg.erro ? "#B4462F" : VERDE }}>{msg.t}</p>}
          {!info.pode_confirmar && status === "valido" && (
            <p className="text-center font-body text-[11px] mt-3" style={{ color: CINZA }}>Lojista: entre no Conecta com a sua conta e leia este QR Code com a câmera do celular para confirmar o uso.</p>
          )}
        </>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Painel do comerciante: validar no caixa + números
// -----------------------------------------------------------------------------
export function ValidarCupomCaixa({ empresaId }) {
  const [codigo, setCodigo] = useState("");
  const [info, setInfo] = useState(null);
  const [valor, setValor] = useState("");
  const [msg, setMsg] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [resgates, setResgates] = useState(null);

  const carregarResgates = () => {
    if (!empresaId || !supabaseConfigurado) { setResgates([]); return; }
    supabase.from("cupom_resgates").select("id, codigo, criado_em, usado_em, valor_venda, cupons(titulo)").eq("empresa_id", empresaId)
      .order("criado_em", { ascending: false }).limit(300).then(({ data, error }) => setResgates(error ? null : data || []));
  };
  useEffect(carregarResgates, [empresaId]);

  const conferir = async (e) => {
    e?.preventDefault();
    setMsg(null); setInfo(null);
    const c = codigo.trim().toUpperCase();
    if (c.length < 4) { setMsg({ erro: true, t: "Digite o código do cupom." }); return; }
    setOcupado(true);
    const { data, error } = await supabase.rpc("ver_cupom", { p_codigo: c });
    setOcupado(false);
    if (error) { setMsg({ erro: true, t: /function|schema cache/i.test(error.message) ? "O cupom com QR Code ainda não foi ativado (falta rodar supabase-cupom-qr.sql)." : error.message }); return; }
    if (!data?.ok) { setMsg({ erro: true, t: data?.erro }); return; }
    if (String(data.empresa_id) !== String(empresaId)) { setMsg({ erro: true, t: `Este cupom é de outra empresa (${data.empresa}).` }); return; }
    setInfo(data);
  };

  const confirmar = async () => {
    setOcupado(true);
    const v = valor ? Number(String(valor).replace(",", ".")) : null;
    const { data, error } = await supabase.rpc("usar_cupom", { p_codigo: info.codigo, p_valor: v });
    setOcupado(false);
    if (error || !data?.ok) { setMsg({ erro: true, t: error?.message || data?.erro }); return; }
    setMsg({ t: `✅ Cupom ${info.codigo} confirmado: ${data.titulo}${data.desconto_percentual ? ` (${Number(data.desconto_percentual)}% de desconto)` : ""}.` });
    setInfo(null); setCodigo(""); setValor("");
    carregarResgates();
  };

  const mesAtual = new Date().toISOString().slice(0, 7);
  const doMes = (resgates || []).filter((r) => r.criado_em.slice(0, 7) === mesAtual);
  const usadosMes = doMes.filter((r) => r.usado_em);
  const vendasMes = usadosMes.reduce((s, r) => s + Number(r.valor_venda || 0), 0);
  const usadosTotal = (resgates || []).filter((r) => r.usado_em);

  return (
    <div className="rounded-2xl border p-5 mb-6 max-w-md" style={{ borderColor: VERDE, background: "#F4FBF7" }}>
      <p className="font-display font-bold text-sm" style={{ color: TINTA }}>🎟️ Validar cupom no caixa</p>
      <p className="font-body text-xs mt-0.5" style={{ color: CINZA }}>O cliente pega o cupom no seu perfil do Conecta e ganha um código só dele. Leia o QR Code com a câmera do celular (já logado aqui) ou digite o código abaixo.</p>
      <form onSubmit={conferir} className="flex gap-2 mt-3">
        <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} maxLength={8} placeholder="Código (ex.: K7Q2PM)" className="flex-1 font-display font-bold tracking-[.2em] text-sm border rounded-lg px-3 py-2.5 outline-none uppercase bg-white" style={{ borderColor: LINHA }} />
        <button type="submit" disabled={ocupado} className="font-body text-sm font-bold rounded-lg px-4 text-white disabled:opacity-60" style={{ background: VERDE }}>Conferir</button>
      </form>
      {info && (
        <div className="rounded-xl border p-3 mt-3 bg-white" style={{ borderColor: LINHA }}>
          <p className="font-body text-sm font-bold" style={{ color: TINTA }}>{info.titulo}{info.desconto_percentual ? ` · ${Number(info.desconto_percentual)}%` : ""}</p>
          <p className="font-body text-xs font-bold mt-0.5" style={{ color: info.status === "valido" ? VERDE : "#B4462F" }}>
            {info.status === "valido" ? "✅ Válido — pode dar o desconto" : info.status === "usado" ? "Já foi usado" : info.status === "vencido" ? "Vencido" : "Cupom desativado"}
          </p>
          {info.status === "valido" && (
            <>
              <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Valor da venda (opcional)" className="w-full mt-2 font-body text-sm border rounded-lg px-3 py-2 outline-none" style={{ borderColor: LINHA }} />
              <button type="button" onClick={confirmar} disabled={ocupado} className="w-full mt-2 font-body text-sm font-extrabold rounded-lg py-2.5 text-white disabled:opacity-60" style={{ background: VERDE }}>Confirmar uso</button>
            </>
          )}
        </div>
      )}
      {msg && <p className="font-body text-xs font-semibold mt-3" style={{ color: msg.erro ? "#B4462F" : VERDE }}>{msg.t}</p>}

      {resgates && (
        <div className="grid grid-cols-3 gap-2 mt-4">
          {[["pegaram no mês", doMes.length], ["usaram no mês", usadosMes.length], ["vendas no mês", reais(vendasMes)]].map(([l, n]) => (
            <div key={l} className="rounded-xl bg-white border p-2.5 text-center" style={{ borderColor: LINHA }}>
              <p className="font-display font-extrabold text-base" style={{ color: VERDE }}>{n}</p>
              <p className="font-body text-[10px]" style={{ color: CINZA }}>{l}</p>
            </div>
          ))}
        </div>
      )}
      {usadosTotal.length > 0 && (
        <div className="mt-3">
          <p className="font-body text-[11px] font-bold mb-1" style={{ color: CINZA }}>Últimos usados</p>
          {usadosTotal.slice(0, 6).map((r) => (
            <div key={r.id} className="flex justify-between font-body text-[11px] py-1 border-b last:border-0" style={{ borderColor: LINHA, color: TINTA }}>
              <span>{r.codigo} · {r.cupons?.titulo}</span>
              <span>{new Date(r.usado_em).toLocaleDateString("pt-BR")}{r.valor_venda ? ` · ${reais(r.valor_venda)}` : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
