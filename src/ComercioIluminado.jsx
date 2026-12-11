// =============================================================================
// COMÉRCIO ILUMINADO — inscrição dos comerciantes (link público #/iluminado)
// e a área de aprovação no Painel Admin → Enquetes.
// Banco: supabase-comercio-iluminado.sql (função inscrever_iluminado).
// A votação em si continua em #/votacao (PaginaVotacao, no App.jsx).
// =============================================================================
import React, { useEffect, useState } from "react";
import { CheckCircle2, Camera, Trash2, Vote, Trophy, CalendarDays, Sparkles, MessageCircle, Copy, Video, Pencil, Plus, X } from "lucide-react";
import { supabase, supabaseConfigurado } from "./supabaseClient";
import { ehHeic, heicParaJpeg, prepararFoto, videoTalvezIncompativel } from "./shared/imagemCompativel";
import { mensagemPedirVotos, acharComercioNaVotacao, linkWhatsApp, imprimirPlacas, linkDoComercio, generoItem, concursoPersonalizado, TEMA_CORES } from "./placaVotacao";

export const NAVY = "#0B1E4A";
export const NAVY2 = "#13306E";
export const OURO = "#E3C27A";
export const CREME = "#FBF3E0";
export const DATA_RESULTADO = "23/12/2026";
const MAX_FOTOS = 5;

export function useFonteCursiva() {
  useEffect(() => {
    if (document.getElementById("fonte-great-vibes")) return;
    const l = document.createElement("link");
    l.id = "fonte-great-vibes";
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap";
    document.head.appendChild(l);
  }, []);
}

const tituloCursivo = { fontFamily: "'Great Vibes', cursive", color: CREME, textShadow: `0 0 18px rgba(251,243,224,.55), 0 0 40px rgba(227,194,122,.35)` };

function nomeArquivo(nome) {
  return (nome || "arquivo").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9.]/g, "_").slice(-60);
}

async function enviarArquivo(original) {
  const arquivo = /^image\//i.test(original.type || "") || ehHeic(original) ? await prepararFoto(original) : original;
  const caminho = `iluminado/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${nomeArquivo(arquivo.name)}`;
  const { error } = await supabase.storage.from("uploads").upload(caminho, arquivo, { contentType: arquivo.type });
  if (error) throw new Error(/row-level|policy|Unauthorized/i.test(error.message) ? "O envio de fotos ainda não foi liberado. Avise a organização (falta rodar supabase-comercio-iluminado.sql)." : `Não consegui enviar ${arquivo.name}: ${error.message}`);
  return supabase.storage.from("uploads").getPublicUrl(caminho).data.publicUrl;
}

// Fundo azul-noite com estrelinhas e flocos — usado na inscrição e na votação
// Temas de cor dos concursos (Natal é o padrão)
export const TEMAS = {
  natal: { nome: "🎄 Natal (azul e dourado)", simbolo: "❄", icone: "🎄" },
  pascoa: { nome: "🐣 Páscoa (lilás)", simbolo: "✿", icone: "🐣" },
  maes: { nome: "💐 Dia das Mães (rosa)", simbolo: "♥", icone: "💐" },
  festa: { nome: "🎉 Festa (laranja)", simbolo: "✦", icone: "🎉" },
  neutro: { nome: "🏆 Conecta (azul)", simbolo: "✦", icone: "🏆" },
};

export function FundoNatal({ children, tema = "natal" }) {
  const cores = TEMA_CORES[tema] || TEMA_CORES.natal;
  const simbolo = (TEMAS[tema] || TEMAS.natal).simbolo;
  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: `radial-gradient(ellipse at top, ${cores[0]} 0%, ${cores[1]} 55%, ${cores[2]} 100%)` }}>
      <div aria-hidden className="absolute inset-0 pointer-events-none opacity-60" style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.35) 1px, transparent 1.5px)", backgroundSize: "46px 46px" }} />
      <div aria-hidden className="absolute top-0 inset-x-0 h-10 pointer-events-none flex justify-around" style={{ color: "rgba(255,255,255,.45)" }}>
        {Array.from({ length: 9 }).map((_, i) => <span key={i} className="text-lg" style={{ marginTop: i % 2 ? 18 : 6 }}>{simbolo}</span>)}
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

// Cabeçalho com o logo do Comércio Iluminado
// Logos da realização (Conecta Comércio + Sala do Empreendedor / Secretaria de
// Indústria e Comércio / Prefeitura de Ivatuba) — em tudo do Comércio Iluminado
export function LogosRealizacao({ compacto = false, className = "", soPrefeitura = false }) {
  return (
    <div className={`mx-auto rounded-2xl bg-white flex flex-col sm:flex-row items-center justify-center gap-x-5 gap-y-2 ${compacto ? "px-3 py-2.5 max-w-md" : "px-4 py-3 max-w-xl"} ${className}`}
      style={{ boxShadow: "0 0 0 2px rgba(227,194,122,.65), 0 8px 24px rgba(0,0,0,.25)" }}>
      <img src="/iluminado-logo-conecta.png" alt="Conecta Comércio" className={`${compacto ? "h-11 sm:h-10" : "h-14"} w-auto select-none`} />
      <span aria-hidden className="hidden sm:block w-px self-stretch" style={{ background: "#D7DEE6" }} />
      {soPrefeitura
        ? <span className="flex items-center gap-4">
            <img src="/iluminado-logo-prefeitura.png" alt="Prefeitura de Ivatuba" className={`${compacto ? "h-9 sm:h-10" : "h-12"} w-auto select-none`} />
            <span aria-hidden className="w-px self-stretch" style={{ background: "#D7DEE6" }} />
            <img src="/iluminado-logo-esportes.png" alt="Secretaria de Esportes de Ivatuba" className={`${compacto ? "h-12 sm:h-12" : "h-16"} w-auto select-none`} />
          </span>
        : <img src="/iluminado-logo-parceiros.png" alt="Sala do Empreendedor · Secretaria Municipal de Indústria e Comércio · Prefeitura de Ivatuba" className={`w-full ${compacto ? "max-w-[290px] sm:max-w-[250px]" : "max-w-[330px]"} h-auto select-none`} />}
    </div>
  );
}

export function CabecalhoNatal({ subtitulo, texto, titulo = "Comércio Iluminado", semEnfeite = false, semSelos = false, logo = null, soPrefeitura = false, tema = "natal" }) {
  useFonteCursiva();
  return (
    <header className="text-center">
      <LogosRealizacao compacto soPrefeitura={soPrefeitura} className="mb-5" />
      {logo && <img src={logo} alt={titulo} className="mx-auto w-60 md:w-72 select-none" style={{ filter: "drop-shadow(0 0 24px rgba(227,194,122,.25))" }} />}
      {!logo && !semEnfeite && <img src="/comercio-iluminado-logo.webp" alt="Comércio Iluminado" className="mx-auto w-56 md:w-64 select-none"
        style={{ WebkitMaskImage: "radial-gradient(ellipse 50% 50% at 50% 50%, #000 70%, transparent 100%)", maskImage: "radial-gradient(ellipse 50% 50% at 50% 50%, #000 70%, transparent 100%)", filter: "drop-shadow(0 0 24px rgba(227,194,122,.25))" }} />}
      {!logo && semEnfeite && <p className="text-5xl mt-2 select-none" aria-hidden>{(TEMAS[tema] || TEMAS.natal).icone}</p>}
      <h1 className="text-5xl md:text-6xl leading-[1.05] mt-1" style={tituloCursivo}>{titulo}</h1>
      {subtitulo && <p className="font-body font-extrabold uppercase text-sm md:text-base mt-4 tracking-wide" style={{ color: CREME }}>{subtitulo}</p>}
      {texto && <p className="font-body text-sm mt-2 leading-relaxed" style={{ color: "rgba(251,243,224,.82)" }}>{texto}</p>}
      {!semSelos && <div className="flex flex-wrap justify-center gap-2 mt-5">
        <span className="font-body text-xs font-bold px-3.5 py-2 rounded-full border flex items-center gap-1.5" style={{ borderColor: OURO, color: CREME }}><Trophy size={13} /> Prêmio + Troféu</span>
        <span className="font-body text-xs font-bold px-3.5 py-2 rounded-full border flex items-center gap-1.5" style={{ borderColor: OURO, color: CREME }}><CalendarDays size={13} /> Resultado dia {DATA_RESULTADO}</span>
      </div>}
    </header>
  );
}

const campo = "w-full font-body text-sm rounded-xl px-3.5 py-3 outline-none border bg-white/95 text-[#243447] placeholder:text-[#8896A6]";

// -----------------------------------------------------------------------------
// Página pública de inscrição
// -----------------------------------------------------------------------------
export function PaginaInscricaoIluminado() {
  // Votação interna: #/inscricao-<id da votação> (ex.: Sala mais bonita da Prefeitura)
  const enqueteId = (() => {
    const h = window.location.hash;
    const id = h.startsWith("#/inscricao-") ? h.replace("#/inscricao-", "").split(/[/?]/)[0] : "";
    return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  })();
  const [alvo, setAlvo] = useState(enqueteId ? undefined : null); // votação de destino (undefined = carregando)
  useEffect(() => {
    if (!enqueteId || !supabaseConfigurado) { if (enqueteId) setAlvo(false); return; }
    supabase.rpc("enquetes_publicas", { p_incluir: enqueteId }).then(({ data }) => {
      const eq = (data || []).find((x) => x.id === enqueteId);
      setAlvo(eq && eq.ativa && eq.recebe_iluminado && !(eq.encerra_em && new Date(eq.encerra_em) < new Date()) ? eq : false);
    });
  }, [enqueteId]);
  const interno = !!enqueteId; // inscrição de um concurso próprio, pelo link dele
  const ehInterna = !!(alvo && alvo.interna); // só para a equipe (ex.: Sala Iluminada)
  const tema = (alvo && alvo.tema) || "natal";
  const item = (alvo && alvo.nome_item) || (ehInterna ? "decoração" : interno ? "participante" : "comércio");
  const g = generoItem(item);
  const [dados, setDados] = useState({ nome_comercio: "", responsavel: "", whatsapp: "", endereco: "", instagram: "", titulo: "", legenda: "", promocao: "" });
  const [fotos, setFotos] = useState([]);
  const [video, setVideo] = useState(null);
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [enviado, setEnviado] = useState(null);

  useEffect(() => {
    document.title = interno ? "Inscrição no concurso" : "Inscrição · Comércio Iluminado";
    return () => { document.title = "Conecta Comércio · Ivatuba - PR"; };
  }, []);

  const mudar = (k) => (e) => setDados((v) => ({ ...v, [k]: e.target.value }));

  const [preparando, setPreparando] = useState(false);
  const escolherFotos = async (e) => {
    const lista = Array.from(e.target.files || []);
    e.target.value = "";
    if (!lista.length) return;
    setErro("");
    setPreparando(true);
    try {
      // Converte foto de iPhone (HEIC) e reduz as muito grandes já na escolha,
      // assim a prévia aparece certinha e o envio fica rápido.
      const prontas = [];
      for (const f of lista.slice(0, MAX_FOTOS)) {
        const p = await prepararFoto(f);
        if (p.size > 15 * 1024 * 1024) { setErro("Alguma foto passou de 15 MB — escolha outra."); continue; }
        if (ehHeic(p)) { setErro("Não consegui abrir uma das fotos do iPhone. Tire um print da foto ou envie outra."); continue; }
        prontas.push({ arquivo: p, url: URL.createObjectURL(p) });
      }
      setFotos((atual) => [...atual, ...prontas].slice(0, MAX_FOTOS));
    } finally {
      setPreparando(false);
    }
  };

  const escolherVideo = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) { setErro("Vídeo muito grande (máx. 50 MB). Grave mais curto."); return; }
    setVideo({ arquivo: f, url: URL.createObjectURL(f), aviso: videoTalvezIncompativel(f) });
  };

  const enviar = async (e) => {
    e.preventDefault();
    setErro("");
    if (interno && !alvo) return setErro("As inscrições desta votação estão fechadas.");
    if (dados.nome_comercio.trim().length < 2) return setErro(interno ? `Informe o nome ${g.do} ${item}.` : "Informe o nome do comércio.");
    if (dados.responsavel.trim().length < 2) return setErro("Informe o nome do responsável.");
    if (dados.whatsapp.replace(/\D/g, "").length < 10) return setErro("Informe o WhatsApp com DDD.");
    if (!fotos.length) return setErro("Envie pelo menos 1 foto da vitrine/fachada decorada.");
    if (!aceite) return setErro("Marque a autorização de divulgação para concluir.");

    if (!supabaseConfigurado) { setEnviado({ ok: true }); return; }
    setEnviando(true);
    try {
      const urls = [];
      for (let i = 0; i < fotos.length; i++) {
        setEtapa(`Enviando foto ${i + 1} de ${fotos.length}...`);
        urls.push(await enviarArquivo(fotos[i].arquivo));
      }
      let videoUrl = null;
      if (video) { setEtapa("Enviando vídeo..."); videoUrl = await enviarArquivo(video.arquivo); }
      setEtapa("Finalizando inscrição...");
      const { data, error } = await supabase.rpc("inscrever_iluminado", {
        p_nome_comercio: dados.nome_comercio, p_responsavel: dados.responsavel, p_whatsapp: dados.whatsapp,
        p_endereco: dados.endereco, p_instagram: dados.instagram, p_titulo: dados.titulo,
        p_legenda: dados.legenda, p_promocao: ehInterna ? null : dados.promocao, p_fotos: urls, p_video_url: videoUrl,
        ...(interno ? { p_enquete: enqueteId } : {}),
      });
      if (error) throw new Error(/function|schema cache/i.test(error.message) ? "As inscrições ainda não foram liberadas no sistema. Avise a organização." : error.message);
      if (!data?.ok) throw new Error(data?.erro || "Não consegui concluir a inscrição.");
      setEnviado(data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setErro(err.message || "Erro ao enviar a inscrição.");
    } finally {
      setEnviando(false);
      setEtapa("");
    }
  };

  return (
    <FundoNatal tema={tema}>
      <div className="max-w-xl mx-auto px-4 pt-10 pb-16">
        {interno ? (
          <CabecalhoNatal titulo={String(alvo?.pergunta || "Votação").split(/\s[—–-]\s/)[0]} semEnfeite semSelos soPrefeitura={ehInterna} logo={alvo?.logo_url || null} tema={tema}
            subtitulo={`Inscreva ${g.o === "a" ? "a sua" : "o seu"} ${item}!`}
            texto={alvo?.descricao || `Faça a inscrição e depois é só pedir votos ${ehInterna ? "aos colegas" : "aos amigos e clientes"}.`} />
        ) : (
          <CabecalhoNatal
            subtitulo="A magia do Natal vai tomar conta do comércio de Ivatuba!"
            texto="Se você é lojista, capriche na decoração da sua vitrine e inscreva o seu comércio. A população vai votar nas decorações mais criativas da cidade." />
        )}

        {interno && alvo === undefined ? (
          <div className="mt-8 h-40 rounded-3xl animate-pulse" style={{ background: "rgba(255,255,255,.08)" }} />
        ) : interno && alvo === false ? (
          <div className="mt-8 rounded-3xl p-6 text-center border" style={{ background: "rgba(255,255,255,.06)", borderColor: OURO }}>
            <p className="font-display font-extrabold text-lg" style={{ color: CREME }}>Inscrições fechadas</p>
            <p className="font-body text-sm mt-2" style={{ color: "rgba(251,243,224,.8)" }}>Este link de inscrição não está mais aceitando inscrições. Fale com a organização.</p>
          </div>
        ) : enviado ? (
          <div className="mt-8 rounded-3xl p-6 text-center border" style={{ background: "rgba(255,255,255,.06)", borderColor: OURO }}>
            <CheckCircle2 size={44} className="mx-auto" style={{ color: OURO }} />
            <h2 className="font-display font-extrabold text-xl mt-3" style={{ color: CREME }}>{enviado.atualizada ? "Inscrição atualizada!" : "Inscrição enviada!"}</h2>
            <p className="font-body text-sm mt-2" style={{ color: "rgba(251,243,224,.85)" }}>
              <strong>{dados.nome_comercio}</strong> {ehInterna ? "já está na votação. Compartilhe o link com os colegas e peça o voto!" : interno ? "já está na votação. Compartilhe o link e peça o voto!" : "já está na votação aberta à população. Compartilhe o link com seus clientes e peça o voto!"}
            </p>
            <a href={interno ? `#/votacao-${enqueteId}` : "#/votacao"} className="inline-flex items-center gap-2 font-body text-sm font-bold mt-5 px-5 py-3 rounded-xl" style={{ background: OURO, color: NAVY }}><Vote size={16} /> Ver na votação</a>
            <PedirVotos nome={dados.nome_comercio.trim()} enqueteId={enqueteId} interna={ehInterna} />
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-8 rounded-3xl p-5 md:p-6 border flex flex-col gap-3" style={{ background: "rgba(255,255,255,.06)", borderColor: "rgba(227,194,122,.55)", backdropFilter: "blur(6px)" }}>
            <h2 className="font-display font-extrabold text-lg flex items-center gap-2" style={{ color: CREME }}><Sparkles size={18} style={{ color: OURO }} /> Ficha de inscrição</h2>

            <input value={dados.nome_comercio} onChange={mudar("nome_comercio")} placeholder={ehInterna ? `Nome ${g.do} ${item} / setor *` : interno ? `Nome ${g.do} ${item} *` : "Nome do comércio *"} className={campo} style={{ borderColor: "transparent" }} />
            <input value={dados.responsavel} onChange={mudar("responsavel")} placeholder="Nome do responsável *" className={campo} style={{ borderColor: "transparent" }} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input value={dados.whatsapp} onChange={mudar("whatsapp")} inputMode="tel" placeholder="WhatsApp com DDD *" className={campo} style={{ borderColor: "transparent" }} />
              {!ehInterna && <input value={dados.instagram} onChange={mudar("instagram")} placeholder="Instagram (opcional)" className={campo} style={{ borderColor: "transparent" }} />}
            </div>
            <input value={dados.endereco} onChange={mudar("endereco")} placeholder={ehInterna ? "Secretaria / departamento" : interno ? "Endereço (opcional)" : "Endereço do comércio"} className={campo} style={{ borderColor: "transparent" }} />
            <input value={dados.titulo} onChange={mudar("titulo")} placeholder='Nome da decoração (ex.: "Natal Encantado")' className={campo} style={{ borderColor: "transparent" }} />
            <textarea value={dados.legenda} onChange={mudar("legenda")} rows={3} placeholder="Conte a história da decoração: quem montou, o que significa..." className={campo} style={{ borderColor: "transparent" }} />
            {!ehInterna && <input value={dados.promocao} onChange={mudar("promocao")} placeholder={tema === "natal" ? "🎁 Promoção de Natal para quem votar (opcional)" : "🎁 Promoção para quem votar (opcional)"} className={campo} style={{ borderColor: "transparent" }} />}

            <div className="mt-1">
              <p className="font-body text-sm font-bold" style={{ color: CREME }}>Fotos da vitrine/fachada decorada * <span className="font-normal text-xs" style={{ color: "rgba(251,243,224,.7)" }}>(até {MAX_FOTOS})</span></p>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2">
                {fotos.map((f, i) => (
                  <div key={f.url} className="relative aspect-square rounded-xl overflow-hidden border" style={{ borderColor: OURO }}>
                    <img src={f.url} alt="" className="w-full h-full object-cover" />
                    <button type="button" onClick={() => setFotos((a) => a.filter((_, j) => j !== i))} className="absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center" style={{ background: "rgba(0,0,0,.6)", color: "#fff" }} aria-label="Remover foto"><Trash2 size={12} /></button>
                    {i === 0 && <span className="absolute bottom-1 left-1 font-body text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ background: OURO, color: NAVY }}>capa</span>}
                  </div>
                ))}
                {fotos.length < MAX_FOTOS && (
                  <label className="aspect-square rounded-xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer gap-1" style={{ borderColor: "rgba(227,194,122,.7)", color: CREME }}>
                    <Camera size={20} />
                    <span className="font-body text-[10px] font-bold">{preparando ? "Preparando..." : "Adicionar"}</span>
                    <input type="file" accept="image/*,.heic,.heif" multiple className="hidden" onChange={escolherFotos} disabled={preparando} />
                  </label>
                )}
              </div>
            </div>

            <div>
              <label className="inline-flex items-center gap-2 font-body text-xs font-bold px-3 py-2 rounded-lg border cursor-pointer" style={{ borderColor: "rgba(227,194,122,.7)", color: CREME }}>
                <Video size={14} /> {video ? "Trocar vídeo" : "Enviar vídeo curto (opcional)"}
                <input type="file" accept="video/*" className="hidden" onChange={escolherVideo} />
              </label>
              {video && (
                <div className="mt-2 flex items-center gap-2">
                  <video src={video.url} muted playsInline className="w-24 h-16 rounded-lg object-cover" />
                  <button type="button" onClick={() => setVideo(null)} className="font-body text-xs" style={{ color: "#F3B4A6" }}>remover</button>
                </div>
              )}
              {video?.aviso && (
                <p className="font-body text-[11px] mt-2 rounded-lg px-3 py-2" style={{ background: "rgba(227,194,122,.15)", color: "rgba(251,243,224,.9)" }}>
                  Vídeo de iPhone: em alguns celulares Android e computadores ele pode não abrir. Se puder, no iPhone vá em <strong>Ajustes → Câmera → Formatos → “Mais compatível”</strong> e grave de novo. As fotos aparecem normalmente.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2 font-body text-xs mt-1" style={{ color: "rgba(251,243,224,.9)" }}>
              <input type="checkbox" className="mt-0.5" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
              <span>Autorizo a divulgação do nome do comércio, das fotos e do vídeo na votação pública e nas redes da organização.</span>
            </label>

            {erro && <p className="font-body text-sm font-semibold rounded-lg px-3 py-2" style={{ background: "rgba(180,70,47,.2)", color: "#FFD2C7" }}>{erro}</p>}

            <button type="submit" disabled={enviando || preparando} className="mt-1 font-body text-sm font-extrabold rounded-xl py-3.5 disabled:opacity-60" style={{ background: `linear-gradient(135deg, ${OURO}, #F5DFA6)`, color: NAVY, boxShadow: "0 8px 28px rgba(227,194,122,.35)" }}>
              {enviando ? etapa || "Enviando..." : "Enviar inscrição"}
            </button>
            <p className="font-body text-[11px] text-center" style={{ color: "rgba(251,243,224,.6)" }}>Seus dados de contato não aparecem na votação.</p>
          </form>
        )}

        <p className="text-center mt-8">
          <a href={interno ? `#/votacao-${enqueteId}` : "#/votacao"} className="font-body text-xs font-bold underline" style={{ color: OURO }}>{interno ? "Quer votar? Acesse a votação" : "Quer votar? Acesse a votação aberta"}</a>
        </p>
        <div className="mt-10 text-center">
          <p className="font-body text-[10px] font-bold uppercase tracking-[.2em] mb-2" style={{ color: "rgba(251,243,224,.6)" }}>Realização</p>
          <LogosRealizacao soPrefeitura={ehInterna} />
        </div>
      </div>
    </FundoNatal>
  );
}

// -----------------------------------------------------------------------------
// Painel Admin → Enquetes: inscrições recebidas
// onPorNaVotacao(opcao) recebe { texto, titulo, legenda, promocao, foto_url, video_url }
// -----------------------------------------------------------------------------
const situacao = (insc) =>
  insc.status === "recusada" ? { rotulo: "Fora da votação", bg: "#FBEAE5", cor: "#B4462F" }
  : insc.enquete_id ? { rotulo: "Na votação", bg: "#E7F6EE", cor: "#1E8E5A" }
  : { rotulo: "Sem votação aberta", bg: "#FFF6E9", cor: "#8A5A12" };

// Caixa "Peça votos aos seus clientes": mensagem pronta + WhatsApp, status,
// copiar e placa com QR Code. Usada no fim da inscrição.
function PedirVotos({ nome, enqueteId = null, interna = false }) {
  const [achado, setAchado] = useState(undefined); // undefined = procurando, null = não achou
  const [texto, setTexto] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!supabaseConfigurado) { setAchado(null); return; }
    let vivo = true;
    acharComercioNaVotacao(supabase, nome, enqueteId).then((r) => {
      if (!vivo) return;
      setAchado(r);
      const link = r?.link || `${window.location.origin}/#/votacao${enqueteId ? "-" + enqueteId : ""}`;
      setTexto(mensagemPedirVotos({ nome, link, eq: r?.eq }));
    });
    return () => { vivo = false; };
  }, [nome]);

  if (achado === undefined) return <p className="font-body text-xs mt-5" style={{ color: "rgba(251,243,224,.7)" }}>Preparando sua mensagem para pedir votos...</p>;

  const copiar = () => { navigator.clipboard?.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 2500); };
  const compartilhar = () => {
    if (navigator.share) navigator.share({ title: `Vote no ${nome}`, text: texto }).catch(() => {});
    else copiar();
  };
  const botao = "flex items-center justify-center gap-2 font-body text-sm font-bold px-4 py-3 rounded-xl";

  return (
    <div className="mt-6 text-left rounded-2xl p-4" style={{ background: "rgba(11,30,74,.55)", border: "1px solid rgba(227,194,122,.45)" }}>
      <p className="font-display font-extrabold text-base" style={{ color: OURO }}>📣 Agora peça votos {interna ? "aos colegas" : enqueteId ? "aos amigos e clientes" : "aos seus clientes"}!</p>
      <p className="font-body text-xs mt-1" style={{ color: "rgba(251,243,224,.8)" }}>A mensagem já vem com o link direto do seu comércio na votação. Dá pra mudar o texto antes de mandar.</p>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={9} className="w-full mt-3 font-body text-sm rounded-xl px-3 py-2.5 outline-none" style={{ background: "#fff", color: NAVY }} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
        <a href={linkWhatsApp(texto)} target="_blank" rel="noreferrer" className={botao} style={{ background: "#25D366", color: "#fff" }}><MessageCircle size={16} /> Mandar no WhatsApp</a>
        <button type="button" onClick={compartilhar} className={botao} style={{ background: OURO, color: NAVY }}>📲 Postar no status / redes</button>
        <button type="button" onClick={copiar} className={botao} style={{ background: "rgba(255,255,255,.12)", color: CREME }}><Copy size={15} /> {copiado ? "Copiado!" : "Copiar mensagem"}</button>
        {achado && (
          <button type="button" onClick={() => imprimirPlacas(achado.eq, [{ o: achado.eq.opcoes[achado.idx], idx: achado.idx }]).catch(() => {})} className={botao} style={{ background: "rgba(255,255,255,.12)", color: CREME }}>🖨 Placa com QR Code</button>
        )}
      </div>
      {achado && <p className="font-body text-[11px] mt-3 break-all" style={{ color: "rgba(251,243,224,.6)" }}>Seu link: {achado.link}</p>}
      <p className="font-body text-[11px] mt-2" style={{ color: "rgba(251,243,224,.6)" }}>Dica: cole a placa com QR Code na vitrine — quem passa na rua vota na hora.</p>
    </div>
  );
}

// Formulário do admin: cadastrar um comércio na votação (do zero ou puxando
// um comerciante já cadastrado no Conecta) e editar qualquer inscrição,
// inclusive as que chegaram pelo link #/iluminado. Salvou → a votação
// marcada com "Recebe as inscrições" é atualizada sozinha pelo banco.
const INSC_VAZIA = { nome_comercio: "", responsavel: "", whatsapp: "", endereco: "", instagram: "", titulo: "", legenda: "", promocao: "", fotos: [], video_url: "", empresa_id: "" };

function FormInscricaoAdmin({ inicial, empresas = [], enqueteAlvo = null, onSalvo, onCancelar, notificar, cor, linha }) {
  const [f, setF] = useState(() => ({ ...INSC_VAZIA, ...inicial, fotos: inicial?.fotos || [] }));
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState("");
  const [erro, setErro] = useState("");
  const muda = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const editando = !!inicial?.id;

  const puxarDoConecta = (id) => {
    const emp = empresas.find((x) => String(x.id) === String(id));
    if (!emp) return;
    const fotos = [emp.banner_url, ...(emp.fotos_urls || []), emp.logo_url].filter(Boolean);
    setF((x) => ({
      ...x,
      empresa_id: String(emp.id),
      nome_comercio: emp.nome || x.nome_comercio,
      responsavel: x.responsavel || emp.responsavel || emp.nome_responsavel || "",
      whatsapp: emp.whatsapp || x.whatsapp,
      endereco: [emp.endereco, emp.bairro].filter(Boolean).join(" - ") || x.endereco,
      instagram: emp.instagram || x.instagram,
      legenda: x.legenda || emp.descricao || "",
      fotos: x.fotos.length ? x.fotos : [...new Set(fotos)].slice(0, MAX_FOTOS),
    }));
  };

  const enviar = async (e, tipo) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = "";
    if (!arquivos.length) return;
    setErro("");
    setEnviando(tipo);
    try {
      if (tipo === "video") {
        if (arquivos[0].size > 50 * 1024 * 1024) throw new Error("Vídeo muito grande (máx. 50 MB).");
        const url = await enviarArquivo(arquivos[0]);
        muda("video_url", url);
      } else {
        const livres = MAX_FOTOS - f.fotos.length;
        if (livres <= 0) throw new Error(`Máximo de ${MAX_FOTOS} fotos.`);
        const urls = [];
        for (const a of arquivos.slice(0, livres)) urls.push(await enviarArquivo(a));
        setF((x) => ({ ...x, fotos: [...x.fotos, ...urls] }));
      }
    } catch (err) {
      setErro(err.message);
    } finally {
      setEnviando("");
    }
  };

  const salvar = async (e) => {
    e.preventDefault();
    setErro("");
    if (!f.nome_comercio.trim()) { setErro("Informe o nome do comércio."); return; }
    const registro = {
      nome_comercio: f.nome_comercio.trim(),
      responsavel: f.responsavel.trim() || "Cadastrado pelo admin",
      whatsapp: f.whatsapp.trim() || "-",
      endereco: f.endereco.trim() || null,
      instagram: f.instagram.trim() || null,
      titulo: f.titulo.trim() || null,
      legenda: f.legenda.trim() || null,
      promocao: f.promocao.trim() || null,
      fotos: f.fotos,
      video_url: f.video_url || null,
    };
    setSalvando(true);
    const q = editando
      ? supabase.from("iluminado_inscricoes").update(registro).eq("id", inicial.id).select().single()
      : supabase.from("iluminado_inscricoes").insert({ ...registro, status: "aprovada", ...(enqueteAlvo ? { enquete_id: enqueteAlvo } : {}) }).select().single();
    const { data, error } = await q;
    setSalvando(false);
    if (error) { setErro(/row-level|policy/i.test(error.message) ? "Sem permissão: entre como admin." : error.message); return; }
    notificar(editando ? `${data.nome_comercio} atualizado — a votação já mostra as mudanças.` : `${data.nome_comercio} cadastrado e já está na votação.`);
    onSalvo(data, editando);
  };

  const campo = "font-body text-sm border rounded-lg px-3 py-2 outline-none w-full bg-white";
  return (
    <form onSubmit={salvar} className="rounded-xl border-2 p-3 mt-3 flex flex-col gap-2" style={{ borderColor: cor, background: "#F8FBFE" }}>
      <div className="flex items-center justify-between">
        <p className="font-display font-bold text-sm" style={{ color: "#243447" }}>{editando ? `Editando: ${inicial.nome_comercio}` : "Cadastrar comércio na votação"}</p>
        <button type="button" onClick={onCancelar} aria-label="Fechar" style={{ color: "#66768A" }}><X size={16} /></button>
      </div>
      {!editando && (
        <label className="font-body text-xs font-bold" style={{ color: "#243447" }}>Puxar direto do Conecta (comerciante já cadastrado)
          <select value={f.empresa_id} onChange={(e) => puxarDoConecta(e.target.value)} className={`${campo} mt-1`} style={{ borderColor: linha }}>
            <option value="">{empresas.length ? "Escolha um comerciante..." : "Nenhum comerciante carregado"}</option>
            {empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
          <span className="block font-normal text-[11px] mt-0.5" style={{ color: "#8896A6" }}>Preenche nome, WhatsApp, endereço, Instagram e fotos. Dá pra ajustar tudo abaixo.</span>
        </label>
      )}
      <div className="grid sm:grid-cols-2 gap-2">
        <input value={f.nome_comercio} onChange={(e) => muda("nome_comercio", e.target.value)} placeholder="Nome do comércio *" className={campo} style={{ borderColor: linha }} />
        <input value={f.responsavel} onChange={(e) => muda("responsavel", e.target.value)} placeholder="Responsável" className={campo} style={{ borderColor: linha }} />
        <input value={f.whatsapp} onChange={(e) => muda("whatsapp", e.target.value)} placeholder="WhatsApp" className={campo} style={{ borderColor: linha }} />
        <input value={f.instagram || ""} onChange={(e) => muda("instagram", e.target.value)} placeholder="Instagram" className={campo} style={{ borderColor: linha }} />
      </div>
      <input value={f.endereco || ""} onChange={(e) => muda("endereco", e.target.value)} placeholder="Endereço" className={campo} style={{ borderColor: linha }} />
      <input value={f.titulo || ""} onChange={(e) => muda("titulo", e.target.value)} placeholder='Título da decoração (ex.: "Natal Encantado")' className={campo} style={{ borderColor: linha }} />
      <textarea value={f.legenda || ""} onChange={(e) => muda("legenda", e.target.value)} rows={3} placeholder="Legenda / história da decoração" className={campo} style={{ borderColor: linha }} />
      <input value={f.promocao || ""} onChange={(e) => muda("promocao", e.target.value)} placeholder="🎁 Promoção de Natal (opcional)" className={campo} style={{ borderColor: linha }} />
      <div className="flex gap-1.5 flex-wrap">
        {f.fotos.map((u, i) => (
          <div key={u} className="relative">
            <img src={u} alt="" className="w-16 h-16 rounded-lg object-cover border" style={{ borderColor: linha }} />
            {i === 0 && <span className="absolute bottom-0.5 left-0.5 font-body text-[9px] font-bold px-1 rounded text-white" style={{ background: cor }}>capa</span>}
            <button type="button" onClick={() => muda("fotos", f.fotos.filter((x) => x !== u))} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border flex items-center justify-center" style={{ borderColor: linha, color: "#B4462F" }} aria-label="Remover foto"><X size={11} /></button>
          </div>
        ))}
        {f.fotos.length < MAX_FOTOS && (
          <label className="w-16 h-16 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer font-body text-[10px] font-bold" style={{ borderColor: linha, color: cor }}>
            <Camera size={15} />{enviando === "foto" ? "..." : "foto"}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => enviar(e, "foto")} />
          </label>
        )}
        <label className="w-16 h-16 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer font-body text-[10px] font-bold" style={{ borderColor: f.video_url ? cor : linha, color: cor }}>
          <Video size={15} />{enviando === "video" ? "..." : f.video_url ? "trocar" : "vídeo"}
          <input type="file" accept="video/*" className="hidden" onChange={(e) => enviar(e, "video")} />
        </label>
        {f.video_url && <button type="button" onClick={() => muda("video_url", "")} className="font-body text-[11px] self-center" style={{ color: "#B4462F" }}>remover vídeo</button>}
      </div>
      {erro && <p className="font-body text-xs" style={{ color: "#B4462F" }}>{erro}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={salvando || !!enviando} className="font-body text-xs font-bold px-4 py-2 rounded-lg text-white disabled:opacity-60" style={{ background: cor }}>{salvando ? "Salvando..." : editando ? "Salvar alterações" : "Cadastrar e pôr na votação"}</button>
        <button type="button" onClick={onCancelar} className="font-body text-xs font-bold px-3 py-2 rounded-lg border" style={{ borderColor: linha, color: "#425A70" }}>Cancelar</button>
      </div>
    </form>
  );
}

export function AdminInscricoesIluminado({ onPorNaVotacao, votacoes = [], empresas = [], notificar = () => {}, cor = "#165D99", linha = "#E1E8EF" }) {
  const [lista, setLista] = useState(null);
  const internas = votacoes.filter((v) => concursoPersonalizado(v)); // concursos com link de inscrição próprio
  const [daVotacao, setDaVotacao] = useState("todas"); // "todas" | "publica" | id de votação interna
  const idsInternas = new Set(internas.map((v) => v.id));
  const nomeVotacao = (id) => String(votacoes.find((v) => v.id === id)?.pergunta || "").split(/\s[—–-]\s/)[0];
  const alvoCadastro = idsInternas.has(daVotacao) ? daVotacao : null;
  const [formAberto, setFormAberto] = useState(null); // null | "novo" | inscrição em edição
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("todas");
  const link = `${window.location.origin}/#/iluminado`;
  const linkVoto = `${window.location.origin}/#/votacao`;

  const carregar = () => {
    if (!supabaseConfigurado) { setLista([]); return; }
    supabase.from("iluminado_inscricoes").select("*").order("criado_em", { ascending: false }).then(({ data, error }) => {
      if (error) { setErro(/relation|schema cache|does not exist/i.test(error.message) ? "Falta rodar o arquivo supabase-comercio-iluminado.sql no Supabase (SQL Editor)." : error.message); setLista([]); return; }
      setErro("");
      setLista(data || []);
    });
  };
  useEffect(carregar, []);

  const mudarStatus = async (insc, status) => {
    const { error } = await supabase.from("iluminado_inscricoes").update({ status }).eq("id", insc.id);
    if (error) { notificar(error.message, "erro"); return; }
    setLista((l) => l.map((x) => (x.id === insc.id ? { ...x, status } : x)));
    notificar(status === "recusada" ? `${insc.nome_comercio} saiu da votação.` : `${insc.nome_comercio} está na votação.`);
  };

  const excluir = async (insc) => {
    if (!window.confirm(`Excluir a inscrição de ${insc.nome_comercio}?`)) return;
    const { error } = await supabase.from("iluminado_inscricoes").delete().eq("id", insc.id);
    if (error) { notificar(error.message, "erro"); return; }
    setLista((l) => l.filter((x) => x.id !== insc.id));
  };

  const porNaVotacao = async (insc) => {
    onPorNaVotacao?.({
      texto: insc.nome_comercio,
      titulo: insc.titulo || "",
      legenda: insc.legenda || "",
      promocao: insc.promocao || "",
      foto_url: (insc.fotos || [])[0] || "",
      video_url: insc.video_url || "",
    });
  };

  // Fotos de iPhone (HEIC) já enviadas: converte para JPEG e troca na inscrição
  // (a votação é atualizada sozinha pelo banco).
  const [corrigindoHeic, setCorrigindoHeic] = useState("");
  const comHeic = (lista || []).filter((x) => (x.fotos || []).some(ehHeic));
  const corrigirHeic = async () => {
    let feitas = 0;
    try {
      for (const insc of comHeic) {
        const novas = [];
        for (const u of insc.fotos || []) {
          if (!ehHeic(u)) { novas.push(u); continue; }
          setCorrigindoHeic(`${insc.nome_comercio}...`);
          const resp = await fetch(u);
          if (!resp.ok) throw new Error(`Não consegui baixar uma foto de ${insc.nome_comercio}.`);
          const jpeg = await heicParaJpeg(await resp.blob(), u.split("/").pop());
          novas.push(await enviarArquivo(jpeg));
          feitas++;
        }
        const { error } = await supabase.from("iluminado_inscricoes").update({ fotos: novas }).eq("id", insc.id);
        if (error) throw error;
        setLista((l) => l.map((x) => (x.id === insc.id ? { ...x, fotos: novas } : x)));
      }
      notificar(`${feitas} ${feitas === 1 ? "foto corrigida" : "fotos corrigidas"}. Já aparecem na votação.`);
    } catch (err) {
      notificar(err.message || "Não consegui converter as fotos.", "erro");
    } finally {
      setCorrigindoHeic("");
    }
  };

  // Abre o WhatsApp do comerciante com o link dele na votação + mensagem pronta
  const mandarLinkAoComerciante = async (insc) => {
    const janela = window.open("", "_blank"); // abre já no clique (evita bloqueio de pop-up)
    try {
      let eq = null, idx = -1;
      if (insc.enquete_id) {
        const { data } = await supabase.from("enquetes").select("*").eq("id", insc.enquete_id).single();
        if (data) { eq = data; idx = (data.opcoes || []).findIndex((o) => o.inscricao_id === insc.id); }
      }
      const link = eq && idx >= 0 ? linkDoComercio(eq.id, idx) : `${window.location.origin}/#/votacao`;
      const pedido = mensagemPedirVotos({ nome: insc.nome_comercio, link, eq });
      const texto = `Olá, ${String(insc.responsavel || "").split(" ")[0] || "tudo bem"}! 🎄\nA inscrição do *${insc.nome_comercio}* ${concursoPersonalizado(eq) ? ` na votação ${String(eq.pergunta || "").split(/\s[—–-]\s/)[0]}` : " no Comércio Iluminado"} está confirmada ✅\n\nSeu link direto na votação: ${link}\n\nAbaixo vai uma mensagem pronta pra você mandar ${eq?.interna ? "aos colegas" : "aos seus clientes"} e postar no status:\n\n----------\n${pedido}`;
      const url = linkWhatsApp(texto, insc.whatsapp);
      if (janela) janela.location.href = url; else window.location.href = url;
    } catch (err) {
      janela?.close();
      notificar(err.message || "Não consegui montar a mensagem.", "erro");
    }
  };

  const copiar = (t, msg) => { navigator.clipboard?.writeText(t); notificar(msg); };
  const daVotacaoOk = (x) => daVotacao === "todas" || (daVotacao === "publica" ? !idsInternas.has(x.enquete_id) : x.enquete_id === daVotacao);
  const visiveis = (lista || []).filter((x) => daVotacaoOk(x) && (filtro === "todas" || (filtro === "na" ? x.status !== "recusada" : x.status === filtro)));
  const contagem = (s) => (lista || []).filter((x) => x.status === s).length;

  return (
    <div className="rounded-2xl border p-4 mb-6 max-w-2xl" style={{ borderColor: linha }}>
      <p className="font-display font-bold text-sm" style={{ color: "#243447" }}>✨ Links de inscrição e votação</p>
      {internas.length > 0 && <p className="font-body text-[11px] mt-0.5" style={{ color: "#66768A" }}>🔒 = votação interna (só quem recebe o link entra, não aparece no site) · 🏆 = concurso com inscrição própria.</p>}
      <div className="grid sm:grid-cols-2 gap-2 mt-3">
        {[["Inscrição dos comerciantes", link, "#/iluminado"], ["Votação aberta ao público", linkVoto, "#/votacao"],
          ...internas.flatMap((v) => [
            [`${v.interna ? "🔒" : "🏆"} Inscrição — ${nomeVotacao(v.id)}`, `${window.location.origin}/#/inscricao-${v.id}`, `#/inscricao-${v.id}`],
            [`${v.interna ? "🔒" : "🏆"} Votação — ${nomeVotacao(v.id)}`, `${window.location.origin}/#/votacao-${v.id}`, `#/votacao-${v.id}`],
          ])].map(([rot, url, href]) => (
          <div key={rot} className="rounded-xl border p-3" style={{ borderColor: linha, background: "#F4F7FA" }}>
            <p className="font-body text-xs font-bold" style={{ color: "#243447" }}>{rot}</p>
            <p className="font-body text-[11px] break-all mt-0.5" style={{ color: cor }}>{url}</p>
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={() => copiar(url, "Link copiado.")} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border bg-white flex items-center gap-1" style={{ borderColor: linha, color: "#425A70" }}><Copy size={11} /> Copiar</button>
              <a href={href} target="_blank" rel="noreferrer" className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg text-white" style={{ background: cor }}>Abrir</a>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 mt-5 flex-wrap">
        <p className="font-display font-bold text-sm" style={{ color: "#243447" }}>Inscrições recebidas ({(lista || []).length})</p>
        <div className="flex gap-1">
          {[["todas", "Todas"], ["na", `Na votação ${(lista || []).filter((x) => x.status !== "recusada").length}`], ["recusada", `Fora ${contagem("recusada")}`]].map(([id, rot]) => (
            <button key={id} type="button" onClick={() => setFiltro(id)} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-full border" style={{ borderColor: filtro === id ? cor : linha, color: filtro === id ? cor : "#66768A", background: filtro === id ? "#EAF3FA" : "#fff" }}>{rot}</button>
          ))}
          <button type="button" onClick={carregar} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-full border" style={{ borderColor: linha, color: "#66768A" }}>Atualizar</button>
        </div>
      </div>

      {internas.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {[["todas", "Todas as votações"], ["publica", "Comércio Iluminado"], ...internas.map((v) => [v.id, `${v.interna ? "🔒" : "🏆"} ${nomeVotacao(v.id)}`])].map(([id, rot]) => (
            <button key={id} type="button" onClick={() => setDaVotacao(id)} className="font-body text-[11px] font-bold px-2.5 py-1 rounded-full border" style={{ borderColor: daVotacao === id ? cor : linha, color: daVotacao === id ? cor : "#66768A", background: daVotacao === id ? "#EAF3FA" : "#fff" }}>{rot}</button>
          ))}
        </div>
      )}
      {formAberto === null ? (
        <button type="button" onClick={() => setFormAberto("novo")} className="mt-3 font-body text-xs font-bold px-3 py-2 rounded-lg text-white flex items-center gap-1.5" style={{ background: cor }}>
          <Plus size={13} /> {alvoCadastro ? `Cadastrar em “${nomeVotacao(alvoCadastro)}”` : "Cadastrar comércio (do Conecta ou novo)"}
        </button>
      ) : formAberto === "novo" && (
        <FormInscricaoAdmin key="novo" inicial={null} empresas={alvoCadastro ? [] : empresas} enqueteAlvo={alvoCadastro} notificar={notificar} cor={cor} linha={linha}
          onCancelar={() => setFormAberto(null)}
          onSalvo={(d) => { setLista((l) => [d, ...(l || [])]); setFormAberto(null); }} />
      )}

      {comHeic.length > 0 && (
        <div className="rounded-xl border p-3 mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2" style={{ borderColor: "#E8A23D", background: "#FFF6E5" }}>
          <p className="font-body text-xs" style={{ color: "#5A3A12" }}>
            <strong>{comHeic.length} {comHeic.length === 1 ? "inscrição tem" : "inscrições têm"} foto de iPhone (HEIC)</strong>, que não aparece no navegador. Clique para converter em JPG.
          </p>
          <button type="button" onClick={corrigirHeic} disabled={!!corrigindoHeic} className="font-body text-[11px] font-bold px-3 py-1.5 rounded-lg text-white shrink-0 disabled:opacity-60" style={{ background: "#C27A12" }}>
            {corrigindoHeic ? `Convertendo ${corrigindoHeic}` : "Corrigir fotos"}
          </button>
        </div>
      )}
      {erro && <p className="font-body text-xs mt-3" style={{ color: "#B4462F" }}>{erro}</p>}
      {lista === null && <p className="font-body text-xs mt-3" style={{ color: "#66768A" }}>Carregando...</p>}
      {lista && !erro && visiveis.length === 0 && <p className="font-body text-xs mt-3" style={{ color: "#66768A" }}>Nenhuma inscrição {filtro === "todas" ? "ainda" : "nesse filtro"}. Divulgue o link de inscrição.</p>}

      <div className="flex flex-col gap-3 mt-3">
        {visiveis.map((insc) => {
          const st = situacao(insc);
          const zap = (insc.whatsapp || "").replace(/\D/g, "");
          if (formAberto && formAberto !== "novo" && formAberto.id === insc.id) {
            return (
              <FormInscricaoAdmin key={insc.id} inicial={insc} empresas={empresas} notificar={notificar} cor={cor} linha={linha}
                onCancelar={() => setFormAberto(null)}
                onSalvo={(d) => { setLista((l) => l.map((x) => (x.id === d.id ? d : x))); setFormAberto(null); }} />
            );
          }
          return (
            <div key={insc.id} className="rounded-xl border p-3" style={{ borderColor: linha }}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm" style={{ color: "#243447" }}>{insc.nome_comercio}</p>
                  {idsInternas.has(insc.enquete_id) && <p className="font-body text-[10px] font-bold" style={{ color: "#8A5A12" }}>{votacoes.find((v) => v.id === insc.enquete_id)?.interna ? "🔒" : "🏆"} {nomeVotacao(insc.enquete_id)}</p>}
                  <p className="font-body text-[11px]" style={{ color: "#66768A" }}>
                    {insc.responsavel} · {insc.whatsapp}{insc.endereco ? ` · ${insc.endereco}` : ""} · {new Date(insc.criado_em).toLocaleDateString("pt-BR")}
                  </p>
                  {insc.titulo && <p className="font-body text-xs font-semibold mt-1" style={{ color: "#243447" }}>“{insc.titulo}”</p>}
                  {insc.legenda && <p className="font-body text-xs mt-0.5" style={{ color: "#425A70" }}>{insc.legenda}</p>}
                  {insc.promocao && <p className="font-body text-xs mt-0.5" style={{ color: "#8A5A12" }}>🎁 {insc.promocao}</p>}
                </div>
                <span className="font-body text-[10px] font-bold px-2 py-1 rounded-full shrink-0" style={{ background: st.bg, color: st.cor }}>{st.rotulo}</span>
              </div>
              <div className="flex gap-1.5 mt-2 overflow-x-auto">
                {(insc.fotos || []).map((u) => (
                  <a key={u} href={u} target="_blank" rel="noreferrer" className="shrink-0"><img src={u} alt="" loading="lazy" className="w-20 h-20 rounded-lg object-cover border" style={{ borderColor: linha }} /></a>
                ))}
                {insc.video_url && <a href={insc.video_url} target="_blank" rel="noreferrer" className="shrink-0 w-20 h-20 rounded-lg border flex flex-col items-center justify-center font-body text-[10px] font-bold" style={{ borderColor: linha, color: cor }}><Video size={16} /> vídeo</a>}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {insc.status === "recusada"
                  ? <button type="button" onClick={() => mudarStatus(insc, "aprovada")} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border" style={{ borderColor: "#1E8E5A", color: "#1E8E5A" }}>Voltar para a votação</button>
                  : <button type="button" onClick={() => mudarStatus(insc, "recusada")} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border" style={{ borderColor: linha, color: "#B4462F" }}>Tirar da votação</button>}
                {!insc.enquete_id && insc.status !== "recusada" && <button type="button" onClick={() => porNaVotacao(insc)} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg text-white flex items-center gap-1" style={{ background: cor }}><Vote size={12} /> Pôr no formulário</button>}
                <button type="button" onClick={() => setFormAberto(insc)} className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: cor }}><Pencil size={12} /> Editar</button>
                {zap.length >= 10 && insc.status !== "recusada" && (
                  <button type="button" onClick={() => mandarLinkAoComerciante(insc)} title="Manda pro comerciante o link dele e a mensagem pronta para pedir votos" className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg text-white flex items-center gap-1" style={{ background: "#1E8E5A" }}><MessageCircle size={12} /> Mandar link de votos</button>
                )}
                {zap.length >= 10 && <a href={`https://wa.me/${zap.length <= 11 ? "55" + zap : zap}`} target="_blank" rel="noreferrer" className="font-body text-[11px] font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1" style={{ borderColor: linha, color: "#1E8E5A" }}><MessageCircle size={12} /> WhatsApp</a>}
                <button type="button" onClick={() => excluir(insc)} className="font-body text-[11px] px-2 py-1.5" style={{ color: "#B4462F" }} aria-label="Excluir"><Trash2 size={13} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="font-body text-[11px] mt-3" style={{ color: "#8896A6" }}>Cada inscrição — pelo link ou cadastrada aqui pelo admin — entra sozinha na votação marcada com “✨ Recebe as inscrições do Comércio Iluminado”. Editou aqui, a votação atualiza na hora. “Tirar da votação” esconde o comércio na hora (os votos dele ficam guardados).</p>
    </div>
  );
}
