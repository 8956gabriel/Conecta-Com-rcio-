// =============================================================================
// RELATÓRIO DO COMERCIANTE — mês a mês
// Mostra para o dono da empresa (Painel do Empresário) e para a equipe (Painel
// Admin → Empresas → Relatório) quantas pessoas viram o perfil, clicaram no
// WhatsApp, Instagram, mapa..., a posição na categoria, favoritos e avaliações.
// Dá para baixar em PDF e mandar o resumo pelo WhatsApp.
// Banco: supabase-relatorio-comerciante.sql (função relatorio_empresa).
// =============================================================================
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabase, supabaseConfigurado } from "./supabaseClient";

const AZUL = "#165D99";
const TINTA = "#243447";
const LINHA = "#E1E8EF";
const CINZA = "#66768A";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ROTULO_CLIQUE = { whatsapp: "WhatsApp", instagram: "Instagram", mapa: "Mapa / rota", telefone: "Telefone", site: "Site", facebook: "Facebook", outro: "Outros" };
const ICONE_CLIQUE = { whatsapp: "💬", instagram: "📸", mapa: "📍", telefone: "📞", site: "🌐", facebook: "👍", outro: "🔗" };

const pad = (n) => String(n).padStart(2, "0");
const isoDia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Últimos 6 meses (o mês atual vai até hoje)
function opcoesDeMes() {
  const hoje = new Date();
  return Array.from({ length: 6 }, (_, i) => {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const fimMes = new Date(ini.getFullYear(), ini.getMonth() + 1, 0);
    const fim = i === 0 ? hoje : fimMes;
    return { chave: `${ini.getFullYear()}-${ini.getMonth()}`, rotulo: `${MESES[ini.getMonth()]} de ${ini.getFullYear()}${i === 0 ? " (até hoje)" : ""}`, nomeMes: `${MESES[ini.getMonth()]}/${ini.getFullYear()}`, inicio: isoDia(ini), fim: isoDia(fim) };
  });
}

function variacao(agora, antes) {
  if (!antes) return agora ? { texto: "novo", cor: "#1E8E5A" } : null;
  const p = Math.round(((agora - antes) / antes) * 100);
  if (p === 0) return { texto: "igual ao mês anterior", cor: CINZA };
  return p > 0 ? { texto: `▲ ${p}% vs. mês anterior`, cor: "#1E8E5A" } : { texto: `▼ ${Math.abs(p)}% vs. mês anterior`, cor: "#B4462F" };
}

// Dicas automáticas a partir dos números
function dicas(r) {
  const lista = [];
  const zap = r.cliques_por_tipo?.whatsapp || 0;
  if (r.fotos < 3) lista.push("Coloque pelo menos 3 fotos boas da loja e dos produtos — perfis com mais fotos recebem mais cliques.");
  if (r.produtos === 0) lista.push("Cadastre seus produtos com foto e preço: aparecem na busca e na vitrine da home.");
  if (r.visitas > 0 && zap === 0) lista.push("Ninguém chamou no WhatsApp ainda: confira se o número está certo e crie uma promoção para chamar atenção.");
  if (!r.avaliacoes) lista.push("Peça para seus clientes avaliarem sua empresa no Conecta — avaliações aumentam a confiança.");
  if (r.visitas < 10) lista.push("Divulgue o link da sua página no status do WhatsApp e no Instagram para trazer mais visitas.");
  if (!lista.length) lista.push("Ótimo mês! Continue postando promoções e novidades para manter o movimento.");
  return lista.slice(0, 3);
}

export function textoResumoRelatorio(r, nomeMes) {
  const cl = r.cliques_por_tipo || {};
  const linhasCliques = Object.entries(cl).sort((a, b) => b[1] - a[1]).map(([k, n]) => `   ${ICONE_CLIQUE[k] || "🔗"} ${ROTULO_CLIQUE[k] || k}: ${n}`).join("\n");
  const pos = r.posicao_categoria ? `\n🏅 ${r.posicao_categoria}º lugar em visitas na categoria ${r.empresa.categoria}` : "";
  return `📊 *Relatório Conecta Comércio — ${nomeMes}*
*${r.empresa.nome}*

👀 ${r.visitas} ${r.visitas === 1 ? "visita" : "visitas"} ao seu perfil (${r.visitantes} ${r.visitantes === 1 ? "pessoa" : "pessoas"})
👆 ${r.cliques} ${r.cliques === 1 ? "clique" : "cliques"} para falar com você${linhasCliques ? "\n" + linhasCliques : ""}${pos}
❤️ ${r.favoritos} ${r.favoritos === 1 ? "pessoa salvou" : "pessoas salvaram"} sua empresa nos favoritos
⭐ ${r.avaliacoes} ${r.avaliacoes === 1 ? "avaliação nova" : "avaliações novas"}${r.nota_media ? ` · nota média ${String(r.nota_media).replace(".", ",")}` : ""}

💡 Dica: ${dicas(r)[0]}

Veja o relatório completo no seu painel: ${window.location.origin}/#/empresa
Conecta Comércio — o comércio de Ivatuba em movimento 💙`;
}

const linkWhats = (texto, numero = "") => {
  const n = String(numero || "").replace(/\D/g, "");
  return `https://wa.me/${n ? (n.length <= 11 ? "55" + n : n) : ""}?text=${encodeURIComponent(texto)}`;
};

// Versão para imprimir / salvar em PDF
function imprimir(r, nomeMes) {
  const j = window.open("", "_blank");
  if (!j) return;
  const cl = Object.entries(r.cliques_por_tipo || {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...(r.por_dia || []).map((d) => d.visitas));
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  j.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório ${esc(r.empresa.nome)} — ${esc(nomeMes)}</title>
<style>
 @page{size:A4;margin:14mm} body{font-family:Inter,Arial,sans-serif;color:${TINTA};margin:0}
 .topo{display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid ${AZUL};padding-bottom:8px}
 .topo img{height:46px} h1{font-size:20px;margin:14px 0 2px} .sub{color:${CINZA};font-size:12px;margin:0 0 14px}
 .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px} .card{border:1px solid ${LINHA};border-radius:10px;padding:10px}
 .n{font-size:24px;font-weight:800;color:${AZUL}} .l{font-size:11px;color:${CINZA}}
 h2{font-size:14px;margin:18px 0 8px} table{width:100%;border-collapse:collapse;font-size:12px} td{padding:5px 0;border-bottom:1px solid ${LINHA}}
 .barras{display:flex;align-items:flex-end;gap:2px;height:90px;border-bottom:1px solid ${LINHA}} .barras div{flex:1;background:${AZUL};border-radius:2px 2px 0 0;min-height:1px}
 ul{font-size:12px;padding-left:18px} .rod{margin-top:24px;font-size:10px;color:${CINZA};text-align:center}
 @media print{.np{display:none}}
</style></head><body>
<p class="np" style="text-align:right"><button onclick="print()" style="padding:8px 14px;font-weight:700">🖨 Imprimir / salvar PDF</button></p>
<div class="topo"><img src="${window.location.origin}/iluminado-logo-conecta.png" alt="Conecta Comércio"><div style="text-align:right;font-size:11px;color:${CINZA}">Relatório do comerciante<br>${esc(nomeMes)}</div></div>
<h1>${esc(r.empresa.nome)}</h1><p class="sub">${esc(r.empresa.categoria || "")} · período ${r.periodo.inicio.split("-").reverse().join("/")} a ${r.periodo.fim.split("-").reverse().join("/")}</p>
<div class="grid">
 <div class="card"><div class="n">${r.visitas}</div><div class="l">visitas ao perfil</div></div>
 <div class="card"><div class="n">${r.visitantes}</div><div class="l">pessoas diferentes</div></div>
 <div class="card"><div class="n">${r.cliques}</div><div class="l">cliques para contato</div></div>
 <div class="card"><div class="n">${r.posicao_categoria ? r.posicao_categoria + "º" : "—"}</div><div class="l">na categoria (de ${r.empresas_na_categoria})</div></div>
</div>
<h2>Visitas por dia</h2><div class="barras">${(r.por_dia || []).map((d) => `<div title="${d.dia}: ${d.visitas}" style="height:${Math.round((d.visitas / max) * 100)}%"></div>`).join("")}</div>
<h2>Onde clicaram</h2><table>${cl.length ? cl.map(([k, n]) => `<tr><td>${ICONE_CLIQUE[k] || "🔗"} ${ROTULO_CLIQUE[k] || esc(k)}</td><td style="text-align:right;font-weight:700">${n}</td></tr>`).join("") : `<tr><td>Nenhum clique no período</td></tr>`}</table>
<h2>Sua vitrine</h2><table>
 <tr><td>❤️ Favoritos (total)</td><td style="text-align:right;font-weight:700">${r.favoritos}${r.favoritos_novos ? ` (+${r.favoritos_novos} no mês)` : ""}</td></tr>
 <tr><td>⭐ Avaliações no mês</td><td style="text-align:right;font-weight:700">${r.avaliacoes}${r.nota_media ? ` · média ${String(r.nota_media).replace(".", ",")}` : ""}</td></tr>
 <tr><td>🛍️ Produtos ativos</td><td style="text-align:right;font-weight:700">${r.produtos}</td></tr>
 <tr><td>📷 Fotos no perfil</td><td style="text-align:right;font-weight:700">${r.fotos}</td></tr>
 <tr><td>👀 Visualizações desde o cadastro</td><td style="text-align:right;font-weight:700">${r.empresa.visualizacoes_total}</td></tr>
</table>
<h2>Dicas para o próximo mês</h2><ul>${dicas(r).map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
<p class="rod">Conecta Comércio · ${esc(window.location.host)} · Desenvolvedor: Gabriel Oliveira</p>
</body></html>`);
  j.document.close();
}

export default function RelatorioComerciante({ empresaId, whatsappComerciante = "", modoAdmin = false }) {
  const meses = useMemo(opcoesDeMes, []);
  const [mesSel, setMesSel] = useState(meses[0].chave);
  const mes = meses.find((m) => m.chave === mesSel) || meses[0];
  const [r, setR] = useState(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!empresaId) return;
    setR(null);
    setErro("");
    if (!supabaseConfigurado) { setErro("Relatório disponível com o banco conectado."); return; }
    supabase.rpc("relatorio_empresa", { p_empresa: empresaId, p_inicio: mes.inicio, p_fim: mes.fim }).then(({ data, error }) => {
      if (error) { setErro(/function|schema cache/i.test(error.message) ? "O relatório ainda não foi ativado. Falta rodar supabase-relatorio-comerciante.sql no Supabase." : error.message); return; }
      setR(data);
    });
  }, [empresaId, mesSel]);

  const cards = r ? [
    { n: r.visitas, l: "visitas ao perfil", v: variacao(r.visitas, r.visitas_antes) },
    { n: r.visitantes, l: "pessoas diferentes" },
    { n: r.cliques, l: "cliques para contato", v: variacao(r.cliques, r.cliques_antes) },
    { n: r.posicao_categoria ? `${r.posicao_categoria}º` : "—", l: `na categoria ${r.empresa.categoria || ""} (de ${r.empresas_na_categoria})` },
  ] : [];
  const maxDia = r ? Math.max(1, ...(r.por_dia || []).map((d) => d.visitas)) : 1;
  const cliques = r ? Object.entries(r.cliques_por_tipo || {}).sort((a, b) => b[1] - a[1]) : [];
  const maxClique = Math.max(1, ...cliques.map(([, n]) => n));

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={mesSel} onChange={(e) => setMesSel(e.target.value)} className="font-body text-sm border rounded-lg px-3 py-2 outline-none bg-white" style={{ borderColor: LINHA }}>
          {meses.map((m) => <option key={m.chave} value={m.chave}>{m.rotulo}</option>)}
        </select>
        {r && (
          <>
            <button type="button" onClick={() => imprimir(r, mes.nomeMes)} className="font-body text-xs font-bold px-3 py-2 rounded-lg border" style={{ borderColor: LINHA, color: TINTA }}>🖨 Baixar PDF</button>
            <a href={linkWhats(textoResumoRelatorio(r, mes.nomeMes), modoAdmin ? (whatsappComerciante || r.empresa.whatsapp) : "")} target="_blank" rel="noreferrer"
              className="font-body text-xs font-bold px-3 py-2 rounded-lg text-white" style={{ background: "#25D366" }}>
              💬 {modoAdmin ? "Mandar para o comerciante" : "Compartilhar no WhatsApp"}
            </a>
          </>
        )}
      </div>

      {erro && <p className="font-body text-sm rounded-xl px-3 py-2.5" style={{ background: "#FFF6E9", color: "#8A5A12" }}>{erro}</p>}
      {!r && !erro && <div className="h-40 rounded-2xl animate-pulse" style={{ background: "#EEF3F8" }} />}

      {r && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {cards.map((c) => (
              <div key={c.l} className="rounded-2xl border p-4 bg-white" style={{ borderColor: LINHA }}>
                <p className="font-display font-extrabold text-3xl" style={{ color: AZUL }}>{c.n}</p>
                <p className="font-body text-xs mt-0.5" style={{ color: CINZA }}>{c.l}</p>
                {c.v && <p className="font-body text-[11px] font-bold mt-1" style={{ color: c.v.cor }}>{c.v.texto}</p>}
              </div>
            ))}
          </div>

          <div className="rounded-2xl border p-4 mt-4 bg-white" style={{ borderColor: LINHA }}>
            <p className="font-display font-bold text-sm mb-3" style={{ color: TINTA }}>Visitas por dia</p>
            <div className="flex items-end gap-[3px] h-28 border-b" style={{ borderColor: LINHA }}>
              {(r.por_dia || []).map((d) => (
                <div key={d.dia} title={`${d.dia.split("-").reverse().join("/")}: ${d.visitas} ${d.visitas === 1 ? "visita" : "visitas"}`} className="flex-1 rounded-t"
                  style={{ height: `${Math.max(2, Math.round((d.visitas / maxDia) * 100))}%`, background: d.visitas ? AZUL : "#DCE6F0" }} />
              ))}
            </div>
            <div className="flex justify-between font-body text-[10px] mt-1" style={{ color: CINZA }}>
              <span>{r.periodo.inicio.split("-").reverse().slice(0, 2).join("/")}</span>
              <span>{r.periodo.fim.split("-").reverse().slice(0, 2).join("/")}</span>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 mt-4">
            <div className="rounded-2xl border p-4 bg-white" style={{ borderColor: LINHA }}>
              <p className="font-display font-bold text-sm mb-3" style={{ color: TINTA }}>Onde clicaram</p>
              {cliques.length === 0 && <p className="font-body text-xs" style={{ color: CINZA }}>Nenhum clique neste período.</p>}
              <div className="flex flex-col gap-2">
                {cliques.map(([k, n]) => (
                  <div key={k}>
                    <div className="flex justify-between font-body text-xs" style={{ color: TINTA }}>
                      <span>{ICONE_CLIQUE[k] || "🔗"} {ROTULO_CLIQUE[k] || k}</span><span className="font-bold">{n}</span>
                    </div>
                    <div className="h-1.5 rounded-full mt-1" style={{ background: "#EEF3F8" }}>
                      <div className="h-full rounded-full" style={{ width: `${(n / maxClique) * 100}%`, background: k === "whatsapp" ? "#25D366" : AZUL }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border p-4 bg-white" style={{ borderColor: LINHA }}>
              <p className="font-display font-bold text-sm mb-3" style={{ color: TINTA }}>Sua vitrine</p>
              {[
                ["❤️ Favoritos", `${r.favoritos}${r.favoritos_novos ? ` (+${r.favoritos_novos} no mês)` : ""}`],
                ["⭐ Avaliações no mês", `${r.avaliacoes}${r.nota_media ? ` · média ${String(r.nota_media).replace(".", ",")}` : ""}`],
                ["🛍️ Produtos ativos", r.produtos],
                ["📷 Fotos no perfil", r.fotos],
                ["👀 Visualizações desde o cadastro", r.empresa.visualizacoes_total],
              ].map(([l, v]) => (
                <div key={l} className="flex justify-between font-body text-xs py-1.5 border-b last:border-0" style={{ borderColor: LINHA, color: TINTA }}>
                  <span>{l}</span><span className="font-bold">{v}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl p-4 mt-4" style={{ background: "#EAF3FA" }}>
            <p className="font-display font-bold text-sm mb-2" style={{ color: TINTA }}>💡 Dicas para o próximo mês</p>
            <ul className="list-disc pl-5 font-body text-xs flex flex-col gap-1" style={{ color: "#425A70" }}>
              {dicas(r).map((d) => <li key={d}>{d}</li>)}
            </ul>
          </div>
          <p className="font-body text-[11px] mt-3" style={{ color: "#8896A6" }}>Contamos as visitas ao perfil e os cliques de contato feitos no site, sem identificar ninguém. Acessos da equipe da plataforma não entram na conta.</p>
        </>
      )}
    </div>
  );
}

// Janela (admin): relatório de uma empresa por cima do painel
export function JanelaRelatorioComerciante({ empresa, onFechar }) {
  useEffect(() => {
    const tecla = (e) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  if (!empresa) return null;
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(14,30,50,.55)" }} onClick={onFechar}>
      <div className="w-full max-w-3xl rounded-3xl p-5 my-6" style={{ background: "#F7FAFC" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <p className="font-body text-[11px] font-bold uppercase tracking-wider" style={{ color: AZUL }}>Relatório do comerciante</p>
            <p className="font-display font-extrabold text-lg" style={{ color: TINTA }}>{empresa.nome}</p>
          </div>
          <button type="button" onClick={onFechar} className="font-body text-sm font-bold px-3 py-1.5 rounded-full border bg-white" style={{ borderColor: LINHA, color: TINTA }}>✕ Fechar</button>
        </div>
        <RelatorioComerciante empresaId={empresa.id} whatsappComerciante={empresa.whatsapp} modoAdmin />
      </div>
    </div>,
    document.body
  );
}
