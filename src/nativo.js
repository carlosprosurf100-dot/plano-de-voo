"use strict";
/* O Plano de Voo dentro do app Android. Fora do app (PC, navegador) nada daqui roda.

   Quem manda no login, no app, e o lado Android (Plano.token): assim a pagina e o conferidor de
   fundo nao giram a chave de acesso um contra o outro. A pagina so pede o token quando precisa.

   Daqui a pagina conta ao Android, a cada mudanca (juntando 2 s), quais lembretes armar, quantos
   itens sao para hoje (widget) e quando o timer acaba. E recebe dele os atalhos (widget, botao da
   barra, atalhos do icone) e o "Compartilhar -> Plano de Voo". */

const MAX_ALARMES = 200;  // o Android recusa app com alarmes demais; os 200 mais proximos bastam
const DISPENSA_AJUSTES = "pv:ajustes-dispensado";

/* ---------- funcoes puras (testadas) ---------- */
function msDoQuando(quando) {
  if (!quando) return -1;
  const s = String(quando), t = s.length >= 16 ? s.slice(0, 16) : s.slice(0, 10) + "T09:00";  // so a data: vale 9h
  const ms = new Date(t).getTime();  // sem fuso no texto = hora do celular
  return isNaN(ms) ? -1 : ms;
}
function planejarLembretes(itens, agoraMs) {
  return [...itens].filter(i => i && !i.feitoEm && ATIVAS.includes(i.lista))
    .map(i => ({ id: String(i.id), titulo: String(i.titulo || "Lembrete").slice(0, 120), quando: msDoQuando(i.quando) }))
    .filter(l => l.quando > agoraMs)
    .sort((a, b) => a.quando - b.quando)
    .slice(0, MAX_ALARMES);
}

/* A sessao que o banco usa quando a pagina roda no app: tudo passa pelo Android. */
function sessaoNativa(P, cfg) {
  const pronto = cfg ? Promise.resolve(P.configurar(cfg)).catch(() => {}) : Promise.resolve();
  return {
    async obter() {
      await pronto;
      const s = await P.sessao();
      return s && s.entrou ? { usuario: s.usuario, email: s.email || "" } : null;
    },
    async enviarCodigo(email) { await pronto; await P.enviarCodigo({ email }); },
    async confirmarCodigo(email, codigo) { await pronto; await P.entrar({ email, codigo }); },
    async sair() { await P.sair(); },
    /* sem token, o pedido FALHA (vira "sem conexao") em vez de ir sem login e voltar vazio */
    async token() {
      await pronto;
      const r = await P.token();
      if (!r || !r.token) throw new Error("sem sessão no celular");
      return r.token;
    },
  };
}

/* ---------- o app ---------- */
function pluginDoApp() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Plano ? c.Plugins.Plano : null;
}
const Nativo = { P: null, App: null, espera: null, ultimo: "", link: null, compartilhado: null, estado: null };

function ligarNativo() {
  const P = pluginDoApp(); if (!P) return;
  Nativo.P = P; Nativo.App = window.Capacitor.Plugins.App || null;
  document.documentElement.classList.add("no-app");
  if (Nativo.App) {
    Nativo.App.addListener("appUrlOpen", ev => { Nativo.link = ev && ev.url; tentarPendentes(); });
    Nativo.App.getLaunchUrl().then(r => { if (r && r.url) { Nativo.link = r.url; tentarPendentes(); } }).catch(() => {});
  }
  P.addListener("compartilhado", d => { Nativo.compartilhado = d; tentarPendentes(); });
  P.pegarCompartilhado().then(d => { if (d && (d.texto || (d.imagens || []).length)) { Nativo.compartilhado = d; tentarPendentes(); } }).catch(() => {});
  lerEstado();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lerEstado(); });
}
async function lerEstado() {
  try { Nativo.estado = await Nativo.P.estado(); } catch (e) { Nativo.estado = null; }
  desenhar();
}

/* Chamado a cada desenho da tela. */
function avisarAndroid() {
  if (!Nativo.P) return;
  tentarPendentes();
  if (!PV.pronto) return;
  clearTimeout(Nativo.espera);
  Nativo.espera = setTimeout(enviarAoAndroid, 2000);
}
function enviarAoAndroid() {
  if (!PV.pronto) return;
  const lembretes = planejarLembretes(PV.itens.values(), Date.now());
  const paraHojeN = paraHoje().filter(i => !i.feitoEm).length;
  const t = PV.cfg.timer, timer = t && t.fim > Date.now() ? { quando: t.fim, titulo: String(t.titulo || "") } : { quando: 0, titulo: "" };
  const marca = JSON.stringify([lembretes, paraHojeN, timer]);
  if (marca === Nativo.ultimo) return;
  Nativo.ultimo = marca;
  Nativo.P.agendar({ lembretes, paraHoje: paraHojeN }).catch(() => { Nativo.ultimo = ""; });
  Nativo.P.timer(timer).catch(() => { Nativo.ultimo = ""; });
}

/* Links e compartilhados esperam a conta abrir; sem conta, avisa e descarta. */
function tentarPendentes() {
  if (!Nativo.link && !Nativo.compartilhado) return;
  if (PV.precisaEntrar) {
    if (Nativo.compartilhado) brinde("Entre na sua conta primeiro; depois compartilhe de novo.");
    Nativo.link = null; Nativo.compartilhado = null; return;
  }
  if (!PV.pronto) return;
  const link = Nativo.link, comp = Nativo.compartilhado;
  Nativo.link = null; Nativo.compartilhado = null;
  if (link) abrirLinkDoApp(link);
  if (comp) receberCompartilhado(comp);
}
function abrirLinkDoApp(url) {
  const m = /^planodevoo:\/\/([a-z]+)\/?(?:\?(.*))?$/i.exec(String(url || ""));
  if (!m) return;
  const rota = m[1].toLowerCase(), tipo = new URLSearchParams(m[2] || "").get("tipo");
  if (rota === "hoje") { if (folhaAtual) fecharFolha(); navegar("hoje"); return; }
  if (rota === "captura") abrirCaptura(TIPOS.some(([k]) => k === tipo) ? tipo : "entrada");
}
function receberCompartilhado(d) {
  const imagens = Array.isArray(d.imagens) ? d.imagens : [];
  abrirCaptura("entrada");
  C.texto = String(d.texto || "").trim();
  redesenharFolha();
  for (const img of imagens) {
    try {
      const bin = atob(img.base64), bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      anexar(new Blob([bytes], { type: img.tipo || "image/png" }));
    } catch (e) { brinde("Uma das imagens não abriu."); }
  }
  const fora = [];
  if (d.grandes) fora.push(`${d.grandes} ${d.grandes === 1 ? "imagem passou" : "imagens passaram"} de 15 MB`);
  if (d.excedentes) fora.push(`só as 5 primeiras imagens entram (${d.excedentes} ficaram de fora)`);
  if (fora.length) setTimeout(() => brinde("Atenção: " + fora.join("; ") + "."), 2500);
}

/* ---------- ajustes do celular: sem eles o lembrete nao toca com o app fechado ---------- */
function blocoAjustesDoCelular() {
  const e = Nativo.estado;
  if (!Nativo.P || !e || PV.precisaEntrar) return "";
  const falta = [];
  if (!e.notificacoes) falta.push(["Permitir avisos", "nativo-notificacoes", "", "sem isso nenhum lembrete aparece"]);
  if (!e.alarmesExatos) falta.push(["Permitir alarmes na hora certa", "nativo-ajuste", "alarmes", "sem isso o aviso pode atrasar alguns minutos"]);
  if (!e.bateriaLivre) falta.push(["Tirar a economia de bateria", "nativo-ajuste", "bateria", "sem isso o celular pode calar o app quando está bloqueado"]);
  if (!falta.length) return "";
  let dispensado = 0; try { dispensado = Number(localStorage.getItem(DISPENSA_AJUSTES) || 0); } catch (x) { dispensado = 0; }
  if (e.notificacoes && Date.now() - dispensado < 7 * 86400000) return "";  // avisos sao essenciais: esses nunca somem
  const samsung = /samsung/i.test(e.fabricante || "") ? `<p class="sub">No Samsung, confira também: Configurações &gt; Aplicativos &gt; Plano de Voo &gt; Bateria &gt; <b>Sem restrições</b>.</p>` : "";
  return `<div class="aviso" style="flex-direction:column;align-items:stretch;gap:8px"><span style="display:flex;justify-content:space-between;align-items:center"><b>Para os lembretes tocarem com o app fechado</b>${ajuda("celular")}</span>
    ${falta.map(([rot, acao, qual, porque]) => `<span style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="sub" style="margin:0">${porque}</span><button class="bt" data-acao="${acao}" data-qual="${qual}">${rot}</button></span>`).join("")}
    ${samsung}${e.notificacoes ? '<span style="text-align:right"><button class="bt" data-acao="nativo-dispensar">Agora não</button></span>' : ""}</div>`;
}
const ACOES_NATIVAS = {
  async "nativo-notificacoes"() { try { Nativo.estado = await Nativo.P.pedirNotificacoes(); } catch (e) { /* recusou */ } desenhar(); },
  "nativo-ajuste"(d) { Nativo.P.abrirAjuste({ qual: d.qual }).catch(() => brinde("Não consegui abrir os ajustes do celular.")); },
  "nativo-dispensar"() { try { localStorage.setItem(DISPENSA_AJUSTES, String(Date.now())); } catch (e) { /* sem armazenamento */ } desenhar(); },
};
