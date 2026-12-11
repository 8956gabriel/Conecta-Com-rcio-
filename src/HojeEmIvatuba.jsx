// =============================================================================
// HOJE EM IVATUBA (#/hoje) — tudo do dia numa página só:
// tempo, farmácia de plantão, eventos de hoje e da semana, quem está aberto
// agora, promoções válidas, vagas novas, notícias e votações abertas.
// Banco: farmacia_plantao (supabase-hoje-plantao.sql) + tabelas que já existem.
// O tempo vem do Open-Meteo (gratuito, sem chave).
// =============================================================================
import React, { useEffect, useState } from "react";
import { supabase, supabaseConfigurado } from "./supabaseClient";
import { OfertasRelampagoVitrine } from "./OfertasRelampago.jsx";

const AZUL = "var(--cor-principal, #165D99)";
const TINTA = "#243447";
const LINHA = "#E1E8EF";
const CINZA = "#66768A";
const LAT = -23.6189;
const LNG = -52.2211;

const pad = (n) => String(n).padStart(2, "0");
const isoHoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const somaDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dataCurta = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
const zap = (n, texto = "") => {
  const d = String(n || "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? "55" + d : d}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
};

// Códigos de tempo do Open-Meteo (WMO)
function descreverTempo(c) {
  if (c === 0) return ["☀️", "Céu limpo"];
  if (c <= 2) return ["🌤️", "Poucas nuvens"];
  if (c === 3) return ["☁️", "Nublado"];
  if (c === 45 || c === 48) return ["🌫️", "Neblina"];
  if (c >= 51 && c <= 57) return ["🌦️", "Garoa"];
  if (c >= 61 && c <= 67) return ["🌧️", "Chuva"];
  if (c >= 80 && c <= 82) return ["🌧️", "Pancadas de chuva"];
  if (c >= 95) return ["⛈️", "Tempestade"];
  return ["🌡️", "Tempo"];
}

function Bloco({ titulo, icone, children, vazio, link }) {
  return (
    <section className="rounded-2xl border bg-white p-4" style={{ borderColor: LINHA }}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-display font-extrabold text-base" style={{ color: TINTA }}>{icone} {titulo}</h2>
        {link && <a href={link.href} className="font-body text-xs font-bold" style={{ color: AZUL }}>{link.rotulo} →</a>}
      </div>
      {children || <p className="font-body text-sm" style={{ color: CINZA }}>{vazio}</p>}
    </section>
  );
}

export default function HojeEmIvatuba({ estaAberta = () => null, nomeCidade = "Ivatuba" }) {
  const hoje = isoHoje();
  const [tempo, setTempo] = useState(null);
  const [plantao, setPlantao] = useState(undefined);
  const [eventos, setEventos] = useState(null);
  const [abertos, setAbertos] = useState(null);
  const [promocoes, setPromocoes] = useState(null);
  const [vagas, setVagas] = useState(null);
  const [noticias, setNoticias] = useState(null);
  const [votacoes, setVotacoes] = useState(null);
  const [agora, setAgora] = useState(new Date());
  const [verTodosAbertos, setVerTodosAbertos] = useState(false);

  useEffect(() => {
    document.title = `Hoje em ${nomeCidade} — Conecta Comércio`;
    const t = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LNG}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=America%2FSao_Paulo&forecast_days=1`)
      .then((r) => r.json()).then((d) => setTempo({
        agora: Math.round(d.current?.temperature_2m), codigo: d.current?.weather_code,
        max: Math.round(d.daily?.temperature_2m_max?.[0]), min: Math.round(d.daily?.temperature_2m_min?.[0]), chuva: d.daily?.precipitation_probability_max?.[0],
      })).catch(() => setTempo(false));

    if (!supabaseConfigurado) {
      [setPlantao, setEventos, setAbertos, setPromocoes, setVagas, setNoticias, setVotacoes].forEach((f) => f([]));
      return;
    }
    const semana = somaDias(hoje, 7);
    supabase.from("farmacia_plantao").select("*").lte("data_inicio", hoje).gte("data_fim", hoje).order("data_inicio").then(({ data, error }) => setPlantao(error ? null : data || []));
    supabase.from("eventos_calendario").select("*").lte("data_inicio", semana).order("data_inicio").then(({ data }) => {
      setEventos((data || []).filter((e) => (e.data_fim || e.data_inicio) >= hoje));
    });
    supabase.from("empresas").select("id, nome, categoria, whatsapp, horario_funcionamento, logo_url").eq("status", "aprovada").order("nome").then(({ data }) => setAbertos(data || []));
    supabase.from("promocoes").select("*, produtos(nome, preco, empresas(nome, whatsapp))").eq("ativa", true).then(({ data }) => {
      setPromocoes((data || []).filter((p) => (!p.data_inicio || p.data_inicio <= hoje) && (!p.valida_ate || p.valida_ate >= hoje)));
    });
    const seteDiasAtras = new Date(Date.now() - 7 * 86400000).toISOString();
    supabase.from("vagas").select("*, empresas(nome, whatsapp)").eq("status", "aberta").gte("criado_em", seteDiasAtras).order("criado_em", { ascending: false }).limit(6).then(({ data }) => setVagas(data || []));
    supabase.from("noticias").select("id, titulo, imagem_url, link_url, publicada_em").order("publicada_em", { ascending: false }).limit(3).then(({ data }) => setNoticias(data || []));
    supabase.rpc("enquetes_publicas").then(({ data }) => {
      setVotacoes((data || []).filter((x) => x.ativa && !(x.encerra_em && new Date(x.encerra_em) < new Date()) && (x.opcoes || []).some((o) => !o.oculta)));
    });
  }, []);

  const listaAbertos = (abertos || []).filter((e) => estaAberta(e.horario_funcionamento) === true);
  const eventosHoje = (eventos || []).filter((e) => e.data_inicio <= hoje);
  const eventosSemana = (eventos || []).filter((e) => e.data_inicio > hoje);
  const [iconeTempo, textoTempo] = tempo ? descreverTempo(tempo.codigo) : ["", ""];
  const dataBruta = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const dataExtenso = dataBruta.charAt(0).toUpperCase() + dataBruta.slice(1);

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 pt-6 pb-16">
      {/* Cabeçalho do dia */}
      <div className="rounded-3xl p-5 md:p-6 text-white relative overflow-hidden" style={{ background: "linear-gradient(135deg, var(--cor-principal-profunda, #0E3150), var(--cor-principal, #165D99))" }}>
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full opacity-20" style={{ background: "#fff", filter: "blur(40px)" }} />
        <p className="font-body text-xs font-bold uppercase tracking-[.2em] text-white/70">Hoje em {nomeCidade}</p>
        <h1 className="font-display text-2xl md:text-3xl font-extrabold mt-1">{dataExtenso}</h1>
        <p className="font-body text-sm text-white/80 mt-0.5">{pad(agora.getHours())}:{pad(agora.getMinutes())} · {listaAbertos.length ? `${listaAbertos.length} ${listaAbertos.length === 1 ? "comércio aberto" : "comércios abertos"} agora` : "veja o que está acontecendo na cidade"}</p>
        {tempo && (
          <div className="mt-4 inline-flex items-center gap-3 rounded-2xl px-4 py-2.5" style={{ background: "rgba(255,255,255,.14)" }}>
            <span className="text-4xl leading-none">{iconeTempo}</span>
            <div>
              <p className="font-display font-extrabold text-2xl leading-none">{tempo.agora}°C</p>
              <p className="font-body text-xs text-white/85 mt-1">{textoTempo} · máx {tempo.max}° mín {tempo.min}°{tempo.chuva != null ? ` · chuva ${tempo.chuva}%` : ""}</p>
            </div>
          </div>
        )}
      </div>

      <div className="mt-5"><OfertasRelampagoVitrine compacto /></div>

      <div className="grid md:grid-cols-2 gap-4 mt-5">
        {/* Farmácia de plantão */}
        <Bloco titulo="Farmácia de plantão" icone="💊" vazio={plantao === undefined ? "Carregando..." : "Nenhum plantão informado para hoje. Ligue antes de ir."}>
          {plantao && plantao.length > 0 && (
            <div className="flex flex-col gap-2">
              {plantao.map((p) => (
                <div key={p.id} className="rounded-xl p-3" style={{ background: "#EAF7EF" }}>
                  <p className="font-display font-bold text-sm" style={{ color: TINTA }}>{p.farmacia}</p>
                  {p.endereco && <p className="font-body text-xs mt-0.5" style={{ color: "#425A70" }}>{p.endereco}</p>}
                  <p className="font-body text-[11px] mt-0.5" style={{ color: CINZA }}>Plantão {p.data_inicio === p.data_fim ? `em ${dataCurta(p.data_inicio)}` : `de ${dataCurta(p.data_inicio)} a ${dataCurta(p.data_fim)}`}</p>
                  {p.telefone && (
                    <div className="flex gap-2 mt-2">
                      <a href={`tel:${p.telefone.replace(/\D/g, "")}`} className="font-body text-xs font-bold px-3 py-1.5 rounded-lg text-white" style={{ background: "#1E8E5A" }}>📞 Ligar</a>
                      {zap(p.telefone) && <a href={zap(p.telefone)} target="_blank" rel="noreferrer" className="font-body text-xs font-bold px-3 py-1.5 rounded-lg border" style={{ borderColor: "#1E8E5A", color: "#1E8E5A" }}>WhatsApp</a>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Bloco>

        {/* Eventos */}
        <Bloco titulo="Acontece hoje" icone="📅" link={{ href: "#/", rotulo: "Calendário" }}
          vazio={eventos === null ? "Carregando..." : eventosSemana.length ? "Nada marcado para hoje — veja abaixo o que vem na semana." : "Nenhum evento marcado para hoje."}>
          {(eventosHoje.length > 0 || eventosSemana.length > 0) && (
            <div className="flex flex-col gap-2">
              {eventosHoje.map((e) => (
                <div key={e.id} className="rounded-xl p-3" style={{ background: "#FFF6E5" }}>
                  <p className="font-body text-[10px] font-extrabold uppercase tracking-wide" style={{ color: "#B4462F" }}>Hoje</p>
                  <p className="font-display font-bold text-sm" style={{ color: TINTA }}>{e.titulo}</p>
                  {e.local && <p className="font-body text-xs" style={{ color: "#425A70" }}>📍 {e.local}</p>}
                </div>
              ))}
              {eventosSemana.length > 0 && <p className="font-body text-xs font-bold mt-1" style={{ color: CINZA }}>Nos próximos dias</p>}
              {eventosSemana.slice(0, 4).map((e) => (
                <div key={e.id} className="flex items-start gap-2 font-body text-sm" style={{ color: TINTA }}>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 capitalize" style={{ background: "#EAF3FA", color: AZUL }}>{dataCurta(e.data_inicio)}</span>
                  <span>{e.titulo}{e.local ? <span style={{ color: CINZA }}> · {e.local}</span> : null}</span>
                </div>
              ))}
            </div>
          )}
        </Bloco>
      </div>

      {/* Abertos agora */}
      <div className="mt-4">
        <Bloco titulo="Aberto agora" icone="🟢" link={{ href: "#/", rotulo: "Todas as empresas" }}
          vazio={abertos === null ? "Carregando..." : "Nenhum comércio com horário cadastrado está aberto neste momento."}>
          {listaAbertos.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                {(verTodosAbertos ? listaAbertos : listaAbertos.slice(0, 18)).map((e) => {
                  const link = zap(e.whatsapp, `Olá! Vi a ${e.nome} no Conecta Comércio.`);
                  const Tag = link ? "a" : "span";
                  return (
                    <Tag key={e.id} {...(link ? { href: link, target: "_blank", rel: "noreferrer" } : {})}
                      className="flex items-center gap-2 rounded-full border pl-1 pr-3 py-1 bg-white" style={{ borderColor: LINHA }}>
                      <span className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center shrink-0" style={{ background: "#EAF3FA" }}>
                        {e.logo_url ? <img src={e.logo_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <span className="text-[11px] font-bold" style={{ color: AZUL }}>{e.nome.slice(0, 1)}</span>}
                      </span>
                      <span className="font-body text-xs font-semibold" style={{ color: TINTA }}>{e.nome}</span>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#25A85B" }} />
                    </Tag>
                  );
                })}
              </div>
              {listaAbertos.length > 18 && !verTodosAbertos && (
                <button type="button" onClick={() => setVerTodosAbertos(true)} className="font-body text-xs font-bold mt-3" style={{ color: AZUL }}>Ver todos os {listaAbertos.length} abertos</button>
              )}
              <p className="font-body text-[11px] mt-3" style={{ color: CINZA }}>Pelo horário cadastrado por cada comércio. Toque para chamar no WhatsApp.</p>
            </>
          )}
        </Bloco>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mt-4">
        {/* Promoções */}
        <Bloco titulo="Promoções valendo hoje" icone="🏷️" vazio={promocoes === null ? "Carregando..." : "Nenhuma promoção ativa hoje."}>
          {promocoes && promocoes.length > 0 && (
            <div className="flex flex-col gap-2">
              {promocoes.slice(0, 6).map((p) => {
                const emp = p.produtos?.empresas;
                const preco = Number(p.produtos?.preco || 0);
                const link = zap(emp?.whatsapp, `Olá! Vi a promoção de ${p.nome || p.produtos?.nome} no Conecta Comércio.`);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border p-3" style={{ borderColor: LINHA }}>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm truncate" style={{ color: TINTA }}>{p.nome || p.produtos?.nome || "Promoção"}</p>
                      <p className="font-body text-xs truncate" style={{ color: CINZA }}>{emp?.nome || "Comércio local"}{p.valida_ate ? ` · até ${dataCurta(p.valida_ate)}` : ""}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-display font-extrabold text-sm" style={{ color: "#B4462F" }}>-{Number(p.desconto_percentual)}%</p>
                      {preco > 0 && <p className="font-body text-[11px]" style={{ color: CINZA }}>R$ {(preco * (1 - Number(p.desconto_percentual) / 100)).toFixed(2).replace(".", ",")}</p>}
                      {link && <a href={link} target="_blank" rel="noreferrer" className="font-body text-[11px] font-bold" style={{ color: "#1E8E5A" }}>Chamar</a>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Bloco>

        {/* Vagas */}
        <Bloco titulo="Vagas novas da semana" icone="💼" link={{ href: "#/", rotulo: "Todas as vagas" }} vazio={vagas === null ? "Carregando..." : "Nenhuma vaga nova nos últimos 7 dias."}>
          {vagas && vagas.length > 0 && (
            <div className="flex flex-col gap-2">
              {vagas.map((v) => {
                const link = zap(v.empresas?.whatsapp, `Olá! Tenho interesse na vaga de ${v.cargo} que vi no Conecta Comércio.`);
                return (
                  <div key={v.id} className="flex items-center justify-between gap-2 rounded-xl border p-3" style={{ borderColor: LINHA }}>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-sm" style={{ color: TINTA }}>{v.cargo}</p>
                      <p className="font-body text-xs" style={{ color: CINZA }}>{v.empresas?.nome || "Empresa local"}{v.salario ? ` · ${v.salario}` : ""}</p>
                    </div>
                    {link && <a href={link} target="_blank" rel="noreferrer" className="font-body text-xs font-bold px-3 py-1.5 rounded-lg text-white shrink-0" style={{ background: AZUL }}>Candidatar</a>}
                  </div>
                );
              })}
            </div>
          )}
        </Bloco>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mt-4">
        {/* Votações */}
        <Bloco titulo="Votações abertas" icone="🗳️" vazio={votacoes === null ? "Carregando..." : "Nenhuma votação aberta agora."}>
          {votacoes && votacoes.length > 0 && (
            <div className="flex flex-col gap-2">
              {votacoes.map((v) => (
                <a key={v.id} href={`#/votacao-${v.id}`} className="rounded-xl p-3 block" style={{ background: "#0B1E4A", color: "#FBF3E0" }}>
                  <p className="font-display font-bold text-sm">{String(v.pergunta).split(/\s[—–-]\s/)[0]}</p>
                  <p className="font-body text-xs mt-0.5" style={{ color: "#E3C27A" }}>{v.inicia_em && new Date(v.inicia_em) > new Date() ? "Em breve · conheça os participantes" : "Votação aberta · toque para votar"}</p>
                </a>
              ))}
            </div>
          )}
        </Bloco>

        {/* Notícias */}
        <Bloco titulo="Últimas notícias" icone="📰" vazio={noticias === null ? "Carregando..." : "Nenhuma notícia publicada."}>
          {noticias && noticias.length > 0 && (
            <div className="flex flex-col gap-2">
              {noticias.map((n) => {
                const Tag = n.link_url ? "a" : "div";
                return (
                  <Tag key={n.id} {...(n.link_url ? { href: n.link_url, target: "_blank", rel: "noreferrer" } : {})} className="flex items-center gap-3 rounded-xl border p-2" style={{ borderColor: LINHA }}>
                    {n.imagem_url && <img src={n.imagem_url} alt="" loading="lazy" className="w-14 h-14 rounded-lg object-cover shrink-0" />}
                    <div className="min-w-0">
                      <p className="font-body text-sm font-semibold leading-snug" style={{ color: TINTA }}>{n.titulo}</p>
                      <p className="font-body text-[11px]" style={{ color: CINZA }}>{new Date(n.publicada_em).toLocaleDateString("pt-BR")}</p>
                    </div>
                  </Tag>
                );
              })}
            </div>
          )}
        </Bloco>
      </div>

      <p className="font-body text-[11px] text-center mt-8" style={{ color: CINZA }}>Previsão do tempo: Open-Meteo · Conecta Comércio · Desenvolvedor: Gabriel Oliveira</p>
    </div>
  );
}

// Painel Admin: cadastro da farmácia de plantão
export function AdminPlantao({ notificar = () => {}, cor = "#165D99", linha = LINHA }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const vazio = { farmacia: "", telefone: "", endereco: "", data_inicio: isoHoje(), data_fim: isoHoje() };
  const [f, setF] = useState(vazio);
  const [salvando, setSalvando] = useState(false);

  const carregar = () => {
    if (!supabaseConfigurado) { setLista([]); return; }
    supabase.from("farmacia_plantao").select("*").gte("data_fim", somaDias(isoHoje(), -7)).order("data_inicio").then(({ data, error }) => {
      if (error) { setErro(/relation|schema cache|does not exist/i.test(error.message) ? "Falta rodar o arquivo supabase-hoje-plantao.sql no Supabase (SQL Editor)." : error.message); setLista([]); return; }
      setErro(""); setLista(data || []);
    });
  };
  useEffect(carregar, []);

  const salvar = async (e) => {
    e.preventDefault();
    if (!f.farmacia.trim()) { notificar("Informe o nome da farmácia.", "erro"); return; }
    if (f.data_fim < f.data_inicio) { notificar("A data final não pode ser antes da inicial.", "erro"); return; }
    setSalvando(true);
    const { data, error } = await supabase.from("farmacia_plantao").insert({ ...f, farmacia: f.farmacia.trim(), telefone: f.telefone.trim() || null, endereco: f.endereco.trim() || null }).select().single();
    setSalvando(false);
    if (error) { notificar(error.message, "erro"); return; }
    setLista((l) => [...(l || []), data].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)));
    setF({ ...vazio, data_inicio: somaDias(f.data_fim, 1), data_fim: somaDias(f.data_fim, 1) });
    notificar("Plantão cadastrado. Já aparece em Hoje em Ivatuba.");
  };
  const remover = async (id) => {
    const { error } = await supabase.from("farmacia_plantao").delete().eq("id", id);
    if (error) { notificar(error.message, "erro"); return; }
    setLista((l) => l.filter((x) => x.id !== id));
  };

  const campo = "font-body text-sm border rounded-lg px-3 py-2 outline-none bg-white";
  const hoje = isoHoje();
  return (
    <div className="rounded-2xl border p-4 mb-6 max-w-2xl" style={{ borderColor: linha }}>
      <p className="font-display font-bold text-sm" style={{ color: TINTA }}>💊 Farmácia de plantão</p>
      <p className="font-body text-[11px] mt-0.5" style={{ color: CINZA }}>Aparece na página <a href="#/hoje" target="_blank" rel="noreferrer" className="font-bold underline" style={{ color: cor }}>Hoje em Ivatuba</a> nos dias do plantão.</p>
      <form onSubmit={salvar} className="grid sm:grid-cols-2 gap-2 mt-3">
        <input value={f.farmacia} onChange={(e) => setF((v) => ({ ...v, farmacia: e.target.value }))} placeholder="Farmácia *" className={campo} style={{ borderColor: linha }} />
        <input value={f.telefone} onChange={(e) => setF((v) => ({ ...v, telefone: e.target.value }))} placeholder="Telefone / WhatsApp" className={campo} style={{ borderColor: linha }} />
        <input value={f.endereco} onChange={(e) => setF((v) => ({ ...v, endereco: e.target.value }))} placeholder="Endereço" className={`${campo} sm:col-span-2`} style={{ borderColor: linha }} />
        <label className="font-body text-xs" style={{ color: "#425A70" }}>De<input type="date" value={f.data_inicio} onChange={(e) => setF((v) => ({ ...v, data_inicio: e.target.value, data_fim: v.data_fim < e.target.value ? e.target.value : v.data_fim }))} className={`${campo} w-full mt-1`} style={{ borderColor: linha }} /></label>
        <label className="font-body text-xs" style={{ color: "#425A70" }}>Até<input type="date" value={f.data_fim} onChange={(e) => setF((v) => ({ ...v, data_fim: e.target.value }))} className={`${campo} w-full mt-1`} style={{ borderColor: linha }} /></label>
        <button type="submit" disabled={salvando} className="sm:col-span-2 font-body text-sm font-bold text-white rounded-lg py-2 disabled:opacity-60" style={{ background: cor }}>{salvando ? "Salvando..." : "Cadastrar plantão"}</button>
      </form>
      {erro && <p className="font-body text-xs mt-3" style={{ color: "#B4462F" }}>{erro}</p>}
      <div className="flex flex-col gap-1.5 mt-3">
        {(lista || []).map((p) => {
          const agoraNele = p.data_inicio <= hoje && p.data_fim >= hoje;
          return (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: agoraNele ? "#1E8E5A" : linha, background: agoraNele ? "#EAF7EF" : "#fff" }}>
              <span className="font-body text-xs" style={{ color: TINTA }}><strong>{p.farmacia}</strong> · {p.data_inicio === p.data_fim ? dataCurta(p.data_inicio) : `${dataCurta(p.data_inicio)} a ${dataCurta(p.data_fim)}`}{agoraNele ? " · de plantão hoje" : ""}</span>
              <button type="button" onClick={() => remover(p.id)} className="font-body text-[11px] font-bold" style={{ color: "#B4462F" }}>excluir</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
