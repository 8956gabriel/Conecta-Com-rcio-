// Placa para imprimir e colar na vitrine: "Vote nesta vitrine" + QR Code que
// abre direto aquele comércio na votação (#/votacao-<id>/<posição>).
import QRCode from "qrcode";

// Cores de fundo por tema (igual às páginas)
export const TEMA_CORES = {
  natal: ["#13306E", "#0B1E4A", "#081536"],
  pascoa: ["#6B4A9E", "#4B2E78", "#2F1B4F"],
  maes: ["#A83A6E", "#7A2350", "#521636"],
  festa: ["#C2552E", "#8A3218", "#561D0D"],
  neutro: ["#1D6FB5", "#165D99", "#0E3150"],
};

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Gênero da palavra do participante (sala, vitrine, prato...) para os textos
const FEMININOS = ["vitrine", "homenagem", "árvore", "arvore", "fachada", "loja", "mesa", "decoração", "decoracao", "foto", "receita", "equipe", "escola", "turma", "rua", "casa", "sala", "repartição", "secretaria"];
export function generoItem(item) {
  const p = String(item || "").trim().toLowerCase().split(/\s+/)[0];
  const fem = FEMININOS.includes(p) || /(a|ção|são|dade|gem)$/.test(p);
  return fem ? { este: "esta", neste: "nesta", do: "da", o: "a" } : { este: "este", neste: "neste", do: "do", o: "o" };
}
export const concursoPersonalizado = (eq) => !!(eq && (eq.interna || eq.logo_url || (eq.tema && eq.tema !== "natal")));

export const linkDoComercio = (eqId, idx) => `${window.location.origin}/#/votacao-${eqId}/${idx}`;

export async function imprimirPlacas(eq, itens) {
  // Abre a janela já no clique (senão o navegador bloqueia o pop-up)
  const janela = window.open("", "_blank");
  if (!janela) throw new Error("O navegador bloqueou a janela. Libere pop-ups para este site e tente de novo.");
  janela.document.write("<p style='font-family:sans-serif;padding:24px'>Gerando placas...</p>");
  const origem = window.location.origin;
  const cores = TEMA_CORES[eq.tema] || TEMA_CORES.natal;
  const paginas = await Promise.all(itens.map(async ({ o, idx }) => {
    const url = linkDoComercio(eq.id, idx);
    const qr = await QRCode.toDataURL(url, { width: 900, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0B1E4A", light: "#FFFFFF" } });
    return `
      <section class="placa" style="background: radial-gradient(ellipse at top, ${cores[0]} 0%, ${cores[1]} 60%, ${cores[2]} 100%);">
        ${eq.logo_url ? `<img class="logo" src="${/^https?:/.test(eq.logo_url) ? eq.logo_url : origem + eq.logo_url}" alt="" />` : concursoPersonalizado(eq) ? `<p class="titulo-int">${esc(String(eq.pergunta || "").split(/\s[—–-]\s/)[0])}</p>` : `<img class="logo" src="${origem}/comercio-iluminado-logo.webp" alt="Comércio Iluminado" />`}
        <p class="chamada">${concursoPersonalizado(eq) ? `VOTE ${generoItem(eq.nome_item || "decoração").neste.toUpperCase()} ${esc(String(eq.nome_item || "decoração").toUpperCase())}!` : "VOTE NESTA VITRINE!"}</p>
        <h1>${esc(o.texto)}</h1>
        ${o.titulo ? `<p class="titulo">“${esc(o.titulo)}”</p>` : ""}
        <div class="qr"><img src="${qr}" alt="QR Code" /></div>
        <ol>
          <li>Aponte a câmera do celular para o código</li>
          <li>Toque em <b>${concursoPersonalizado(eq) ? `Escolher ${generoItem(eq.nome_item || "decoração").este} ${esc(eq.nome_item || "decoração")}` : "Escolher este comércio"}</b></li>
          <li>Confirme o seu voto — sem cadastro, 1 voto por celular</li>
        </ol>
        ${eq.encerra_em ? `<p class="prazo">Votação até ${new Date(eq.encerra_em).toLocaleDateString("pt-BR")}</p>` : ""}
        <div class="logos"><img src="${origem}/iluminado-logo-conecta.png" alt="Conecta Comércio" class="lc" /><span></span>${eq.interna ? `<img src="${origem}/iluminado-logo-prefeitura.png" alt="Prefeitura de Ivatuba" class="lpf" /><span></span><img src="${origem}/iluminado-logo-esportes.png" alt="Secretaria de Esportes de Ivatuba" class="lesp" />` : `<img src="${origem}/iluminado-logo-parceiros.png" alt="Sala do Empreendedor · Prefeitura de Ivatuba" class="lp" />`}</div>
        <p class="rodape">Conecta Comércio · ${esc(origem.replace(/^https?:\/\//, ""))}<br/>Desenvolvedor: Gabriel Oliveira</p>
      </section>`;
  }));
  janela.document.open();
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap" />
<title>Placas — ${esc(eq.pergunta)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, Arial, sans-serif; background: #ddd; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .placa { width: 210mm; height: 297mm; margin: 0 auto 8mm; padding: 14mm 16mm; text-align: center; color: #FBF3E0;
    background: radial-gradient(ellipse at top, #13306E 0%, #0B1E4A 60%, #081536 100%); display: flex; flex-direction: column; align-items: center;
    page-break-after: always; break-after: page; border: 3mm solid #E3C27A; }
  .logo { width: 62mm; }
  .titulo-int { margin: 8mm 0 2mm; font-family: 'Great Vibes', cursive; font-size: 40pt; line-height: 1.1; color: #FBF3E0; text-shadow: 0 0 6mm rgba(227,194,122,.4); }
  .chamada { margin: 4mm 0 0; font-weight: 900; letter-spacing: .08em; font-size: 15pt; color: #E3C27A; }
  h1 { margin: 3mm 0 0; font-size: 32pt; line-height: 1.1; color: #FBF3E0; }
  .titulo { margin: 2mm 0 0; font-size: 14pt; font-style: italic; color: rgba(251,243,224,.85); }
  .qr { margin: 5mm 0 4mm; background: #fff; padding: 6mm; border-radius: 6mm; box-shadow: 0 0 0 2mm #E3C27A; }
  .qr img { width: 84mm; height: 84mm; display: block; }
  ol { text-align: left; font-size: 13pt; line-height: 1.6; margin: 0; padding-left: 7mm; }
  .prazo { margin: 3mm 0 5mm; font-weight: 800; color: #E3C27A; font-size: 13pt; }
  .logos { margin-top: auto; background: #fff; border-radius: 4mm; padding: 3mm 5mm; display: flex; align-items: center; justify-content: center; gap: 5mm; box-shadow: 0 0 0 1mm #E3C27A; }
  .logos span { width: .3mm; align-self: stretch; background: #D7DEE6; }
  .logos .lc { height: 17mm; } .logos .lp { height: 11mm; } .logos .lpf { height: 13mm; } .logos .lesp { height: 18mm; }
  .rodape { margin-top: 3mm; font-size: 9pt; color: rgba(251,243,224,.65); }
  .barra { position: sticky; top: 0; background: #0B1E4A; color: #fff; padding: 10px; text-align: center; font-size: 14px; }
  .barra button { font-size: 14px; font-weight: 700; padding: 8px 16px; border-radius: 8px; border: 0; background: #E3C27A; color: #0B1E4A; cursor: pointer; }
  @media print { body { background: #fff; } .placa { margin: 0; } .barra { display: none; } }
</style></head><body>
<div class="barra">${itens.length} ${itens.length === 1 ? "placa" : "placas"} · tamanho A4 &nbsp; <button onclick="window.print()">🖨 Imprimir / salvar em PDF</button></div>
${paginas.join("")}
<script>
  Promise.all([...document.images].map(function (i) { return i.complete ? 0 : new Promise(function (r) { i.onload = i.onerror = r; }); }))
    .then(function () { setTimeout(function () { window.print(); }, 300); });
</script>
</body></html>`);
  janela.document.close();
}

// -----------------------------------------------------------------------------
// "Pedir votos": mensagem pronta para o comerciante mandar no WhatsApp/status
// -----------------------------------------------------------------------------
const quandoAbre = (eq) => {
  if (!eq?.inicia_em || new Date(eq.inicia_em) <= new Date()) return "";
  if (new Date(eq.inicia_em).getUTCFullYear() >= 2100) return "\n🏁 A votação abre em breve — guarde este link!";
  const d = new Date(eq.inicia_em);
  return `\n🏁 A votação abre dia ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} — guarde este link!`;
};

export function mensagemPedirVotos({ nome, link, eq }) {
  const votacao = String(eq?.pergunta || "Comércio Iluminado").split(/\s[—–-]\s/)[0];
  const ate = eq?.encerra_em ? `\n🗓️ Vale até ${new Date(eq.encerra_em).toLocaleDateString("pt-BR")}.` : "";
  if (concursoPersonalizado(eq)) {
    const item = eq.nome_item || "participante";
    const g = generoItem(item);
    const icone = { natal: "🎄✨", pascoa: "🐣🌸", maes: "💐❤️", festa: "🎉🔥", neutro: "🏆✨" }[eq.tema || "natal"] || "🏆";
    const capricho = (eq.tema || "natal") === "natal" ? "Capricharam na decoração de Natal e o seu voto faz toda a diferença 💛" : "Estamos concorrendo e o seu voto faz toda a diferença 💛";
    return `${icone} *${nome}* está participando da votação *${votacao}*!

${capricho}

👉 Vote aqui: ${link}

É rapidinho: abra o link, toque em *Escolher ${g.este} ${item}* e confirme. Sem cadastro, 1 voto por celular.${quandoAbre(eq)}${ate}

Obrigado! 🙏`;
  }
  return `🎄✨ O *${nome}* está participando do *${votacao}*!

Nossa decoração de Natal está concorrendo à vitrine mais bonita da cidade e o seu voto faz toda a diferença 💛

👉 Vote aqui: ${link}

É rapidinho: abra o link, toque em *Escolher este comércio* e confirme. Sem cadastro, 1 voto por celular.${quandoAbre(eq)}${ate}

Obrigado pelo carinho! 🙏`;
}

// Acha o comércio na votação pública pelo nome (logo depois da inscrição)
export async function acharComercioNaVotacao(supabase, nome, enqueteId = null) {
  const { data, error } = enqueteId ? await supabase.rpc("enquetes_publicas", { p_incluir: enqueteId }) : await supabase.rpc("enquetes_publicas");
  if (error || !data) return null;
  const alvo = String(nome || "").trim().toLowerCase();
  for (const eq of data) {
    if (!eq.ativa || (enqueteId && eq.id !== enqueteId)) continue;
    const idx = (eq.opcoes || []).findIndex((o) => !o.oculta && String(o.texto || "").trim().toLowerCase() === alvo);
    if (idx >= 0) return { eq, idx, link: linkDoComercio(eq.id, idx) };
  }
  return null;
}

export const linkWhatsApp = (texto, numero = "") => {
  const n = String(numero).replace(/\D/g, "");
  const dest = n ? (n.length <= 11 ? "55" + n : n) : "";
  return `https://wa.me/${dest}?text=${encodeURIComponent(texto)}`;
};
