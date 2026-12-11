// Fotos de iPhone vêm em HEIC/HEIF, que o navegador não mostra.
// Converte para JPEG antes de enviar (a biblioteca só é baixada quando precisa).
export const ehHeic = (arquivoOuUrl) => {
  if (!arquivoOuUrl) return false;
  if (typeof arquivoOuUrl === "string") return /\.(heic|heif)(\?|$)/i.test(arquivoOuUrl);
  return /image\/hei[cf]/i.test(arquivoOuUrl.type || "") || /\.(heic|heif)$/i.test(arquivoOuUrl.name || "");
};

export async function heicParaJpeg(blob, nome = "foto") {
  const { default: heic2any } = await import("heic2any");
  const saida = await heic2any({ blob, toType: "image/jpeg", quality: 0.86 });
  const jpeg = Array.isArray(saida) ? saida[0] : saida;
  return new File([jpeg], String(nome).replace(/\.(heic|heif)$/i, "") + ".jpg", { type: "image/jpeg" });
}

export async function imagemCompativel(arquivo) {
  if (!ehHeic(arquivo)) return arquivo;
  try {
    return await heicParaJpeg(arquivo, arquivo.name);
  } catch (_) {
    return arquivo; // se não der pra converter, envia como veio
  }
}

// Prepara a foto para o site: HEIC → JPG e foto muito grande é reduzida
// (no máx. 1920 px no lado maior), pra subir rápido e abrir em qualquer celular.
export async function prepararFoto(arquivo) {
  let f = await imagemCompativel(arquivo);
  if (!/^image\/(jpeg|png|webp)$/i.test(f.type || "") || f.size < 1.2 * 1024 * 1024) return f;
  try {
    const bmp = await createImageBitmap(f);
    const escala = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    if (escala === 1 && f.size < 3 * 1024 * 1024) return f;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * escala);
    c.height = Math.round(bmp.height * escala);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.86));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], String(f.name || "foto").replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch (_) {
    return f;
  }
}

// Vídeo de iPhone (.mov / HEVC) muitas vezes não toca no Android e no PC.
export const videoTalvezIncompativel = (arquivo) =>
  /quicktime|hevc/i.test(arquivo?.type || "") || /\.(mov|hevc)$/i.test(arquivo?.name || "");
