"use strict";
/* O banco na nuvem (Supabase). Mesma interface do Banco antigo (que morava dentro do Claude):
   ligar, item, apagarItem, plano, apagarPlano, cfg, buscarArquivo, existeItem, gravarItem.

   Regras:
   - tudo o que vem do banco passa por copia(): os dados chegam congelados;
   - toda mudanca aparece na hora na tela e entra numa FILA guardada no aparelho; a fila sobe em
     ordem e, sem internet, espera a rede voltar (sobrevive a fechar o app);
   - duas mudancas do mesmo item na fila viram uma (vale a mais nova);
   - mudanca ao vivo de outro aparelho entra, a nao ser que seja mais antiga que a copia local ou
     que este aparelho tenha uma mudanca do mesmo item ainda na fila. */

const CHAVE_FILA = "pv:fila", CHAVE_CACHE = "pv:cache";

function criarBanco(cliente, guarda, opcoes) {
  opcoes = opcoes || {};
  let avisar = () => {}, dono = null, enviando = false, novaTentativa = null, canal = null;
  /* Quem cuida do login: no PC/navegador, a propria biblioteca; no app Android, o Android
     (opcoes.sessao, ver nativo.js) - ai cliente.auth nem pode ser tocado. */
  const sessao = opcoes.sessao || {
    async obter() {
      const s = (await cliente.auth.getSession()).data.session;
      return s ? { usuario: s.user.id, email: s.user.email || "" } : null;
    },
    async enviarCodigo(email) {
      const r = await cliente.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });  // conta nova so pelo agente
      if (r.error) throw r.error;
    },
    async confirmarCodigo(email, codigo) {
      const r = await cliente.auth.verifyOtp({ email, token: codigo, type: "email" });
      if (r.error) throw r.error;
    },
    async sair() { await cliente.auth.signOut({ scope: "local" }); },  // "deste aparelho": o celular continua logado
  };
  /* No app, o ao vivo precisa do login do celular: a biblioteca (2.45) nao repassa o accessToken a ele
     e, com a chave anonima, o banco nao manda evento nenhum (achado da revisao de 28/11). */
  let relogioAoVivo = null;
  function perdeuSessao() { PV.precisaEntrar = true; PV.pronto = false; avisar(); }
  async function autenticarAoVivo() {
    if (!sessao.token || !cliente.realtime) return true;
    try { cliente.realtime.setAuth(await sessao.token()); return true; }
    catch (e) { if (e && e.semSessao) { perdeuSessao(); return false; } return true; }  // sem rede: segue com o que tem
  }
  const ler = (k, padrao) => { try { const v = guarda.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { guarda.setItem(k, JSON.stringify(v)); } catch (e) { /* aparelho sem espaco: segue na memoria */ } };
  /* A fila mora no aparelho e e relida antes de cada mudanca: duas janelas abertas nao apagam
     a fila uma da outra (achado da revisao de 28/11/2026). */
  const lerFila = () => ler(CHAVE_FILA, []);
  const gravarFila = f => { gravar(CHAVE_FILA, f); PV.pendentes = f.length; };
  const chave = op => op.tabela + ":" + op.id;
  const pendente = (tabela, id) => lerFila().some(op => op.tabela === tabela && op.id === id);

  function salvarCache() {
    gravar(CHAVE_CACHE, { dono, itens: [...PV.itens.values()], planos: [...PV.planos.values()], cfg: PV.cfg });
  }
  /* aplica a fila sobre o que veio do banco: o que este aparelho mudou e ainda nao subiu vale */
  function aplicarFila() {
    for (const op of lerFila()) {
      if (op.tabela === "config") { PV.cfg = copia(op.dados); continue; }
      const mapa = op.tabela === "itens" ? PV.itens : PV.planos;
      if (op.apagar || (op.tabela === "itens" && !ATIVAS.includes(op.dados.lista))) mapa.delete(op.id);
      else mapa.set(op.id, copia(op.dados));
    }
  }
  function enfileirar(op) {
    op.uid = novoId();
    const fila = lerFila().filter(o => chave(o) !== chave(op));
    fila.push(op);
    gravarFila(fila);
    salvarCache();
    enviar();
  }
  /* 4xx que nao e falta de login, tempo esgotado nem excesso de pedidos: tentar de novo nao adianta. */
  function permanente(r) {
    const e = r && r.error;
    if (!e) return false;
    const st = Number(r.status || e.status || e.statusCode || (/^\d{3}$/.test(String(e.code)) ? e.code : 0));
    return st >= 400 && st < 500 && ![401, 403, 408, 429].includes(st);
  }
  async function executar(op) {
    if (op.tabela === "config") return cliente.from("config").upsert({ dono, dados: op.dados });
    if (op.apagar) return cliente.from(op.tabela).delete().eq("id", op.id);
    const linha = { id: op.id, dono, dados: op.dados, mudado: new Date(op.dados.mudado || Date.now()).toISOString() };
    if (op.tabela === "itens") linha.lista = op.dados.lista;
    return cliente.from(op.tabela).upsert(linha);
  }
  async function enviar() {
    if (enviando || !dono) return;
    enviando = true;
    try {
      for (;;) {
        const op = lerFila()[0];
        if (!op) break;
        let r;
        try { r = await executar(op); } catch (e) { r = { error: e }; }
        if (permanente(r)) {
          PV.erro = "Uma mudança não foi salva e foi descartada (" + String(r.error.message || "recusada pelo banco").slice(0, 80) + "). As outras seguiram.";
          gravarFila(lerFila().filter(o => o.uid !== op.uid));
          continue;
        }
        if (r && r.error) {
          if (!novaTentativa) novaTentativa = setTimeout(() => { novaTentativa = null; enviar(); }, opcoes.espera || 20000);
          if (novaTentativa && novaTentativa.unref) novaTentativa.unref();  // no teste (Node) nao segura o programa aberto
          break;
        }
        gravarFila(lerFila().filter(o => o.uid !== op.uid));  // se o mesmo item mudou de novo no meio, a versao nova fica
      }
    } finally {
      enviando = false;
      const antes = PV.pendentes;
      PV.pendentes = lerFila().length;
      if (antes !== PV.pendentes || PV.erro) avisar();
    }
  }
  function aoVivo(tabela, evento) {
    const mapa = tabela === "itens" ? PV.itens : PV.planos;
    if (tabela === "config") { if (!pendente("config", dono) && evento.new) { PV.cfg = copia(evento.new.dados || {}); avisar(); } return; }
    const id = (evento.new && evento.new.id) || (evento.old && evento.old.id);
    if (!id || pendente(tabela, id)) return;
    if (evento.eventType === "DELETE") { mapa.delete(id); avisar(); return; }
    const novo = copia(evento.new.dados), atual = mapa.get(id);
    if (atual && (atual.mudado || 0) > (novo.mudado || 0)) return;
    if (tabela === "itens" && !ATIVAS.includes(novo.lista)) mapa.delete(id); else mapa.set(id, novo);
    salvarCache();
    avisar();
  }
  function escutar() {
    if (!cliente.channel) return;
    canal = cliente.channel("plano-de-voo");
    for (const tabela of ["itens", "planos", "config"]) {
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: "dono=eq." + dono }, ev => aoVivo(tabela, ev));
    }
    canal.subscribe();
  }
  async function recarregar() {
    const [a, b, c] = await Promise.all([
      cliente.from("itens").select("id,dados").in("lista", ATIVAS).limit(1000),
      cliente.from("planos").select("id,dados").limit(300),
      cliente.from("config").select("dados").maybeSingle(),
    ]);
    if (a.error || b.error || c.error) {
      if (!PV.pronto) PV.erro = "Sem conexão. Mostrando o que estava guardado neste aparelho.";
      avisar();
      return false;
    }
    PV.itens = new Map(a.data.map(l => [l.id, copia(l.dados)]));
    PV.planos = new Map(b.data.map(l => [l.id, copia(l.dados)]));
    PV.cfg = c.data ? copia(c.data.dados) : {};
    aplicarFila();
    PV.pronto = true;
    PV.erro = "";
    salvarCache();
    avisar();
    return true;
  }

  return {
    nuvem: true,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      let quem = null;
      try { quem = await sessao.obter(); } catch (e) { quem = null; }
      if (!quem) { PV.precisaEntrar = true; PV.pronto = false; avisar(); return; }
      dono = quem.usuario;
      PV.precisaEntrar = false;
      PV.email = quem.email;
      const guardado = ler(CHAVE_CACHE, null);
      if (guardado && guardado.dono === dono) {  // abre na hora com o que tinha; o banco atualiza logo depois
        PV.itens = new Map(guardado.itens.map(i => [i.id, i]));
        PV.planos = new Map(guardado.planos.map(p => [p.id, p]));
        PV.cfg = guardado.cfg || {};
        aplicarFila();
        PV.pronto = true;
        avisar();
      }
      PV.pendentes = lerFila().length;
      await recarregar();
      if (!(await autenticarAoVivo())) return;
      if (sessao.token && !relogioAoVivo) { relogioAoVivo = setInterval(autenticarAoVivo, 10 * 60000); if (relogioAoVivo.unref) relogioAoVivo.unref(); }
      escutar();
      await enviar();
    },
    async voltouRede() { if (!(await autenticarAoVivo())) return; await enviar(); await recarregar(); },
    idsPendentes() { return lerFila().filter(op => op.tabela === "itens").map(op => op.id); },
    item(it) {
      it.mudado = agora();
      if (ATIVAS.includes(it.lista)) PV.itens.set(it.id, it); else PV.itens.delete(it.id);
      PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i));
      enfileirar({ tabela: "itens", id: it.id, dados: copia(it) });
    },
    async existeItem(id) {
      if (PV.itens.has(id)) return true;
      const r = await cliente.from("itens").select("id").eq("id", id).limit(1);
      return !!(r.data && r.data.length);
    },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) {
      PV.itens.delete(id);
      PV.arquivo = PV.arquivo.filter(i => i.id !== id);
      enfileirar({ tabela: "itens", id, apagar: true });
    },
    plano(p) {
      p.mudado = agora();
      PV.planos.set(p.id, p);
      enfileirar({ tabela: "planos", id: p.id, dados: copia(p) });
    },
    apagarPlano(id) { PV.planos.delete(id); enfileirar({ tabela: "planos", id, apagar: true }); },
    cfg(parcial) {
      PV.cfg = Object.assign({}, PV.cfg, parcial);
      enfileirar({ tabela: "config", id: dono, dados: copia(PV.cfg) });
    },
    async buscarArquivo() {
      const r = await cliente.from("itens").select("id,dados").in("lista", ["feito", "lixo"]).limit(500);
      if (r.error) { PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return; }
      PV.arquivo = r.data.map(l => copia(l.dados));
    },
    /* ---- entrar e sair ---- */
    async enviarCodigo(email) { await sessao.enviarCodigo(email); },
    async confirmarCodigo(email, codigo) {
      await sessao.confirmarCodigo(email, codigo);
      await this.ligar();
    },
    async sair() {
      if (canal && cliente.removeChannel) cliente.removeChannel(canal);
      await sessao.sair();
      gravarFila([]);
      gravar(CHAVE_CACHE, null);
      dono = null;
      PV.itens = new Map(); PV.planos = new Map(); PV.cfg = {}; PV.pronto = false; PV.precisaEntrar = true;
      avisar();
    },
    /* ---- fotos (bucket privado "fotos", pasta do dono) ---- */
    fotos: {
      async upload(blob) {
        const tipo = blob.type || "image/png", ext = (tipo.split("/")[1] || "png").replace("jpeg", "jpg").replace("+xml", "");
        const caminho = `${dono}/${novoId()}.${ext}`;
        const r = await cliente.storage.from("fotos").upload(caminho, blob, { contentType: tipo, upsert: false });
        if (r.error) throw r.error;
        return { id: caminho };
      },
      async url(caminho) {
        const guardada = URLS_DE_FOTO.get(caminho);
        if (guardada && guardada.vale > Date.now()) return guardada.url;
        const r = await cliente.storage.from("fotos").createSignedUrl(caminho, 3600);
        if (r.error) throw r.error;
        URLS_DE_FOTO.set(caminho, { url: r.data.signedUrl, vale: Date.now() + 50 * 60000 });
        return r.data.signedUrl;
      },
    },
  };
}
const URLS_DE_FOTO = new Map();

/* Sem banco (previa aberta direto do disco): roda so no navegador, com os exemplos. */
function criarBancoLocal() {
  const CHAVE = "plano-de-voo:v1";
  let avisar = () => {};
  const gravarLocal = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify({ itens: [...PV.itens.values()], planos: [...PV.planos.values()], cfg: PV.cfg })); } catch (e) { /* sem armazenamento */ }
  };
  return {
    nuvem: false,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      PV.local = true;
      let salvo = null;
      try { salvo = JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (e) { salvo = null; }
      const origem = salvo && (salvo.itens.length || salvo.planos.length) ? salvo : EXEMPLOS();
      PV.itens = new Map(origem.itens.map(i => [i.id, i]));
      PV.planos = new Map(origem.planos.map(p => [p.id, p]));
      PV.cfg = origem.cfg || {};
      PV.pronto = true;
      avisar();
    },
    async voltouRede() {},
    item(it) { it.mudado = agora(); PV.itens.set(it.id, it); gravarLocal(); },
    async existeItem(id) { return PV.itens.has(id); },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) { PV.itens.delete(id); PV.arquivo = PV.arquivo.filter(i => i.id !== id); gravarLocal(); },
    plano(p) { p.mudado = agora(); PV.planos.set(p.id, p); gravarLocal(); },
    apagarPlano(id) { PV.planos.delete(id); gravarLocal(); },
    cfg(parcial) { PV.cfg = Object.assign({}, PV.cfg, parcial); gravarLocal(); },
    async buscarArquivo() { PV.arquivo = [...PV.itens.values()].filter(i => i.lista === "feito" || i.lista === "lixo"); },
    async enviarCodigo() {}, async confirmarCodigo() {}, async sair() {},
    idsPendentes() { return []; },
    fotos: null,
  };
}

const SESSAO_DO_APP = pluginDoApp() && typeof NUVEM !== "undefined" ? sessaoNativa(pluginDoApp(), { url: NUVEM.url, chave: NUVEM.chave }) : null;
const Banco = (typeof window !== "undefined" && window.supabase && typeof NUVEM !== "undefined")
  ? criarBanco(window.supabase.createClient(NUVEM.url, NUVEM.chave, SESSAO_DO_APP
      ? { accessToken: () => SESSAO_DO_APP.token() }  // no app, o token vem do Android
      : { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "pv-sessao" } }),
    window.localStorage, SESSAO_DO_APP ? { sessao: SESSAO_DO_APP } : {})
  : criarBancoLocal();
