"use strict";
/* O recado de cada gravacao: de onde veio (app ou site), de qual aparelho e, se ligado, de qual lugar.
   Vai como cabecalho do pedido (x-pv-origem, x-pv-aparelho, x-pv-lugar, ver nuvem.js) e o banco o
   anota no historico.

   Regras:
   - o recado sai NA HORA, com o que ja se sabe: salvar nunca espera a posicao;
   - a posicao e pedida por fora, no maximo uma vez por minuto e nunca duas ao mesmo tempo, e so vale
     ate 15 min; fica guardada no aparelho (pv:lugar) para a proxima abertura;
   - ela e pedida na gravacao e tambem de antemao, ao abrir e ao voltar para a pagina (aquecerLugar),
     mas o primeiro aviso de permissao vem sempre na primeira gravacao, nunca ao abrir;
   - o aparelho que negou nao e mais perguntado sozinho: so o ligar do Registro tenta de novo
     (pedirPosicao(true)). A permissao e pedida pelo sistema uma vez so;
   - cfg["registro.lugar"] === false desliga o lugar (nem manda, nem pede); qualquer outro valor liga;
   - o aparelho e um id de 8 letras criado uma vez por instalacao (pv:aparelho). No app, vale o id do
     Android, entregue pela sessao (nativo.js). */

const CHAVE_APARELHO = "pv:aparelho", CHAVE_LUGAR = "pv:lugar";
const LUGAR_VALE = 15 * 60000, LUGAR_INTERVALO = 60000;
const OPCOES_DO_LUGAR = { enableHighAccuracy: false, maximumAge: 300000, timeout: 20000 };
const APARELHO_VALIDO = /^[0-9a-z]{4,40}$/;
const Lugar = { aparelho: "", pos: null, pedindo: false, pedidoEm: 0, negado: false };
let posicaoNoAr = null;  // o pedido em andamento: quem pede de novo espera o mesmo

function lerDoAparelho(k) {
  try { return typeof localStorage !== "undefined" && localStorage ? localStorage.getItem(k) : null; } catch (e) { return null; }
}
function gravarNoAparelho(k, v) {
  try { if (typeof localStorage !== "undefined" && localStorage) localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: vale so nesta pagina */ }
}

function origemDaPagina() { return pluginDoApp() ? "app" : "site"; }

function idDoAparelho() {
  if (Lugar.aparelho) return Lugar.aparelho;
  const guardado = lerDoAparelho(CHAVE_APARELHO);
  if (typeof guardado === "string" && APARELHO_VALIDO.test(guardado)) return (Lugar.aparelho = guardado);
  let id = "";
  while (id.length < 8) id += Math.random().toString(36).slice(2);
  Lugar.aparelho = id.slice(0, 8);
  gravarNoAparelho(CHAVE_APARELHO, Lugar.aparelho);
  return Lugar.aparelho;
}
/* O id que o Android guardou (prefs pv_nuvem, chave aparelho): no app, ele vale para a pagina tambem. */
function guardarAparelho(id) {
  if (typeof id !== "string" || !APARELHO_VALIDO.test(id)) return;
  Lugar.aparelho = id;
  gravarNoAparelho(CHAVE_APARELHO, id);
}

function lugarLigado() { return !(PV.cfg && PV.cfg["registro.lugar"] === false); }

const numeroFinito = v => typeof v === "number" && isFinite(v);
function posicaoGuardada() {
  try {
    const p = JSON.parse(lerDoAparelho(CHAVE_LUGAR) || "null");
    return p && [p.lat, p.lon, p.precisao, p.em].every(numeroFinito) ? { lat: p.lat, lon: p.lon, precisao: p.precisao, em: p.em } : null;
  } catch (e) { return null; }
}

/* Pede a posicao sem segurar ninguem. Sempre se resolve (nunca rejeita). forcar: o "ligar" do Registro,
   que ignora o minuto de espera e tenta de novo no aparelho que negou, mas nunca abre um segundo pedido
   com um no ar. */
function pedirPosicao(forcar) {
  try {
    if (Lugar.pedindo) return posicaoNoAr || Promise.resolve();
    if (!lugarLigado() || (!forcar && (Lugar.negado || Math.abs(agora() - Lugar.pedidoEm) < LUGAR_INTERVALO))) return Promise.resolve();
    const geo = typeof navigator !== "undefined" && navigator ? navigator.geolocation : null;
    if (!geo || typeof geo.getCurrentPosition !== "function") return Promise.resolve();
    let fim, acabou = false, vigia = null;
    const promessa = new Promise(ok => { fim = ok; });
    const terminar = () => {
      if (acabou) return;
      acabou = true;
      if (vigia !== null && typeof clearTimeout === "function") clearTimeout(vigia);
      Lugar.pedindo = false;
      if (posicaoNoAr === promessa) posicaoNoAr = null;
      fim();
    };
    const chegou = p => {
      try {
        const c = p && p.coords;
        if (c && numeroFinito(c.latitude) && numeroFinito(c.longitude)) {
          Lugar.pos = { lat: c.latitude, lon: c.longitude, precisao: numeroFinito(c.accuracy) ? c.accuracy : 0, em: agora() };
          Lugar.negado = false;
          gravarNoAparelho(CHAVE_LUGAR, JSON.stringify(Lugar.pos));
        }
      } catch (e) { /* posicao estranha: fica a que havia */ }
      terminar();
    };
    const falhou = e => { if (e && e.code === 1) Lugar.negado = true; terminar(); };
    Lugar.pedindo = true;
    Lugar.pedidoEm = agora();
    posicaoNoAr = promessa;
    /* o timeout das opcoes so conta depois da permissao: um aviso de permissao esquecido (ou um WebView
       que nunca o mostra) prenderia a trava para sempre */
    if (typeof setTimeout === "function") {
      vigia = setTimeout(terminar, LUGAR_INTERVALO);
      if (vigia && vigia.unref) vigia.unref();  // no teste (Node) nao segura o programa aberto
    }
    try { geo.getCurrentPosition(chegou, falhou, Object.assign({}, OPCOES_DO_LUGAR)); } catch (e) { terminar(); }
    return promessa;
  } catch (e) {
    return Promise.resolve();
  }
}

/* Ao abrir a pagina e ao voltar para ela: pede a posicao de antemao, para a primeira mudanca da sessao
   ja sair com lugar. So quando este aparelho ja deu uma posicao antes (pv:lugar) ou a permissao ja esta
   concedida: o primeiro aviso de permissao continua vindo na primeira gravacao. Nunca espera nada. */
function aquecerLugar() {
  try {
    const pode = () => PV.pronto && lugarLigado() && !Lugar.negado;  // pronto: o cfg (lugar ligado ou nao) ja chegou
    if (!pode()) return;
    if (posicaoGuardada()) { pedirPosicao(); return; }
    const perm = typeof navigator !== "undefined" && navigator ? navigator.permissions : null;
    if (!perm || typeof perm.query !== "function") return;
    Promise.resolve(perm.query({ name: "geolocation" }))
      .then(s => { if (s && s.state === "granted" && pode()) pedirPosicao(); })
      .catch(() => { /* navegador que nao sabe responder: a gravacao pede */ });
  } catch (e) { /* idem */ }
}

/* "lat,lon,precisao": 5 casas (cerca de 1 m) e a precisao em metros inteiros. */
const lugarParaRecado = p => p.lat.toFixed(5) + "," + p.lon.toFixed(5) + "," + Math.round(p.precisao);

/* O recado desta gravacao, com o que ja se sabe. Nunca falha e nunca espera. */
function recadoAgora() {
  const rec = { origem: "site", aparelho: "", lugar: "" };
  try { rec.origem = origemDaPagina(); } catch (e) { /* fica site */ }
  try { rec.aparelho = idDoAparelho(); } catch (e) { /* sem aparelho */ }
  try {
    if (lugarLigado()) {
      if (!Lugar.pos) Lugar.pos = posicaoGuardada();
      const p = Lugar.pos;
      if (p && [p.lat, p.lon, p.precisao, p.em].every(numeroFinito) && Math.abs(agora() - p.em) <= LUGAR_VALE) rec.lugar = lugarParaRecado(p);
      pedirPosicao();  // para a proxima: esta gravacao nao espera (e o aparelho que negou nao e perguntado de novo)
    }
  } catch (e) { rec.lugar = ""; }
  return rec;
}
