// =============================================================================
// Painel Admin → Enquetes: cada comércio da votação separado, com Editar e
// Excluir. Banco: supabase-votacao-opcoes-admin.sql (admin_opcao_enquete).
// "Excluir" tira o comércio da votação (some para o público) sem bagunçar os
// votos dos outros; dá pra restaurar em "Excluídos".
// =============================================================================
import React, { useState } from "react";
import { Pencil, Trash2, RotateCcw, Camera, X, QrCode, Copy } from "lucide-react";
import { imprimirPlacas, linkDoComercio } from "./placaVotacao";
import { supabase, supabaseConfigurado } from "./supabaseClient";
import { imagemCompativel } from "./shared/imagemCompativel";

const CAMPOS = ["texto", "titulo", "legenda", "promocao", "foto_url", "video_url"];

function nomeArquivo(nome) {
  return (nome || "arquivo").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9.]/g, "_").slice(-60);
}

export default function VotacaoOpcoesAdmin({ eq, onAtualizar, notificar = () => {}, cor = "#165D99", linha = "#E1E8EF", fundo = "#EAF3FA" }) {
  const [editando, setEditando] = useState(null); // { idx, dados }
  const [confirmando, setConfirmando] = useState(null); // idx
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState("");
  const [verExcluidos, setVerExcluidos] = useState(false);

  const opcoes = eq.opcoes || [];
  const total = opcoes.reduce((s, o) => s + (o.oculta ? 0 : o.votos || 0), 0);
  const visiveis = opcoes.map((o, idx) => ({ o, idx })).filter((x) => !x.o.oculta);
  const excluidos = opcoes.map((o, idx) => ({ o, idx })).filter((x) => x.o.oculta);
  const demo = !supabaseConfigurado || String(eq.id).startsWith("demo-");

  const executar = async (idx, acao, dados = {}) => {
    setSalvando(true);
    try {
      if (demo) {
        const novas = opcoes.map((o, i) => {
          if (i !== idx) return o;
          if (acao === "excluir") return { ...o, oculta: true };
          if (acao === "restaurar") { const { oculta, ...r } = o; return r; }
          return { ...o, ...dados };
        });
        onAtualizar(novas);
        return true;
      }
      const { data, error } = await supabase.rpc("admin_opcao_enquete", { p_enquete: eq.id, p_idx: idx, p_dados: dados, p_acao: acao });
      if (error) {
        notificar(/function|schema cache/i.test(error.message) ? "Falta rodar o arquivo supabase-votacao-opcoes-admin.sql no Supabase (SQL Editor)." : error.message, "erro");
        return false;
      }
      onAtualizar(data);
      return true;
    } finally {
      setSalvando(false);
    }
  };

  const abrirEdicao = (idx) => {
    const o = opcoes[idx];
    setConfirmando(null);
    setEditando({ idx, dados: Object.fromEntries(CAMPOS.map((k) => [k, o[k] || ""])) });
  };
  const muda = (k, v) => setEditando((e) => ({ ...e, dados: { ...e.dados, [k]: v } }));

  const enviarMidia = async (ev, campo) => {
    const original = ev.target.files?.[0];
    ev.target.value = "";
    if (!original) return;
    const arquivo = campo === "foto_url" ? await imagemCompativel(original) : original;
    if (campo === "video_url" && arquivo.size > 50 * 1024 * 1024) { notificar("Vídeo muito grande (máx. 50 MB).", "erro"); return; }
    if (demo) { muda(campo, URL.createObjectURL(arquivo)); return; }
    setEnviando(campo);
    const caminho = `votacao/${Date.now()}-${nomeArquivo(arquivo.name)}`;
    const { error } = await supabase.storage.from("uploads").upload(caminho, arquivo, { contentType: arquivo.type });
    setEnviando("");
    if (error) { notificar("Não consegui enviar o arquivo: " + error.message, "erro"); return; }
    muda(campo, supabase.storage.from("uploads").getPublicUrl(caminho).data.publicUrl);
  };

  const salvar = async (e) => {
    e.preventDefault();
    if (!editando.dados.texto.trim()) { notificar("O nome do comércio não pode ficar vazio.", "erro"); return; }
    if (await executar(editando.idx, "editar", editando.dados)) {
      notificar(`${editando.dados.texto.trim()} atualizado na votação.`);
      setEditando(null);
    }
  };

  const excluir = async (idx) => {
    setConfirmando(null);
    const nome = opcoes[idx]?.texto;
    if (await executar(idx, "excluir")) notificar(`${nome} saiu da votação. Dá pra restaurar em “Excluídos”.`);
  };
  const restaurar = async (idx) => {
    const nome = opcoes[idx]?.texto;
    if (await executar(idx, "restaurar")) notificar(`${nome} voltou para a votação.`);
  };

  const placas = async (itens) => {
    try { await imprimirPlacas(eq, itens); } catch (err) { notificar(err.message || "Não consegui gerar as placas.", "erro"); }
  };

  const campo = "font-body text-sm border rounded-lg px-3 py-2 outline-none w-full bg-white";

  return (
    <div>
      {visiveis.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button type="button" onClick={() => placas(visiveis)} className="font-body text-[11px] font-bold px-3 py-1.5 rounded-lg text-white flex items-center gap-1.5" style={{ background: cor }}>
            <QrCode size={13} /> Imprimir placas com QR Code (todos)
          </button>
          <span className="font-body text-[11px]" style={{ color: "#66768A" }}>Uma folha A4 por comércio, para colar na vitrine. O QR abre direto o comércio na votação.</span>
        </div>
      )}
      {visiveis.length === 0 && <p className="font-body text-xs" style={{ color: "#66768A" }}>Nenhum comércio nesta votação ainda.</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        {visiveis.map(({ o, idx }) => {
          const pct = total ? Math.round(((o.votos || 0) / total) * 100) : 0;
          if (editando?.idx === idx) {
            const d = editando.dados;
            return (
              <form key={idx} onSubmit={salvar} className="sm:col-span-2 rounded-xl border-2 p-3 flex flex-col gap-2" style={{ borderColor: cor, background: "#F8FBFE" }}>
                <div className="flex items-center justify-between">
                  <p className="font-display font-bold text-sm" style={{ color: "#243447" }}>Editando: {o.texto}</p>
                  <button type="button" onClick={() => setEditando(null)} aria-label="Fechar" style={{ color: "#66768A" }}><X size={16} /></button>
                </div>
                <input value={d.texto} onChange={(e) => muda("texto", e.target.value)} placeholder="Nome do comércio *" className={campo} style={{ borderColor: linha }} />
                <input value={d.titulo} onChange={(e) => muda("titulo", e.target.value)} placeholder="Título da decoração" className={campo} style={{ borderColor: linha }} />
                <textarea value={d.legenda} onChange={(e) => muda("legenda", e.target.value)} rows={3} placeholder="Legenda / história" className={campo} style={{ borderColor: linha }} />
                <input value={d.promocao} onChange={(e) => muda("promocao", e.target.value)} placeholder="🎁 Promoção (opcional)" className={campo} style={{ borderColor: linha }} />
                <div className="flex flex-wrap items-center gap-2">
                  {d.foto_url && <img src={d.foto_url} alt="" className="w-16 h-16 rounded-lg object-cover border" style={{ borderColor: linha }} />}
                  <label className="font-body text-xs font-bold px-3 py-1.5 rounded-lg border cursor-pointer flex items-center gap-1" style={{ borderColor: linha, color: cor }}>
                    <Camera size={13} /> {enviando === "foto_url" ? "Enviando..." : d.foto_url ? "Trocar foto" : "Enviar foto"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => enviarMidia(e, "foto_url")} />
                  </label>
                  {d.foto_url && <button type="button" onClick={() => muda("foto_url", "")} className="font-body text-[11px]" style={{ color: "#B4462F" }}>remover foto</button>}
                  <label className="font-body text-xs font-bold px-3 py-1.5 rounded-lg border cursor-pointer" style={{ borderColor: linha, color: cor }}>
                    🎬 {enviando === "video_url" ? "Enviando..." : d.video_url ? "Trocar vídeo" : "Enviar vídeo"}
                    <input type="file" accept="video/*" className="hidden" onChange={(e) => enviarMidia(e, "video_url")} />
                  </label>
                  {d.video_url && <button type="button" onClick={() => muda("video_url", "")} className="font-body text-[11px]" style={{ color: "#B4462F" }}>remover vídeo</button>}
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={salvando || !!enviando} className="font-body text-xs font-bold px-4 py-2 rounded-lg text-white disabled:opacity-60" style={{ background: cor }}>{salvando ? "Salvando..." : "Salvar"}</button>
                  <button type="button" onClick={() => setEditando(null)} className="font-body text-xs font-bold px-3 py-2 rounded-lg border" style={{ borderColor: linha, color: "#425A70" }}>Cancelar</button>
                </div>
              </form>
            );
          }
          return (
            <div key={idx} className="rounded-xl border p-3 flex gap-3" style={{ borderColor: linha, background: "#fff" }}>
              <div className="w-14 h-14 rounded-lg shrink-0 overflow-hidden flex items-center justify-center" style={{ background: fundo }}>
                {o.foto_url ? <img src={o.foto_url} alt="" className="w-full h-full object-cover" /> : <span className="font-body text-[9px]" style={{ color: "#66768A" }}>sem foto</span>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-sm truncate" style={{ color: "#243447" }}>{o.texto}</p>
                {o.titulo && <p className="font-body text-[11px] truncate" style={{ color: "#66768A" }}>“{o.titulo}”</p>}
                <div className="flex items-center gap-2 mt-1">
                  <div className="h-1.5 flex-1 rounded-full overflow-hidden" style={{ background: fundo }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: cor }} />
                  </div>
                  <span className="font-body text-[11px] font-semibold shrink-0" style={{ color: "#425A70" }}>{o.votos || 0} · {pct}%</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <button type="button" onClick={() => placas([{ o, idx }])} title="Placa com QR Code para a vitrine" className="font-body text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: "#425A70" }}><QrCode size={11} /> Placa</button>
                  <button type="button" onClick={() => { navigator.clipboard?.writeText(linkDoComercio(eq.id, idx)); notificar(`Link do ${o.texto} copiado.`); }} title="Link direto deste comércio na votação" className="font-body text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: "#425A70" }}><Copy size={11} /> Link</button>
                  <button type="button" onClick={() => abrirEdicao(idx)} disabled={salvando} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: cor }}><Pencil size={11} /> Editar</button>
                  {confirmando === idx ? (
                    <span className="flex items-center gap-1">
                      <button type="button" onClick={() => excluir(idx)} className="font-body text-[11px] font-bold px-2 py-1 rounded-lg text-white" style={{ background: "#B4462F" }}>Sim, excluir</button>
                      <button type="button" onClick={() => setConfirmando(null)} className="font-body text-[11px] font-bold px-2 py-1 rounded-lg border" style={{ borderColor: linha, color: "#425A70" }}>Não</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => setConfirmando(idx)} disabled={salvando} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: "#B4462F" }}><Trash2 size={11} /> Excluir</button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {excluidos.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setVerExcluidos((v) => !v)} className="font-body text-[11px] font-bold" style={{ color: "#66768A" }}>
            {verExcluidos ? "▾" : "▸"} Excluídos ({excluidos.length})
          </button>
          {verExcluidos && (
            <div className="flex flex-col gap-1.5 mt-2">
              {excluidos.map(({ o, idx }) => (
                <div key={idx} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: linha, background: "#FAFAFA" }}>
                  <span className="font-body text-xs line-through" style={{ color: "#8896A6" }}>{o.texto} <span className="no-underline">· {o.votos || 0} votos guardados</span></span>
                  <button type="button" onClick={() => restaurar(idx)} disabled={salvando} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1 shrink-0" style={{ borderColor: linha, color: "#1E8E5A" }}><RotateCcw size={11} /> Restaurar</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
