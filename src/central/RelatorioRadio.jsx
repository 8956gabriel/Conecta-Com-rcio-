// =============================================================================
// RELATÓRIO DA RÁDIO — inserções de 30" da Rádio FM Ivatuba
// Substitui a planilha "RELATÓRIO RÁDIO JOTA" (uma aba por mês):
//  - lançar as inserções do mês (com "repetir até" para spots diários)
//  - nº de spots calculado pelos horários (ou digitado, ex.: entrevista)
//  - rodapé do mês: valor do spot e assinaturas
//  - importar a planilha antiga (todas as abas de uma vez)
//  - baixar o relatório do mês em PDF e Excel, no mesmo formato da planilha
// Tabelas: radio_insercoes e radio_meses (supabase-radio-relatorio.sql)
// =============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Radio, Plus, Pencil, Trash2, Copy, CopyPlus, Upload, FileText, FileSpreadsheet, Loader2, ChevronLeft, ChevronRight, Save, X, Search } from "lucide-react";
import { supabase, supabaseConfigurado } from "../supabaseClient";

const AZUL = "var(--cor-principal, #165D99)";
const INK = "#0E2233", MUTED = "#5C7186", LINHA = "#DCE7F2";
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const PRESTADOR_PADRAO = "Rádio FM Ivatuba - Jota Gonçalves";
const SOLICITANTES = ["Sec. De Saúde", "Sec. Amb.", "Sec. De Educação", "Sec. Indústria Com.", "Assist. Soc.", "Gab.", "Administração"];
const CONFIG_PADRAO = { valor_spot: 9.45, assinatura1_nome: "", assinatura1_cargo: "Chefe de Gabinete", assinatura2_nome: "Gonçalo Romão", assinatura2_cargo: "Proponente", observacao: "", titulo: "", texto_periodo: "", texto_valor: "" };
// Textos que dependem do mês: não são levados ao copiar o rodapé de outro mês
const TEXTOS_DO_MES = ["titulo", "texto_periodo", "texto_valor"];
const semTextosDoMes = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => !TEXTOS_DO_MES.includes(k)));
// Texto final: o digitado no rodapé ou, se vazio, o automático
const txtTitulo = (mes, c) => c.titulo?.trim() || tituloRelatorio(mes);
const txtPeriodo = (mes, c) => c.texto_periodo?.trim() || textoPeriodo(mes);
const txtValor = (spots, c) => c.texto_valor?.trim() || textoValor(spots, c.valor_spot);

// ---------- utilitários ------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
const mesAtual = () => { const h = new Date(); return `${h.getFullYear()}-${pad(h.getMonth() + 1)}`; };
const somaMes = (mes, n) => { const [a, m] = mes.split("-").map(Number); const x = new Date(a, m - 1 + n, 1); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`; };
const diasNoMes = (mes) => { const [a, m] = mes.split("-").map(Number); return new Date(a, m, 0).getDate(); };
const nomeMes = (mes) => { const [a, m] = mes.split("-").map(Number); return `${MESES[m - 1]} ${a}`; };
const dataBR = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const somaDia = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const limpaEspacos = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

// Cada horário (7:05, 18:10, 18;05, 9h30) = 1 spot
export const contarSpots = (horarios) => (String(horarios || "").match(/\b\d{1,2}\s?[:;.h]\s?\d{2}\b/g) || []).length;
// "entrevista de 30 minutos = 60 spots"
const spotsNoTexto = (t) => { const m = String(t || "").match(/=\s*(\d{1,4})\s*spots?/i); return m ? Number(m[1]) : null; };

const tituloRelatorio = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return `RELATÓRIO DE PRESTAÇÃO DE SERVIÇOS INSERÇÕES DE 30" DE TODAS AS SECRETARIAS NO MÊS ${MESES[m - 1].toUpperCase()}/${a} RÁDIO FM IVATUBA`;
};
const textoValor = (spots, valor) => `${moeda(valor)} x ${spots} spots de 30" = ${moeda(spots * Number(valor || 0))}`;
const textoPeriodo = (mes) => { const [a, m] = mes.split("-").map(Number); return `Relatório de 01 de ${MESES[m - 1]} a ${diasNoMes(mes)} de ${MESES[m - 1]} de ${a}.`; };
// A fonte padrão do PDF não desenha alguns símbolos
const pdfTxt = (t) => String(t ?? "").split("").filter((c) => c.charCodeAt(0) <= 0xff || "“”‘’–—…".includes(c)).join("");

async function buscarMes(mes) {
  const de = `${mes}-01`, ate = `${mes}-${pad(diasNoMes(mes))}`;
  const [{ data: l, error: e1 }, { data: c, error: e2 }] = await Promise.all([
    supabase.from("radio_insercoes").select("*").gte("data", de).lte("data", ate).order("data").order("id"),
    supabase.from("radio_meses").select("*").eq("mes", mes).maybeSingle(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return { linhas: l || [], config: { ...CONFIG_PADRAO, ...(c || {}) } };
}

// ---------- importação da planilha antiga -----------------------------------
// Aceita os dois modelos usados ao longo dos anos:
//  antigo: DATA | HORÁRIO | LOCAL | SERVIÇOS PRESTADOS | INSERÇÃO | NOME DE QUEM PRESTOU | RESPONSÁVEL
//  atual : DATA | HORÁRIO | PRESTADOR DE SERVIÇOS | CONTEÚDO | INSERÇÃO | SOLICITANTE
const norm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

async function lerPlanilha(arquivo) {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await arquivo.arrayBuffer(), { type: "array" });
  const vistos = new Set();
  const saida = [];
  const valores = {}; // mês -> valor do spot lido do rodapé ("210 spots de 30" = R$ 1.428,00")
  for (const nome of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    const iCab = rows.findIndex((r) => r && norm(r[0]) === "DATA");
    if (iCab < 0) continue;
    const cab = rows[iCab].map(norm);
    const col = (...chaves) => cab.findIndex((h) => chaves.some((k) => h.includes(k)));
    const c = {
      hora: col("HORARIO"),
      local: col("LOCAL DE PRESTACAO"),
      prest: col("PRESTADOR DE SERVICO", "NOME DE QUEM PRESTOU"),
      cont: col("CONTEUDO", "SERVICOS PRESTADOS"),
      ins: col("INSERCAO"),
      sol: col("SOLICITANTE", "RESPONSAVEL"),
    };
    const v = (r, i) => (i >= 0 ? r[i] : null);
    // O mês/ano vem do nome da aba ("Set 2025", "Cópia de setembro 2026"):
    // na planilha há datas com o ano digitado errado; da célula vale só o dia.
    const mNome = norm(nome).match(/(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)[A-Z]*\s*(?:DE\s*)?(\d{4})/);
    const mesAba = mNome ? `${mNome[2]}-${pad(["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"].indexOf(mNome[1]) + 1)}` : null;
    for (const r of rows.slice(iCab + 1)) {
      if (!r) continue;
      const rod = mesAba && typeof r[0] === "string" && r[0].match(/(\d+)\s*spots?[^=]*=\s*R\$\s*([\d.]+,\d{2})/i);
      if (rod && Number(rod[1]) > 0) { valores[mesAba] = Math.round((Number(rod[2].replace(/\./g, "").replace(",", ".")) / Number(rod[1])) * 100) / 100; continue; }
      let data = null;
      if (typeof r[0] === "number") {
        const p = XLSX.SSF.parse_date_code(r[0]);
        if (p && p.y > 2000) data = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
      } else if (typeof r[0] === "string") {
        const m = r[0].trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) data = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
      }
      if (!data) continue;
      if (mesAba) {
        let dia = Number(data.slice(8));
        const mesCel = Number(data.slice(5, 7)), mesNum = Number(mesAba.slice(5));
        // Dia e mês digitados trocados: "01/08" virou 8 de janeiro no Excel.
        // Se o "dia" da célula é o mês da aba, o dia de verdade é o "mês" da célula.
        if (mesCel !== mesNum && dia === mesNum) dia = mesCel;
        if (dia > diasNoMes(mesAba)) continue;
        data = `${mesAba}-${pad(dia)}`;
      }
      let hora = v(r, c.hora);
      if (typeof hora === "number") { const min = Math.round((hora % 1) * 1440); hora = `${pad(Math.floor(min / 60))}:${pad(min % 60)}`; }
      hora = limpaEspacos(hora);
      const prestador = limpaEspacos([v(r, c.local), v(r, c.prest)].filter(Boolean).map(limpaEspacos).join(" - ")).replace(/(Ivatuba)\s+(?=Jota)/i, "$1 - ") || PRESTADOR_PADRAO;
      const insercao = limpaEspacos(v(r, c.ins));
      const linha = {
        data, horarios: hora, prestador,
        conteudo: limpaEspacos(v(r, c.cont)), insercao,
        solicitante: limpaEspacos(v(r, c.sol)),
        spots: spotsNoTexto(insercao) ?? contarSpots(hora),
      };
      const chave = [linha.data, linha.horarios, linha.insercao, linha.solicitante].join("|");
      if (vistos.has(chave)) continue; // abas copiadas ("Cópia de ...") não duplicam
      vistos.add(chave);
      saida.push(linha);
    }
  }
  return { linhas: saida, valores };
}

// ---------- exportação --------------------------------------------------------
async function baixarExcel(mes, linhas, config) {
  const XLSX = await import("xlsx");
  const total = linhas.reduce((s, l) => s + (l.spots || 0), 0);
  const aoa = [
    [txtTitulo(mes, config)],
    ["DATA", "HORÁRIO", "PRESTADOR DE SERVIÇOS", "CONTEÚDO", "INSERÇÃO", "SOLICITANTE"],
    ...linhas.map((l) => [dataBR(l.data), l.horarios, l.prestador, l.conteudo, l.insercao, l.solicitante]),
    [], [],
    [txtValor(total, config)],
    [],
    ["_________________________________________________"],
    [txtPeriodo(mes, config)],
    ...(config.assinatura1_nome ? [[config.assinatura1_nome]] : []),
    [config.assinatura1_cargo],
    [], [],
    ["_________________________________________________"],
    [config.assinatura2_nome],
    [config.assinatura2_cargo],
  ];
  if (config.observacao) aoa.push([], [config.observacao]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const inicioRodape = linhas.length + 4;
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }, ...aoa.slice(inicioRodape).map((_, i) => ({ s: { r: inicioRodape + i, c: 0 }, e: { r: inicioRodape + i, c: 5 } }))];
  ws["!cols"] = [{ wch: 11 }, { wch: 34 }, { wch: 24 }, { wch: 18 }, { wch: 70 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, nomeMes(mes).slice(0, 31));
  XLSX.writeFile(wb, `relatorio-radio-${mes}.xlsx`);
}

async function baixarPDF(mes, linhas, config) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const total = linhas.reduce((s, l) => s + (l.spots || 0), 0);
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "bold"); doc.setFontSize(11.5); doc.setTextColor(20);
  const tit = doc.splitTextToSize(pdfTxt(txtTitulo(mes, config)), W - 24);
  doc.text(tit, W / 2, 14, { align: "center" });
  autoTable(doc, {
    startY: 14 + tit.length * 5.2 + 3,
    head: [["DATA", "HORÁRIO", "PRESTADOR DE SERVIÇOS", "CONTEÚDO", "INSERÇÃO", "SOLICITANTE"]],
    body: linhas.map((l) => [dataBR(l.data), l.horarios, l.prestador, l.conteudo, l.insercao, l.solicitante].map(pdfTxt)),
    styles: { fontSize: 7.5, cellPadding: 1.6, valign: "middle", lineColor: [190, 200, 212], lineWidth: 0.15 },
    headStyles: { fillColor: [22, 93, 153], halign: "center", fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 249, 253] },
    columnStyles: { 0: { cellWidth: 18, halign: "center" }, 1: { cellWidth: 46 }, 2: { cellWidth: 32 }, 3: { cellWidth: 26 }, 5: { cellWidth: 28 } },
    margin: { left: 12, right: 12, bottom: 14 },
  });
  let y = doc.lastAutoTable.finalY + 10;
  if (y > H - 62) { doc.addPage(); y = 20; }
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(20);
  doc.text(doc.splitTextToSize(pdfTxt(txtValor(total, config)), W - 24), 12, y);
  y += 7;
  doc.setFont("helvetica", "normal"); doc.setFontSize(9.5);
  doc.text(doc.splitTextToSize(pdfTxt(txtPeriodo(mes, config)), W - 24), 12, y);
  if (config.observacao) { y += 5; doc.text(doc.splitTextToSize(pdfTxt(config.observacao), W - 24), 12, y); }
  y += 22;
  const assinatura = (x, nome, cargo) => {
    doc.line(x - 45, y, x + 45, y);
    let yy = y + 5;
    if (nome) { doc.setFont("helvetica", "bold"); doc.text(pdfTxt(nome), x, yy, { align: "center" }); yy += 5; }
    doc.setFont("helvetica", "normal"); doc.text(pdfTxt(cargo), x, yy, { align: "center" });
  };
  assinatura(W * 0.28, config.assinatura1_nome, config.assinatura1_cargo);
  assinatura(W * 0.72, config.assinatura2_nome, config.assinatura2_cargo);
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p); doc.setFontSize(7); doc.setTextColor(130);
    doc.text("Conecta Comércio | Desenvolvedor: Gabriel Oliveira", 12, H - 6);
    doc.text(`${p}/${n}`, W - 12, H - 6, { align: "right" });
  }
  doc.save(`relatorio-radio-${mes}.pdf`);
}

// ---------- componentes -------------------------------------------------------
const campo = "w-full font-body text-sm border rounded-xl px-3 py-2.5 bg-white outline-none";
const Rotulo = ({ children }) => <span className="block font-body text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: MUTED }}>{children}</span>;
const Botao = ({ children, primario, ...p }) => (
  <button {...p} className={`inline-flex items-center justify-center gap-1.5 font-body text-xs font-bold rounded-lg px-3 py-2 disabled:opacity-50 ${primario ? "text-white" : "border bg-white"}`} style={primario ? { background: AZUL } : { borderColor: LINHA, color: INK }}>{children}</button>
);

function FormInsercao({ inicial, mes, sugestoesConteudo, onSalvar, onFechar }) {
  const novo = !inicial.id;
  const [f, setF] = useState(() => ({ ...inicial, repetir_ate: "" }));
  const [spotsManual, setSpotsManual] = useState(() => !novo && inicial.spots !== contarSpots(inicial.horarios));
  const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setF((x) => {
    const y = { ...x, [k]: v };
    if (!spotsManual && (k === "horarios" || k === "insercao")) y.spots = spotsNoTexto(y.insercao) ?? contarSpots(y.horarios);
    return y;
  });
  const dias = f.repetir_ate && f.repetir_ate > f.data ? Math.round((new Date(f.repetir_ate) - new Date(f.data)) / 864e5) + 1 : 1;

  const enviar = async (e) => {
    e.preventDefault();
    setSalvando(true);
    await onSalvar(f, dias);
    setSalvando(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onFechar}>
      <form onSubmit={enviar} onClick={(e) => e.stopPropagation()} className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-extrabold text-lg" style={{ color: INK }}>{novo ? "Nova inserção" : "Editar inserção"}</h3>
          <button type="button" onClick={onFechar} className="p-1.5 rounded-lg" style={{ color: MUTED }}><X size={18} /></button>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label><Rotulo>Data</Rotulo><input type="date" required value={f.data} onChange={(e) => set("data", e.target.value)} className={campo} style={{ borderColor: LINHA }} /></label>
          {novo ? (
            <label><Rotulo>Repetir todo dia até (opcional)</Rotulo>
              <input type="date" min={f.data} max={`${f.data.slice(0, 7)}-${pad(diasNoMes(f.data.slice(0, 7)))}`} value={f.repetir_ate} onChange={(e) => set("repetir_ate", e.target.value)} className={campo} style={{ borderColor: LINHA }} />
            </label>
          ) : <div />}
          <label className="sm:col-span-2"><Rotulo>Horários</Rotulo>
            <textarea rows={2} required value={f.horarios} onChange={(e) => set("horarios", e.target.value)} placeholder="07:05  08:05  09:05  12:05  18:05 — Spots gravados com reprodução automática" className={campo} style={{ borderColor: LINHA }} />
          </label>
          <label><Rotulo>Conteúdo</Rotulo>
            <input list="radio-conteudos" required value={f.conteudo} onChange={(e) => set("conteudo", e.target.value)} className={campo} style={{ borderColor: LINHA }} />
            <datalist id="radio-conteudos">{sugestoesConteudo.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label><Rotulo>Solicitante</Rotulo>
            <input list="radio-solicitantes" required value={f.solicitante} onChange={(e) => set("solicitante", e.target.value)} className={campo} style={{ borderColor: LINHA }} />
            <datalist id="radio-solicitantes">{SOLICITANTES.map((s) => <option key={s} value={s} />)}</datalist>
          </label>
          <label className="sm:col-span-2"><Rotulo>Inserção (texto veiculado)</Rotulo>
            <textarea rows={4} required value={f.insercao} onChange={(e) => set("insercao", e.target.value)} className={campo} style={{ borderColor: LINHA }} />
          </label>
          <label><Rotulo>Prestador de serviços</Rotulo>
            <input required value={f.prestador} onChange={(e) => set("prestador", e.target.value)} className={campo} style={{ borderColor: LINHA }} />
          </label>
          <label><Rotulo>Spots nesta linha</Rotulo>
            <div className="flex gap-2 items-center">
              <input type="number" min={0} max={2000} required value={f.spots} onChange={(e) => { setSpotsManual(true); setF((x) => ({ ...x, spots: Number(e.target.value) })); }} className={campo} style={{ borderColor: LINHA }} />
              {spotsManual && <button type="button" onClick={() => { setSpotsManual(false); setF((x) => ({ ...x, spots: spotsNoTexto(x.insercao) ?? contarSpots(x.horarios) })); }} className="font-body text-[11px] font-bold whitespace-nowrap" style={{ color: AZUL }}>Calcular</button>}
            </div>
            <span className="block font-body text-[11px] mt-1" style={{ color: MUTED }}>{spotsManual ? "Digitado à mão." : "Contado pelos horários (ou pelo “= 60 spots” do texto)."}</span>
          </label>
        </div>
        <div className="flex items-center justify-between gap-3 mt-5 flex-wrap">
          <p className="font-body text-xs" style={{ color: MUTED }}>{dias > 1 ? `Vai criar ${dias} lançamentos (um por dia), total de ${dias * (f.spots || 0)} spots.` : `${f.spots || 0} spots.`}</p>
          <div className="flex gap-2">
            <Botao type="button" onClick={onFechar}>Cancelar</Botao>
            <Botao primario type="submit" disabled={salvando}>{salvando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Salvar</Botao>
          </div>
        </div>
      </form>
    </div>
  );
}

function Importar({ onFechar, onConcluir }) {
  const [lendo, setLendo] = useState(false);
  const [linhas, setLinhas] = useState(null);
  const [valores, setValores] = useState({});
  const [existentes, setExistentes] = useState({});
  const [marcados, setMarcados] = useState({});
  const [substituir, setSubstituir] = useState(true);
  const [gravando, setGravando] = useState("");
  const [erro, setErro] = useState("");

  const porMes = useMemo(() => {
    const g = {};
    (linhas || []).forEach((l) => { const m = l.data.slice(0, 7); (g[m] ||= { n: 0, spots: 0 }); g[m].n++; g[m].spots += l.spots; });
    return Object.entries(g).sort((a, b) => a[0].localeCompare(b[0]));
  }, [linhas]);

  const ler = async (arq) => {
    if (!arq) return;
    setErro(""); setLendo(true);
    try {
      const { linhas: l, valores: vs } = await lerPlanilha(arq);
      setValores(vs);
      if (!l.length) throw new Error("Não achei nenhuma linha com DATA nas abas da planilha.");
      setLinhas(l);
      const meses = [...new Set(l.map((x) => x.data.slice(0, 7)))];
      setMarcados(Object.fromEntries(meses.map((m) => [m, true])));
      const { data } = await supabase.from("radio_insercoes").select("data").gte("data", `${meses.sort()[0]}-01`).lte("data", `${meses[meses.length - 1]}-31`);
      const ex = {};
      (data || []).forEach((x) => { const m = x.data.slice(0, 7); ex[m] = (ex[m] || 0) + 1; });
      setExistentes(ex);
    } catch (e) { setErro(e.message || String(e)); }
    setLendo(false);
  };

  const gravar = async () => {
    setErro("");
    const meses = porMes.map(([m]) => m).filter((m) => marcados[m]);
    let atual = "";
    try {
      for (const m of meses) {
        atual = nomeMes(m);
        setGravando(atual);
        if (substituir && existentes[m]) {
          const { error } = await supabase.from("radio_insercoes").delete().gte("data", `${m}-01`).lte("data", `${m}-${pad(diasNoMes(m))}`);
          if (error) throw error;
        }
        if (valores[m]) {
          const { data: cfg } = await supabase.from("radio_meses").select("mes").eq("mes", m).maybeSingle();
          if (!cfg || substituir) {
            const { error } = await supabase.from("radio_meses").upsert({ mes: m, valor_spot: valores[m] });
            if (error) throw error;
          }
        }
        const doMes = linhas.filter((l) => l.data.startsWith(m));
        for (let i = 0; i < doMes.length; i += 500) {
          const { error } = await supabase.from("radio_insercoes").insert(doMes.slice(i, i + 500));
          if (error) throw error;
        }
      }
      onConcluir(meses);
    } catch (e) { setErro(/schema cache|radio_/.test(e.message || "") ? "As tabelas da rádio ainda não existem no Supabase. Rode o arquivo supabase-radio-relatorio.sql no SQL Editor e recarregue a página." : `Parei em ${atual}: ${e.message || e}`); }
    setGravando("");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display font-extrabold text-lg" style={{ color: INK }}>Importar planilha da rádio</h3>
          <button onClick={onFechar} className="p-1.5 rounded-lg" style={{ color: MUTED }}><X size={18} /></button>
        </div>
        <p className="font-body text-sm mb-4" style={{ color: MUTED }}>Escolha o Excel com uma aba por mês (modelo “RELATÓRIO RÁDIO JOTA”). Leio todas as abas, nos dois modelos de colunas, ignoro abas repetidas e trago o valor do spot de cada mês pelo rodapé. O mês vem do nome da aba.</p>
        <label className="flex items-center justify-center gap-2 border-2 border-dashed rounded-xl px-4 py-6 cursor-pointer font-body text-sm font-bold" style={{ borderColor: LINHA, color: AZUL }}>
          {lendo ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} {linhas ? "Escolher outro arquivo" : "Escolher arquivo .xlsx"}
          <input type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => ler(e.target.files?.[0])} />
        </label>
        {erro && <p className="font-body text-sm rounded-xl px-4 py-3 mt-3" style={{ background: "#FBEAE5", color: "#8A2E1C" }}>{erro}</p>}
        {linhas && (
          <>
            <div className="flex items-center justify-between mt-4 mb-2">
              <p className="font-body text-sm font-bold" style={{ color: INK }}>{linhas.length} lançamentos em {porMes.length} meses</p>
              <button onClick={() => { const todos = porMes.every(([m]) => marcados[m]); setMarcados(Object.fromEntries(porMes.map(([m]) => [m, !todos]))); }} className="font-body text-xs font-bold" style={{ color: AZUL }}>Marcar/desmarcar todos</button>
            </div>
            <div className="border rounded-xl divide-y max-h-72 overflow-y-auto" style={{ borderColor: LINHA }}>
              {porMes.map(([m, g]) => (
                <label key={m} className="flex items-center gap-3 px-3 py-2 font-body text-sm cursor-pointer">
                  <input type="checkbox" checked={!!marcados[m]} onChange={(e) => setMarcados((x) => ({ ...x, [m]: e.target.checked }))} />
                  <span className="flex-1 font-bold" style={{ color: INK }}>{nomeMes(m)}</span>
                  <span style={{ color: MUTED }}>{g.n} linhas · {g.spots} spots{valores[m] ? ` · ${moeda(valores[m])}` : ""}</span>
                  {existentes[m] ? <span className="text-[11px] font-bold rounded-full px-2 py-0.5" style={{ background: "#FFF4DB", color: "#8A5A00" }}>já tem {existentes[m]}</span> : null}
                </label>
              ))}
            </div>
            <label className="flex items-start gap-2 mt-3 font-body text-sm" style={{ color: INK }}>
              <input type="checkbox" className="mt-1" checked={substituir} onChange={(e) => setSubstituir(e.target.checked)} />
              <span>Nos meses que já têm lançamentos, apagar os antigos e ficar só com os da planilha (recomendado para não duplicar).</span>
            </label>
            <div className="flex justify-end gap-2 mt-4">
              <Botao onClick={onFechar}>Cancelar</Botao>
              <Botao primario disabled={!!gravando || !porMes.some(([m]) => marcados[m])} onClick={gravar}>
                {gravando ? <><Loader2 size={13} className="animate-spin" /> Gravando {gravando}…</> : <><Upload size={13} /> Importar</>}
              </Botao>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Troca o mês e o ano de um texto: "SETEMBRO/2026" -> "OUTUBRO/2026",
// "01 de Setembro a 30 de Setembro de 2026" -> "01 de Outubro a 31 de Outubro de 2026".
function trocarMesAno(texto, de, para) {
  if (!texto) return texto;
  const [aDe, mDe] = de.split("-").map(Number), [aPara, mPara] = para.split("-").map(Number);
  const nDe = MESES[mDe - 1], nPara = MESES[mPara - 1];
  const semAc = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const alvo = new RegExp(`(${nDe}|${semAc(nDe)})`, "gi");
  let t = texto.replace(alvo, (achado) => (achado === achado.toUpperCase() ? nPara.toUpperCase() : achado[0] === achado[0].toUpperCase() ? nPara : nPara.toLowerCase()));
  // último dia do mês ("a 30 de Outubro" -> "a 31 de Outubro")
  t = t.replace(new RegExp(`\\b${diasNoMes(de)}(\\s+de\\s+${nPara})`, "gi"), (_, resto) => `${diasNoMes(para)}${resto}`);
  if (aDe !== aPara) t = t.replace(new RegExp(`\\b${aDe}\\b`, "g"), String(aPara));
  return t;
}

function SeletorMes({ valor, onMudar }) {
  return (
  <div className="flex items-center gap-2">
    <button type="button" onClick={() => onMudar(somaMes(valor, -1))} className="p-2 rounded-lg border bg-white" style={{ borderColor: LINHA, color: INK }}><ChevronLeft size={16} /></button>
    <input type="month" value={valor} onChange={(e) => e.target.value && onMudar(e.target.value)} className={campo} style={{ borderColor: LINHA }} />
    <button type="button" onClick={() => onMudar(somaMes(valor, 1))} className="p-2 rounded-lg border bg-white" style={{ borderColor: LINHA, color: INK }}><ChevronRight size={16} /></button>
  </div>
  );
}

// Copia as inserções de um mês para outro, dia a dia (dia 5 -> dia 5).
// Se o mês de destino for mais longo, os dias que sobram repetem o último
// dia da origem (ex.: fevereiro -> março preenche 29, 30 e 31 com o dia 28).
function DuplicarMes({ mesAberto, temLinhas, onFechar, onConcluir }) {
  // Mês aberto com lançamentos: copia DELE para o próximo. Mês vazio: copia do anterior PARA ele.
  const [origem, setOrigem] = useState(() => (temLinhas ? mesAberto : somaMes(mesAberto, -1)));
  const [destino, setDestino] = useState(() => (temLinhas ? somaMes(mesAberto, 1) : mesAberto));
  const [linhasOrigem, setLinhasOrigem] = useState(null);
  const [cfgOrigem, setCfgOrigem] = useState(null);
  const [qtdDestino, setQtdDestino] = useState(0);
  const [substituir, setSubstituir] = useState(true);
  const [completar, setCompletar] = useState(true);
  const [levarRodape, setLevarRodape] = useState(true);
  const [trocarNasInsercoes, setTrocarNasInsercoes] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    setLinhasOrigem(null); setErro("");
    buscarMes(origem).then((r) => { if (vivo) { setLinhasOrigem(r.linhas); setCfgOrigem(r.config); } })
      .catch((e) => vivo && setErro(e.message || String(e)));
    return () => { vivo = false; };
  }, [origem]);
  useEffect(() => {
    let vivo = true;
    supabase.from("radio_insercoes").select("id", { count: "exact", head: true }).gte("data", `${destino}-01`).lte("data", `${destino}-${pad(diasNoMes(destino))}`)
      .then(({ count }) => vivo && setQtdDestino(count || 0));
    return () => { vivo = false; };
  }, [destino]);

  const novas = useMemo(() => {
    if (!linhasOrigem?.length) return [];
    const nDest = diasNoMes(destino);
    const porDia = {};
    linhasOrigem.forEach((l) => { const d = Number(l.data.slice(8)); (porDia[d] ||= []).push(l); });
    const ultimoDia = Math.max(...Object.keys(porDia).map(Number));
    const out = [];
    for (let d = 1; d <= nDest; d++) {
      const base = porDia[d] || (completar && d > ultimoDia && d > diasNoMes(origem) ? porDia[ultimoDia] : null);
      (base || []).forEach(({ id, criado_em, atualizado_em, data, ...resto }) => { // eslint-disable-line no-unused-vars
        const l = { ...resto, data: `${destino}-${pad(d)}` };
        if (trocarNasInsercoes) { l.insercao = trocarMesAno(l.insercao, origem, destino); l.conteudo = trocarMesAno(l.conteudo, origem, destino); }
        out.push(l);
      });
    }
    return out;
  }, [linhasOrigem, destino, origem, completar, trocarNasInsercoes]);
  const spots = novas.reduce((s, l) => s + (l.spots || 0), 0);
  const textosEditados = cfgOrigem ? TEXTOS_DO_MES.filter((k) => cfgOrigem[k]?.trim()) : [];

  const duplicar = async () => {
    setErro(""); setGravando(true);
    try {
      if (substituir && qtdDestino) {
        const { error } = await supabase.from("radio_insercoes").delete().gte("data", `${destino}-01`).lte("data", `${destino}-${pad(diasNoMes(destino))}`);
        if (error) throw error;
      }
      for (let i = 0; i < novas.length; i += 500) {
        const { error } = await supabase.from("radio_insercoes").insert(novas.slice(i, i + 500));
        if (error) throw error;
      }
      if (levarRodape && cfgOrigem) {
        const { mes: _m, atualizado_em, ...c } = cfgOrigem; // eslint-disable-line no-unused-vars
        const textos = Object.fromEntries(TEXTOS_DO_MES.map((k) => [k, k === "texto_valor" ? "" : trocarMesAno(c[k] || "", origem, destino)]));
        const { error } = await supabase.from("radio_meses").upsert({ ...c, ...textos, mes: destino });
        if (error) throw error;
      }
      onConcluir(novas.length, destino);
    } catch (e) { setErro(`Não consegui duplicar: ${e.message || e}`); }
    setGravando(false);
  };


  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-display font-extrabold text-lg" style={{ color: INK }}>Duplicar mês</h3>
          <button onClick={onFechar} className="p-1.5 rounded-lg" style={{ color: MUTED }}><X size={18} /></button>
        </div>
        <p className="font-body text-sm mb-4" style={{ color: MUTED }}>Copia as inserções dia a dia e já troca o mês e o ano no relatório. Depois é só ajustar o que mudou.</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><Rotulo>De</Rotulo><SeletorMes valor={origem} onMudar={setOrigem} /></label>
          <label className="block"><Rotulo>Para</Rotulo><SeletorMes valor={destino} onMudar={setDestino} /></label>
        </div>
        <div className="rounded-xl px-3 py-2.5 mt-3 font-body text-sm" style={{ background: "#F5F9FD", color: INK }}>
          {origem === destino ? "Escolha meses diferentes em De e Para." : linhasOrigem == null ? <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Lendo {nomeMes(origem)}…</span>
            : linhasOrigem.length === 0 ? `${nomeMes(origem)} não tem inserções.`
            : <><b>{nomeMes(origem)} → {nomeMes(destino)}</b>: {linhasOrigem.length} inserções viram <b>{novas.length}</b> ({spots} spots).</>}
        </div>
        <div className="space-y-2 mt-3 font-body text-sm" style={{ color: INK }}>
          {diasNoMes(destino) > diasNoMes(origem) && (
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={completar} onChange={(e) => setCompletar(e.target.checked)} />
              <span>Preencher os dias {Array.from({ length: diasNoMes(destino) - diasNoMes(origem) }, (_, i) => diasNoMes(origem) + i + 1).join(", ")} repetindo o último dia de {MESES[Number(origem.slice(5)) - 1].toLowerCase()}.</span></label>
          )}
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={levarRodape} onChange={(e) => setLevarRodape(e.target.checked)} />
            <span>Copiar o rodapé (valor do spot e assinaturas){textosEditados.length > 0 && <> e os textos editados do relatório, trocando <b>{MESES[Number(origem.slice(5)) - 1]}{origem.slice(0, 4) !== destino.slice(0, 4) ? `/${origem.slice(0, 4)}` : ""}</b> por <b>{MESES[Number(destino.slice(5)) - 1]}{origem.slice(0, 4) !== destino.slice(0, 4) ? `/${destino.slice(0, 4)}` : ""}</b></>}.</span></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={trocarNasInsercoes} onChange={(e) => setTrocarNasInsercoes(e.target.checked)} />
            <span>Trocar o mês e o ano também dentro do texto das inserções <span style={{ color: MUTED }}>(cuidado: muda datas de eventos citados no texto)</span>.</span></label>
          {qtdDestino > 0 && (
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={substituir} onChange={(e) => setSubstituir(e.target.checked)} />
              <span>{nomeMes(destino)} já tem {qtdDestino} inserções: <b>apagar e ficar só com as copiadas</b>. Desmarcado, as copiadas são somadas.</span></label>
          )}
        </div>
        {erro && <p className="font-body text-sm rounded-xl px-4 py-3 mt-3" style={{ background: "#FBEAE5", color: "#8A2E1C" }}>{erro}</p>}
        <div className="flex justify-end gap-2 mt-4">
          <Botao onClick={onFechar}>Cancelar</Botao>
          <Botao primario disabled={gravando || origem === destino || !novas.length} onClick={duplicar}>
            {gravando ? <Loader2 size={13} className="animate-spin" /> : <CopyPlus size={13} />} Duplicar para {nomeMes(destino)}
          </Botao>
        </div>
      </div>
    </div>
  );
}

export default function RelatorioRadio() {
  const [mes, setMes] = useState(mesAtual);
  const [linhas, setLinhas] = useState([]);
  const [config, setConfig] = useState(CONFIG_PADRAO);
  const [configSalva, setConfigSalva] = useState(CONFIG_PADRAO);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState(null);
  const [importando, setImportando] = useState(false);
  const [duplicando, setDuplicando] = useState(false);
  const [baixando, setBaixando] = useState("");
  const [busca, setBusca] = useState("");
  const [filtroSol, setFiltroSol] = useState("");
  const [sugestoesConteudo, setSugestoesConteudo] = useState(["Informativo", "Dengue", "Entrevista", "Evento"]);
  const ultimo = useRef(null);

  const carregar = async (m = mes) => {
    setErro("");
    if (!supabaseConfigurado) { setCarregando(false); setErro("Modo demonstração: conecte o Supabase para usar o relatório da rádio."); return; }
    setCarregando(true);
    try {
      const r = await buscarMes(m);
      setLinhas(r.linhas); setConfig(r.config); setConfigSalva(r.config);
      const novos = [...new Set(r.linhas.map((l) => l.conteudo).filter(Boolean))];
      setSugestoesConteudo((s) => [...new Set([...s, ...novos])]);
    } catch (e) {
      setErro(/radio_|schema cache/.test(e.message || "") ? "As tabelas da rádio ainda não existem. Rode o arquivo supabase-radio-relatorio.sql no SQL Editor do Supabase." : `Não consegui carregar: ${e.message || e}`);
    }
    setCarregando(false);
  };
  useEffect(() => { carregar(mes); }, [mes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(""), 3500); return () => clearTimeout(t); }, [aviso]);

  const totalSpots = linhas.reduce((s, l) => s + (l.spots || 0), 0);
  const porSolicitante = useMemo(() => {
    const g = {};
    linhas.forEach((l) => { const k = l.solicitante || "(sem solicitante)"; (g[k] ||= { n: 0, spots: 0 }); g[k].n++; g[k].spots += l.spots || 0; });
    return Object.entries(g).sort((a, b) => b[1].spots - a[1].spots);
  }, [linhas]);
  const diasSemLancamento = useMemo(() => {
    const com = new Set(linhas.map((l) => l.data));
    return Array.from({ length: diasNoMes(mes) }, (_, i) => `${mes}-${pad(i + 1)}`).filter((d) => !com.has(d));
  }, [linhas, mes]);
  const visiveis = linhas.filter((l) => (!filtroSol || l.solicitante === filtroSol) && (!busca || norm([l.horarios, l.conteudo, l.insercao, l.solicitante].join(" ")).includes(norm(busca))));
  const configMudou = JSON.stringify(config) !== JSON.stringify(configSalva);

  const nova = (base = null) => {
    const ref = base || ultimo.current || linhas[linhas.length - 1];
    const hoje = new Date().toLocaleDateString("sv-SE");
    const data = base ? somaDia(base.data, 1) : (hoje.startsWith(mes) ? hoje : `${mes}-01`);
    setEditando({
      data: data.startsWith(mes) ? data : `${mes}-01`,
      horarios: ref?.horarios || "", prestador: ref?.prestador || PRESTADOR_PADRAO,
      conteudo: base?.conteudo || "Informativo", insercao: base?.insercao || "", solicitante: base?.solicitante || "",
      spots: base ? base.spots : contarSpots(ref?.horarios),
    });
  };

  const salvar = async (f, dias) => {
    const { id, repetir_ate, criado_em, atualizado_em, ...dados } = f; // eslint-disable-line no-unused-vars
    try {
      if (id) {
        const { error } = await supabase.from("radio_insercoes").update({ ...dados, atualizado_em: new Date().toISOString() }).eq("id", id);
        if (error) throw error;
      } else {
        const lote = Array.from({ length: dias }, (_, i) => ({ ...dados, data: somaDia(dados.data, i) }));
        const { error } = await supabase.from("radio_insercoes").insert(lote);
        if (error) throw error;
      }
      ultimo.current = dados;
      setEditando(null);
      setAviso(id ? "Inserção atualizada." : dias > 1 ? `${dias} inserções lançadas.` : "Inserção lançada.");
      const mesDaData = dados.data.slice(0, 7);
      if (mesDaData !== mes) setMes(mesDaData); else carregar();
    } catch (e) { setErro(`Não consegui salvar: ${e.message || e}`); setEditando(null); }
  };

  const excluir = async (l) => {
    if (!window.confirm(`Excluir a inserção de ${dataBR(l.data)} (${l.conteudo})?`)) return;
    const { error } = await supabase.from("radio_insercoes").delete().eq("id", l.id);
    if (error) setErro(`Não consegui excluir: ${error.message}`); else { setLinhas((x) => x.filter((y) => y.id !== l.id)); setAviso("Inserção excluída."); }
  };

  const salvarConfig = async () => {
    const { mes: _m, atualizado_em, ...c } = config; // eslint-disable-line no-unused-vars
    const { error } = await supabase.from("radio_meses").upsert({ ...c, mes, valor_spot: Number(c.valor_spot) || 0, atualizado_em: new Date().toISOString() });
    if (error) setErro(`Não consegui salvar o rodapé: ${error.message}`); else { setConfigSalva(config); setAviso("Rodapé do mês salvo."); }
  };

  const copiarRodapeAnterior = async () => {
    const { data } = await supabase.from("radio_meses").select("*").lt("mes", mes).order("mes", { ascending: false }).limit(1).maybeSingle();
    if (!data) { setAviso("Nenhum mês anterior com rodapé salvo."); return; }
    const { mes: _m, atualizado_em, ...c } = data; // eslint-disable-line no-unused-vars
    setConfig((x) => ({ ...x, ...semTextosDoMes(c) }));
  };

  const baixar = async (formato) => {
    if (!linhas.length) { setAviso("Este mês ainda não tem inserções."); return; }
    setBaixando(formato);
    try { formato === "pdf" ? await baixarPDF(mes, linhas, config) : await baixarExcel(mes, linhas, config); }
    catch (e) { setErro(`Não consegui gerar o arquivo: ${e.message || e}`); }
    setBaixando("");
  };

  const setC = (k) => (e) => setConfig((x) => ({ ...x, [k]: e.target.value }));

  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div>
          <p className="font-body text-[11px] font-extrabold uppercase tracking-[0.14em]" style={{ color: AZUL }}>Rádio FM Ivatuba</p>
          <h2 className="font-display font-extrabold text-2xl mt-0.5" style={{ color: INK }}>Relatório da Rádio</h2>
          <p className="font-body text-sm mt-1 max-w-2xl" style={{ color: MUTED }}>
            Inserções de 30" de todas as secretarias, mês a mês. Lance os spots, confira o total e baixe o relatório para assinatura em PDF ou Excel.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Botao onClick={() => setDuplicando(true)} disabled={!supabaseConfigurado}><CopyPlus size={13} /> {linhas.length ? `Duplicar para ${MESES[Number(somaMes(mes, 1).slice(5)) - 1]}` : "Duplicar mês"}</Botao>
          <Botao onClick={() => setImportando(true)} disabled={!supabaseConfigurado}><Upload size={13} /> Importar planilha</Botao>
          <Botao onClick={() => baixar("pdf")} disabled={!!baixando}>{baixando === "pdf" ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} PDF</Botao>
          <Botao onClick={() => baixar("excel")} disabled={!!baixando}>{baixando === "excel" ? <Loader2 size={13} className="animate-spin" /> : <FileSpreadsheet size={13} />} Excel</Botao>
          <Botao primario onClick={() => nova()} disabled={!supabaseConfigurado}><Plus size={13} /> Nova inserção</Botao>
        </div>
      </div>

      {erro && <p className="font-body text-sm rounded-xl px-4 py-3 mb-4" style={{ background: "#FBEAE5", color: "#8A2E1C" }}>{erro}</p>}
      {aviso && <p className="font-body text-sm rounded-xl px-4 py-3 mb-4" style={{ background: "#E7F6EC", color: "#1F6B3A" }}>{aviso}</p>}

      {/* Seletor de mês */}
      <div className="flex items-center gap-2 mb-4">
        <button onClick={() => setMes((m) => somaMes(m, -1))} className="p-2 rounded-lg border bg-white" style={{ borderColor: LINHA, color: INK }} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
        <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="font-body text-sm font-bold border rounded-xl px-3 py-2 bg-white outline-none" style={{ borderColor: LINHA, color: INK }} />
        <button onClick={() => setMes((m) => somaMes(m, 1))} className="p-2 rounded-lg border bg-white" style={{ borderColor: LINHA, color: INK }} aria-label="Próximo mês"><ChevronRight size={16} /></button>
        <span className="font-display font-extrabold text-lg ml-1" style={{ color: INK }}>{nomeMes(mes)}</span>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {[
          ["Lançamentos", linhas.length],
          ["Spots de 30\"", totalSpots],
          ["Valor do spot", moeda(config.valor_spot)],
          ["Total do mês", moeda(totalSpots * Number(config.valor_spot || 0))],
        ].map(([r, v], i) => (
          <div key={r} className="rounded-2xl border bg-white p-4" style={{ borderColor: LINHA }}>
            <p className="font-body text-[11px] font-bold uppercase tracking-wide" style={{ color: MUTED }}>{r}</p>
            <p className="font-display font-extrabold text-2xl mt-1" style={{ color: i === 3 ? "#165D99" : INK }}>{v}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        {/* Por secretaria */}
        <div className="rounded-2xl border bg-white p-4" style={{ borderColor: LINHA }}>
          <p className="font-display font-bold text-sm mb-3" style={{ color: INK }}>Spots por secretaria</p>
          {porSolicitante.length === 0 ? <p className="font-body text-sm" style={{ color: MUTED }}>Sem lançamentos neste mês.</p> : (
            <div className="space-y-2">
              {porSolicitante.map(([k, g]) => (
                <button key={k} onClick={() => setFiltroSol((f) => (f === k ? "" : k))} className="w-full text-left">
                  <div className="flex justify-between font-body text-xs mb-1" style={{ color: INK }}>
                    <span className={filtroSol === k ? "font-extrabold" : "font-bold"}>{k}</span>
                    <span style={{ color: MUTED }}>{g.spots} spots · {moeda(g.spots * Number(config.valor_spot || 0))}</span>
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: "#EEF3F8" }}>
                    <div className="h-1.5 rounded-full" style={{ width: `${(g.spots * 100) / (totalSpots || 1)}%`, background: filtroSol && filtroSol !== k ? "#B8C7D6" : "#165D99" }} />
                  </div>
                </button>
              ))}
            </div>
          )}
          {diasSemLancamento.length > 0 && linhas.length > 0 && (
            <p className="font-body text-[11px] mt-3 rounded-lg px-2.5 py-2" style={{ background: "#FFF4DB", color: "#8A5A00" }}>
              Dias sem lançamento: {diasSemLancamento.map((d) => d.slice(8)).join(", ")}
            </p>
          )}
        </div>

        {/* Rodapé do relatório */}
        <div className="lg:col-span-2 rounded-2xl border bg-white p-4" style={{ borderColor: LINHA }}>
          <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <p className="font-display font-bold text-sm" style={{ color: INK }}>Rodapé do relatório de {nomeMes(mes)}</p>
            <div className="flex gap-2">
              <button onClick={copiarRodapeAnterior} className="font-body text-xs font-bold" style={{ color: AZUL }}>Copiar do mês anterior</button>
              <Botao primario onClick={salvarConfig} disabled={!configMudou}><Save size={13} /> Salvar rodapé</Botao>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <label><Rotulo>Valor do spot (R$)</Rotulo><input type="number" step="0.01" min="0" value={config.valor_spot} onChange={setC("valor_spot")} className={campo} style={{ borderColor: LINHA }} /></label>
            <label><Rotulo>Assinatura 1 – nome</Rotulo><input value={config.assinatura1_nome} onChange={setC("assinatura1_nome")} placeholder="(opcional)" className={campo} style={{ borderColor: LINHA }} /></label>
            <label><Rotulo>Assinatura 1 – cargo</Rotulo><input value={config.assinatura1_cargo} onChange={setC("assinatura1_cargo")} className={campo} style={{ borderColor: LINHA }} /></label>
            <label className="sm:col-start-2"><Rotulo>Assinatura 2 – nome</Rotulo><input value={config.assinatura2_nome} onChange={setC("assinatura2_nome")} className={campo} style={{ borderColor: LINHA }} /></label>
            <label><Rotulo>Assinatura 2 – cargo</Rotulo><input value={config.assinatura2_cargo} onChange={setC("assinatura2_cargo")} className={campo} style={{ borderColor: LINHA }} /></label>
            <label className="sm:col-span-3"><Rotulo>Observação (opcional)</Rotulo><input value={config.observacao} onChange={setC("observacao")} className={campo} style={{ borderColor: LINHA }} /></label>
          </div>

          <div className="mt-4 pt-4 border-t" style={{ borderColor: LINHA }}>
            <p className="font-display font-bold text-sm" style={{ color: INK }}>Textos do relatório</p>
            <p className="font-body text-xs mt-0.5 mb-3" style={{ color: MUTED }}>Edite como quiser (nomes, mês, ano…). Deixe em branco para o sistema montar sozinho; o texto automático aparece em cinza dentro do campo.</p>
            <div className="space-y-3">
              {[
                ["titulo", "Título (topo do relatório)", tituloRelatorio(mes), 2],
                ["texto_valor", "Linha do valor", textoValor(totalSpots, config.valor_spot), 1],
                ["texto_periodo", "Linha do período", textoPeriodo(mes), 1],
              ].map(([k, r, auto, rows]) => (
                <label key={k} className="block">
                  <span className="flex items-center justify-between gap-2">
                    <Rotulo>{r}</Rotulo>
                    {config[k] ? (
                      <button type="button" onClick={() => setConfig((x) => ({ ...x, [k]: "" }))} className="font-body text-[11px] font-bold mb-1" style={{ color: AZUL }}>Voltar ao automático</button>
                    ) : (
                      <button type="button" onClick={() => setConfig((x) => ({ ...x, [k]: auto }))} className="font-body text-[11px] font-bold mb-1" style={{ color: AZUL }}>Editar a partir do automático</button>
                    )}
                  </span>
                  <textarea rows={rows} value={config[k] || ""} onChange={setC(k)} placeholder={auto} className={campo} style={{ borderColor: LINHA }} />
                  {k === "texto_valor" && config[k] && <span className="block font-body text-[11px] mt-1" style={{ color: "#8A5A00" }}>Texto fixo: não acompanha mais o total de spots. O automático hoje seria “{auto}”.</span>}
                </label>
              ))}
            </div>
          </div>

          <p className="font-body text-xs mt-3 rounded-lg px-3 py-2" style={{ background: "#F5F9FD", color: INK }}>
            <b>{txtValor(totalSpots, config)}</b> · {txtPeriodo(mes, config)}
          </p>
        </div>
      </div>

      {/* Lista */}
      <div className="rounded-2xl border bg-white" style={{ borderColor: LINHA }}>
        <div className="flex items-center gap-2 p-3 border-b flex-wrap" style={{ borderColor: LINHA }}>
          <div className="flex items-center gap-2 flex-1 min-w-[200px] border rounded-xl px-3 py-2" style={{ borderColor: LINHA }}>
            <Search size={14} style={{ color: MUTED }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar no texto, conteúdo, horário…" className="flex-1 font-body text-sm outline-none bg-transparent" />
          </div>
          {filtroSol && <button onClick={() => setFiltroSol("")} className="inline-flex items-center gap-1 font-body text-xs font-bold rounded-full px-3 py-1.5" style={{ background: "#EAF2FB", color: "#165D99" }}>{filtroSol} <X size={12} /></button>}
          <span className="font-body text-xs" style={{ color: MUTED }}>{visiveis.length} de {linhas.length}</span>
        </div>
        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-12 font-body text-sm" style={{ color: MUTED }}><Loader2 size={16} className="animate-spin" /> Carregando…</div>
        ) : linhas.length === 0 ? (
          <div className="text-center py-12 px-4">
            <Radio size={28} className="mx-auto" style={{ color: "#B8C7D6" }} />
            <p className="font-body text-sm mt-2" style={{ color: MUTED }}>Nenhuma inserção em {nomeMes(mes)}.</p>
            <div className="flex justify-center gap-2 mt-3">
              <Botao primario onClick={() => setDuplicando(true)} disabled={!supabaseConfigurado}><CopyPlus size={13} /> Duplicar do mês anterior</Botao>
              <Botao onClick={() => nova()} disabled={!supabaseConfigurado}><Plus size={13} /> Lançar inserção</Botao>
              <Botao onClick={() => setImportando(true)} disabled={!supabaseConfigurado}><Upload size={13} /> Importar planilha</Botao>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full font-body text-xs">
              <thead>
                <tr className="text-left" style={{ color: MUTED, background: "#F7FAFD" }}>
                  {["Data", "Horários", "Conteúdo", "Inserção", "Solicitante", "Spots", ""].map((h) => <th key={h} className="px-3 py-2.5 font-bold uppercase tracking-wide text-[10.5px] whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((l) => (
                  <tr key={l.id} className="border-t align-top" style={{ borderColor: LINHA, color: INK }}>
                    <td className="px-3 py-2.5 font-bold whitespace-nowrap">{dataBR(l.data)}</td>
                    <td className="px-3 py-2.5 min-w-[160px] max-w-[220px]">{l.horarios}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{l.conteudo}</td>
                    <td className="px-3 py-2.5 min-w-[260px] max-w-[460px]"><p className="line-clamp-3" title={l.insercao}>{l.insercao}</p></td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{l.solicitante}</td>
                    <td className="px-3 py-2.5 font-bold text-right">{l.spots}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <button onClick={() => nova(l)} title="Repetir no próximo dia" className="p-1.5 rounded-lg" style={{ color: MUTED }}><Copy size={14} /></button>
                      <button onClick={() => setEditando(l)} title="Editar" className="p-1.5 rounded-lg" style={{ color: MUTED }}><Pencil size={14} /></button>
                      <button onClick={() => excluir(l)} title="Excluir" className="p-1.5 rounded-lg" style={{ color: "#B4442C" }}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editando && <FormInsercao inicial={editando} mes={mes} sugestoesConteudo={sugestoesConteudo} onSalvar={salvar} onFechar={() => setEditando(null)} />}
      {duplicando && <DuplicarMes mesAberto={mes} temLinhas={linhas.length > 0} onFechar={() => setDuplicando(false)} onConcluir={(n, dest) => { setDuplicando(false); setAviso(`${n} inserções copiadas para ${nomeMes(dest)}.`); if (dest === mes) carregar(); else setMes(dest); }} />}
      {importando && <Importar onFechar={() => setImportando(false)} onConcluir={(meses) => { setImportando(false); setAviso(`Planilha importada: ${meses.length} ${meses.length === 1 ? "mês" : "meses"}.`); if (meses.includes(mes)) carregar(); else if (meses.length) setMes(meses[meses.length - 1]); }} />}
    </div>
  );
}
