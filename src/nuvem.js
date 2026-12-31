"use strict";
/* O banco na nuvem (Supabase). Mesma interface do Banco antigo (que morava dentro do Claude):
   ligar, item, apagarItem, plano, apagarPlano, processo, apagarProcesso, pagamento, criarPagamento,
   apagarPagamento, emLote, cfg, buscarArquivo, existeItem, gravarItem; e as leituras do registro (historico, primeiraVezDoAparelho), que so leem.

   Regras:
   - tudo o que vem do banco passa por copia(): os dados chegam congelados;
   - toda mudanca aparece na hora na tela e entra numa FILA guardada no aparelho; a fila sobe em
     ordem e, sem internet, espera a rede voltar (sobrevive a fechar o app);
   - cada conta tem a sua fila: a de outra conta fica guardada, sem ser aplicada nem enviada, ate ela entrar de novo;
   - duas mudancas do mesmo item na fila viram uma (vale a mais nova);
   - tarefa nunca e trocada as cegas: o que chega e o que ja esta aqui passam por juntarItem
     (avisos.js), igual ao que o banco faz. Depois de subir, a pagina adota o que o banco guardou;
   - respostas aos lembretes so se acrescentam; planos, processos, pagamentos e tipos de aviso valem pela gravacao mais nova.
     O banco ainda recusa, SEM dar erro, um rascunho por cima de um plano que ja decolou.
   - listas compartilhadas (compartilhar.js): o item de lista de outra pessoa e lido, gravado e ouvido na linha do DONO da
     lista; PV.donoDe guarda de quem e cada um. Convite, resposta, saida, retrato e nome so mudam por funcao do banco. */

const CHAVE_FILA = "pv:fila", CHAVE_CACHE = "pv:cache";
/* onde a biblioteca do Supabase guarda o login no navegador */
const CHAVE_SESSAO = "pv-sessao";
/* a fila de uma conta. Sem conta nao ha fila: nada se grava nela, nem no cache */
const chaveDaFila = conta => CHAVE_FILA + ":" + conta;
const COLUNAS_COMPARTILHAMENTO = "dono,lista,convidado,estado,nome_lista,ver,colunas,mudado";
const SEM_INTERNET = "Sem internet: tente de novo com conexão.";
const SEM_CONEXAO = "Sem conexão. Mostrando o que estava guardado neste aparelho.";
const VALIDADE_DOS_DADOS = 30000;  // depois disso, o que veio do banco nao serve de prova para calar um aviso

/* A pagina altera as tarefas no lugar; para saber o que mudou de proposito, guarda-se a parte como
   cada uma estava (retrato). Serve aos dois bancos: o da nuvem e o local. */
function criarRetratos() {
  const m = new Map();
  return {
    guardar(it) { m.set(it.id, { id: it.id, quando: it.quando, feitoEm: it.feitoEm, lista: it.lista }); },
    limpar() { m.clear(); },
    /* marca as mudancas em `it`; devolve o lembrete que terminou ({ item, quando }) ou null */
    antesDeGravar(it, porAdiar) {
      const antes = m.get(it.id) || null, t = agora();
      marcarMudancas(antes, it, t, porAdiar);
      this.guardar(it);
      return this.semRegistro(encerraLembrete(antes, it, t));
    },
    antesDeApagar(id) {
      const antes = m.get(id) || null;
      m.delete(id);
      return this.semRegistro(encerraLembrete(antes, null, agora()));
    },
    semRegistro(fim) { return fim && !PV.respostas.has(chaveDoLembrete(fim)) ? fim : null; },
  };
}
/* Os mesmos dados? Compara por valor: o banco devolve as chaves do jsonb em outra ordem, e chave sem valor
   (undefined) nao vai no JSON. */
function mesmosDados(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const chaves = o => Object.keys(o).filter(k => o[k] !== undefined);
  const daqui = chaves(a);
  return daqui.length === chaves(b).length && daqui.every(k => mesmosDados(a[k], b[k]));
}
/* A hora da mudanca, sempre depois da versao que ela substitui: se o relogio do outro aparelho estava
   adiantado, o banco recusaria esta mudanca sem avisar. */
const depoisDe = anterior => Math.max(agora(), (anterior || 0) + 1);
/* o arquivo com `desde` (buscarArquivo): paginas de 500 (abaixo do teto de 1000 linhas por pedido do banco), no maximo 10.
   O dono conclui umas 230 tarefas por mes: 5000 linhas em dois meses sobra; passou disso, a tela avisa. */
const ARQUIVO_PAGINA = 500, ARQUIVO_PAGINAS = 10;
const ERRO_DO_ARQUIVO = "Não consegui abrir o arquivo agora (sem conexão?).";
const novaResposta = (dono, r) => Object.assign({ id: "pg-" + novoId(), dono, ate: null, aplicar: false, em: agora() }, r);
/* O recado da mudanca (lugar.js) vai nos cabecalhos do pedido; o banco o anota no historico. Valor vazio
   ou estranho fica de fora: um cabecalho que o navegador recusasse travaria a fila. */
function comRecado(consulta, rec) {
  if (!consulta || typeof consulta.setHeader !== "function" || !rec) return consulta;
  let q = consulta;
  for (const [nome, valor] of [["x-pv-origem", rec.origem], ["x-pv-aparelho", rec.aparelho], ["x-pv-lugar", rec.lugar]]) {
    if (typeof valor === "string" && /^[\x21-\x7e]{1,100}$/.test(valor)) q = q.setHeader(nome, valor) || q;
  }
  return q;
}

/* Perguntado antes de mandar de novo o que ficou preso na fila. Na pagina nao ha o que perguntar; o MCP poe a sua
   (app-sem-tela.mjs: com a IA desligada, a sobra e descartada). false = agora nao: tenta mais tarde. */
let antesDeReenviar = null;

function criarBanco(cliente, guarda, opcoes) {
  opcoes = opcoes || {};
  let avisar = () => {}, dono = null, enviando = false, novaTentativa = null, canal = null;
  let falhou = false;  // um envio falhou e a fila ainda nao esvaziou: o que sai agora e reenvio
  let donosOuvidos = "", nCanal = 0;  // as donas das listas que aceitei, como o canal aberto as escuta
  /* temPagamentos: a tabela ja foi lida uma vez. So entao o canal a escuta: o Supabase recusa o canal INTEIRO quando
     uma das tabelas pedidas nao existe. ouvePagamentos: o canal aberto ja a escuta. */
  let temPagamentos = false, ouvePagamentos = false;
  let recadoDaRecusa = "";  // o recado de uma mudanca recusada: passa pela leitura que vem logo depois (a do voltouRede)
  let sondouPausa = false, leiturasBoas = 0;  // a sonda do banco pausado: uma vez por sequencia de falhas
  let doAparelho = [];  // respostas dadas na notificacao e ainda na fila do Android
  const retratos = criarRetratos();
  const primeiras = new Map();  // aparelho -> promessa do menor id dele no registro (uma leitura por sessao)
  /* O que mudou ENQUANTO o banco era lido: a resposta dele ja chega velha e nao pode apagar isso.
     O que mudou antes nao conta: uma mudanca recusada tem de dar lugar ao que esta no banco. */
  const toques = new Map();
  let nToques = 0;
  const tocar = chaveDoQue => toques.set(chaveDoQue, ++nToques);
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
    /* a conta da sessao guardada, lida na hora, sem rede */
    guardada() { return ((ler(CHAVE_SESSAO, null) || {}).user || {}).id || null; },
  };
  /* No app, o ao vivo precisa do login do celular: a biblioteca (2.45) nao repassa o accessToken a ele
     e, com a chave anonima, o banco nao manda evento nenhum (achado da revisao de 28/11). */
  let relogioAoVivo = null;
  function perdeuSessao() { PV.precisaEntrar = true; PV.pronto = false; PV.frescoEm = 0; avisar(); }
  async function autenticarAoVivo() {
    if (!sessao.token || !cliente.realtime) return true;
    try { cliente.realtime.setAuth(await sessao.token()); return true; }
    catch (e) { if (e && e.semSessao) { perdeuSessao(); return false; } suspeitarDePausa(); return true; }  // sem rede: segue com o que tem
  }
  /* Banco de pessoa que falhou (leitura, ou o token no Android): confere, sem esperar nem travar nada, se o banco
     gratis foi pausado. Uma vez por sequencia de falhas (a proxima leitura boa zera). So troca um aviso de "sem
     conexao" ou nenhum: nao passa por cima de outro aviso, nem de uma leitura boa que chegou enquanto a sonda ia. */
  function suspeitarDePausa() {
    if (sondouPausa || typeof conexaoDePessoa !== "function" || !conexaoDePessoa()) return;  // (os testes soltos do nuvem.js nao carregam o conexao.js)
    sondouPausa = true;
    const boas = leiturasBoas, c = Conexao.atual;
    conferirPausa(c.url, c.chave).then(pausado => {
      if (!pausado || boas !== leiturasBoas || (PV.erro && PV.erro !== SEM_CONEXAO)) return;
      PV.erro = TEXTO_PAUSADO;
      avisar();
    });
  }
  const ler = (k, padrao) => { try { const v = guarda.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { guarda.setItem(k, JSON.stringify(v)); } catch (e) { /* aparelho sem espaco: segue na memoria */ } };
  /* A fila mora no aparelho e e relida antes de cada mudanca: duas janelas abertas nao apagam
     a fila uma da outra (achado da revisao de 28/11/2026). */
  let lote = null;  // a fila em memoria enquanto um emLote roda (null = fora de lote)
  /* A conta da fila. Antes de o ligar() saber quem entrou (a pagina abrindo, e o "+" ja aparece: o login pode levar
     segundos para responder) e a da sessao guardada no aparelho; no app, onde o login mora no Android, a do cache.
     Depois de sair nao ha conta, mesmo que outra janela entre em uma. */
  let saiu = false;
  const contaDaFila = () => dono || (saiu ? null : sessao.guardada ? sessao.guardada() : (ler(CHAVE_CACHE, null) || {}).dono || null);
  const lerFila = () => { if (lote) return lote; const conta = contaDaFila(); return conta ? ler(chaveDaFila(conta), []) : []; };
  const gravarFila = f => {
    const conta = contaDaFila();
    if (lote) lote = f; else if (conta) gravar(chaveDaFila(conta), f);
    PV.pendentes = f.length;
  };
  /* A fila antiga (uma so para o aparelho) passa a ser a da conta `conta`, a do cache. Sem conta no cache ela so pode ser
     sobra gravada depois de sair (sair() ja descarta o que nao subiu): vai fora, e nunca para quem entrar depois.
     Se a conta ja tem fila, as antigas vao na
     frente, e o que mudou de novo depois vale. Sem espaco para as duas copias, tira a antiga antes de gravar; se ainda
     assim nao couber, ela volta para onde estava. */
  function migrarFila(conta) {
    const texto = guarda.getItem(CHAVE_FILA);
    if (!texto) return;
    if (!conta) { guarda.removeItem(CHAVE_FILA); return; }
    const antiga = ler(CHAVE_FILA, []), destino = chaveDaFila(conta), dela = ler(destino, []);
    if (!antiga.length) { guarda.removeItem(CHAVE_FILA); return; }
    const mudaram = new Set(dela.map(chave));
    const junta = JSON.stringify([...antiga.filter(o => !mudaram.has(chave(o))), ...dela]);
    try { guarda.setItem(destino, junta); guarda.removeItem(CHAVE_FILA); }
    catch (e) {
      guarda.removeItem(CHAVE_FILA);
      try { guarda.setItem(destino, junta); } catch (e2) { guarda.setItem(CHAVE_FILA, texto); }
    }
  }
  const chave = op => op.tabela + ":" + op.id;
  /* o nome do que a operacao mudou, em `toques` (a configuracao nao tem) */
  const toqueDe = op => ({ itens: "i:" + op.id, planos: "p:" + op.id, processos: "pr:" + op.id, pagamentos: "pa:" + op.id, tipos_aviso: "t:" + op.id,
    respostas: op.tabela === "respostas" ? "r:" + chaveDoLembrete(op.dados) : "" })[op.tabela];
  const pendente = (tabela, id) => lerFila().some(op => op.tabela === tabela && op.id === id);

  /* a resposta de um aviso de pagamento (item "pag:...") nao tem tarefa: fica enquanto o pagamento existir */
  const temPagamento = item => { const lido = lerIdDoPagamento(item); return !!lido && PV.pagamentos.has(lido.pagamento); };
  function salvarCache() {
    if (!dono) return;
    gravar(CHAVE_CACHE, { dono, itens: [...PV.itens.values()], planos: [...PV.planos.values()], processos: [...PV.processos.values()], pagamentos: [...PV.pagamentos.values()], cfg: PV.cfg,
      tipos: [...PV.tipos], respostas: [...PV.respostas.values()].filter(x => temPagamento(x.item) || PV.itens.has(itemDaResposta(x.item))),
      compartilhamentos: PV.compartilhamentos, pessoas: [...PV.pessoas], donoDe: [...PV.donoDe] });
  }
  /* poe na tela uma versao que NAO e mudanca desta pagina (veio do banco, do cache ou da notificacao) */
  function adotar(it) {
    let x = it;
    for (const resp of doAparelho) if (resp.item === x.id) x = aplicarRespostaLocal(x, resp);
    retratos.guardar(x);
    if (ficaNaMemoria(x)) PV.itens.set(x.id, x); else PV.itens.delete(x.id);
    PV.arquivo = PV.arquivo.map(i => (i.id === x.id ? x : i));
  }
  function porResposta(linha) {
    const k = chaveDoLembrete(linha);
    if (!PV.respostas.has(k)) PV.respostas.set(k, linha);
  }
  function porTipo(id, dados) {
    const atual = PV.tipos.get(id);
    if (!atual || (atual.mudado || 0) <= (dados.mudado || 0)) PV.tipos.set(id, copia(dados));
  }
  /* aplica a fila sobre o que veio do banco: o que este aparelho mudou e ainda nao subiu vale */
  function aplicarFila() {
    for (const op of lerFila()) {
      if (op.tabela === "config") { PV.cfg = Object.assign({}, PV.cfg, copia(op.dados)); continue; }
      if (op.tabela === "respostas") { porResposta(op.dados); continue; }
      if (op.tabela === "tipos_aviso") { porTipo(op.id, op.dados); continue; }
      if (op.tabela === "planos") { if (op.apagar) PV.planos.delete(op.id); else PV.planos.set(op.id, copia(op.dados)); continue; }
      if (op.tabela === "processos") { if (op.apagar) PV.processos.delete(op.id); else PV.processos.set(op.id, copia(op.dados)); continue; }
      if (op.tabela === "pagamentos") { if (op.apagar) PV.pagamentos.delete(op.id); else PV.pagamentos.set(op.id, copia(op.dados)); continue; }
      if (op.apagar) { PV.itens.delete(op.id); continue; }
      if (op.dono && op.dono !== dono) PV.donoDe.set(op.id, op.dono);  // item de outra pessoa (outra janela pode te-lo criado)
      const doBanco = PV.itens.get(op.id);
      adotar(doBanco ? juntarItem(doBanco, op.dados) : copia(op.dados));
    }
    for (const resp of doAparelho) porResposta(resp);
  }
  function enfileirar(op) {
    if (!contaDaFila()) return;  // saiu da conta: o que um pedido atrasado ainda grava nao e de ninguem
    op.uid = novoId();
    op.rec = recadoAgora();  // quem e onde, desta hora: sem internet, sobe depois com o recado de agora
    const fila = lerFila().filter(o => chave(o) !== chave(op));
    fila.push(op);
    gravarFila(fila);
    if (lote) return;  // o emLote guarda e envia uma vez so, no fim
    salvarCache();
    enviar();
  }
  /* Muitas gravacoes numa acao so (importar, um financeiro para o Lixo): a fila e o cache sao escritos uma vez e ha um
     envio, no fim; sem isto cada linha reescreve tudo e a tela trava. `fn` tem de ser sincrona. Se ela quebrar, o que ja
     entrou na fila e guardado e enviado, e o erro segue. Dentro de outro lote, quem fecha e o de fora. */
  function emLote(fn) {
    if (lote) return fn();
    const antes = lote = lerFila();
    try { return fn(); } finally {
      const fila = lote;
      lote = null;
      if (fila !== antes) { gravarFila(fila); salvarCache(); enviar(); }
    }
  }
  const statusDe = (r, e) => Number(r.status || e.status || e.statusCode || (/^\d{3}$/.test(String(e.code)) ? e.code : 0));
  /* 4xx que nao e falta de login, tempo esgotado nem excesso de pedidos: tentar de novo nao adianta. */
  function permanente(r) {
    const e = r && r.error;
    if (!e) return false;
    const st = statusDe(r, e);
    return st >= 400 && st < 500 && ![401, 403, 408, 429].includes(st);
  }
  async function executar(op) {
    // mudanca que entrou na fila antes do recado existir: sobe com origem e aparelho, sem lugar
    const rec = op.rec || { origem: origemDaPagina(), aparelho: idDoAparelho(), lugar: "" };
    if (op.tabela === "config") return comRecado(cliente.from("config").upsert({ dono, dados: op.dados }), rec);
    if (op.tabela === "respostas") return comRecado(cliente.from("respostas").upsert(op.dados, { onConflict: "id", ignoreDuplicates: true }), rec);
    if (op.apagar) return comRecado(cliente.from(op.tabela).delete(), rec).eq("id", op.id);
    const linha = { id: op.id, dono: op.dono || dono, dados: op.dados, mudado: new Date(op.dados.mudado || Date.now()).toISOString() };
    if (op.tabela === "tipos_aviso") return comRecado(cliente.from("tipos_aviso").upsert(linha, { onConflict: "dono,id" }), rec);
    // criar pagamento (o proximo de uma serie, a importacao): o que ja existe no banco fica como esta
    if (op.tabela === "pagamentos" && op.soSeNovo) return comRecado(cliente.from("pagamentos").upsert(linha, { onConflict: "id", ignoreDuplicates: true }), rec);
    if (op.tabela !== "itens") return comRecado(cliente.from(op.tabela).upsert(linha), rec);
    linha.lista = op.dados.lista;
    linha.formato = 2;  // avisa o banco que esta gravacao traz as marcas
    if (op.soSeNovo) return comRecado(cliente.from("itens").upsert(linha, { onConflict: "id", ignoreDuplicates: true }), rec).select("dados");
    return comRecado(cliente.from("itens").upsert(linha), rec).select("dados");
  }
  /* O banco pode ter juntado a tarefa com uma resposta ou com outro aparelho: mostra o que ficou la. */
  async function adotarOGravado(id, linhas, soSeNovo) {
    if (pendente("itens", id)) return;  // mudou de novo: a versao nova sobe na vez dela
    const jaExistia = !!soSeNovo && !(linhas && linhas.length);
    if (!linhas || !linhas.length) {    // nada mudou no banco (ele nao devolve a linha): busca
      let busca;
      try { busca = await cliente.from("itens").select("id,dados").eq("id", id).limit(1); } catch (e) { return; }
      if (busca.error || !busca.data || !busca.data.length || pendente("itens", id)) return;
      linhas = busca.data;
    }
    const daqui = PV.itens.get(id), gravado = copia(linhas[0].dados);
    // ja existia (so se cria se for novo): vale o do banco, mesmo sendo mais velho que o daqui
    const x = daqui && !jaExistia ? juntarItem(daqui, gravado) : gravado, antes = JSON.stringify(daqui);
    if (!daqui && ficaNaMemoria(x)) return;  // saiu da tela no meio do caminho: nao traz de volta
    adotar(x);
    tocar("i:" + id);
    if (JSON.stringify(PV.itens.get(id)) !== antes) { salvarCache(); avisar(); }
  }
  /* O rascunho pode ter sido recusado em silencio (o plano ja decolou em outro aparelho): le o plano
     de novo e mostra o que esta no banco. */
  async function adotarPlanoGravado(id) {
    if (pendente("planos", id)) return;
    let busca;
    try { busca = await cliente.from("planos").select("id,dados").eq("id", id).limit(1); } catch (e) { return; }
    const daqui = PV.planos.get(id);
    if (busca.error || !busca.data || !busca.data.length || !daqui || pendente("planos", id)) return;
    const gravado = copia(busca.data[0].dados);
    // mesmo estado e nao mais nova: nada foi recusado (ou chegou outra versao ao vivo, mais nova que esta leitura)
    if (gravado.estado === daqui.estado && (gravado.mudado || 0) <= (daqui.mudado || 0)) return;
    PV.planos.set(id, gravado);
    tocar("p:" + id);
    salvarCache();
    avisar();
  }
  /* O nome da lista de outra pessoa de uma mudanca recusada: o que a mudanca guardou (5.0); senao o de agora (a lista
     ainda aceita, ou o ultimo retrato do compartilhamento). "" se nao sei. */
  function nomeDaListaRecusada(op) {
    if (op.nomeLista) return String(op.nomeLista);
    const id = op.dados && op.dados.colecao, dela = op.dono || PV.donoDe.get(op.id);
    const L = listasDeOutros().find(l => l.id === id && l.dono === dela);
    if (L) return L.nome;
    const c = (PV.compartilhamentos || []).find(x => x.lista === id && x.dono === dela && x.convidado === dono);
    return c && c.nome_lista ? String(c.nome_lista) : "";
  }
  /* A lista do item recusado continua compartilhada comigo? Pergunta ao banco (o retrato daqui pode ser de antes de eu sair
     dela). true so com a linha "aceito"; sem resposta, false, e fica o recado de que a lista nao esta mais comigo. */
  async function listaAindaComigo(op) {
    const lista = op.dados && op.dados.colecao, dela = op.dono || PV.donoDe.get(op.id);
    if (!lista || !dela) return false;
    try {
      const c = await cliente.from("compartilhamentos").select("estado").eq("dono", dela).eq("lista", lista).eq("convidado", dono).maybeSingle();
      return !c.error && !!c.data && c.data.estado === "aceito";
    } catch (e) { return false; }
  }
  function tentarDeNovo() {
    if (!novaTentativa) novaTentativa = setTimeout(() => { novaTentativa = null; enviar(); }, opcoes.espera || 20000);
    if (novaTentativa && novaTentativa.unref) novaTentativa.unref();  // no teste (Node) nao segura o programa aberto
  }
  /* Outra janela pode sair da conta e entrar em outra: a sessao do aparelho muda com esta pagina ainda na anterior. Por isso
     se pergunta antes de ler e de enviar: true = a sessao e de outra conta. Sem sessao (ou sem saber) segue como antes. */
  async function outraConta() {
    if (!dono) return false;
    try { const s = await sessao.obter(); return !!s && !!dono && s.usuario !== dono; } catch (e) { return false; }
  }
  let trocando = false;  // ja passando para a conta de agora: um pedido de dentro do ligar() nao o chama de novo
  async function passarDeConta() {
    if (trocando) return;
    trocando = true;
    try { await banco.ligar(); } finally { trocando = false; }
  }
  async function enviar() {
    if (enviando || !dono) return;
    enviando = true;
    const conta = dono;  // a fila que este envio esvazia; se a conta mudar no meio, ele para
    let trocar = false;
    /* tira a operacao da fila de onde ela saiu. Se o mesmo item mudou de novo no meio, a versao nova fica */
    const tirar = uid => {
      if (dono === conta) gravarFila(lerFila().filter(o => o.uid !== uid));
      else gravar(chaveDaFila(conta), ler(chaveDaFila(conta), []).filter(o => o.uid !== uid));
    };
    try {
      if (falhou && antesDeReenviar && !(await antesDeReenviar())) { tentarDeNovo(); return; }
      for (;;) {
        if (await outraConta()) { trocar = true; break; }  // a fila desta conta nao sobe com a sessao de outra
        if (dono !== conta) break;
        const op = lerFila()[0];
        if (!op) { falhou = false; break; }
        let r;
        try { r = await executar(op); } catch (e) { r = { error: e }; }
        if (dono !== conta) { if (r && !r.error) tirar(op.uid); break; }  // nada vai para a tela da outra conta
        /* a RLS recusou (42501 com 403) com o login certo: tentar de novo nao adianta, em tabela nenhuma, e a fila presa
           nunca mais subiria nada. Com a sessao ja de outra conta (outra janela entrou), a mudanca espera a dona voltar.
           Item que e (ou foi) de outra pessoa: a lista nao esta mais comigo, ou o item saiu dela; a
           mudanca guardada pelo app 4.9.1 nao tem `dono` e e reconhecida pelo donoDe. Com a lista ainda compartilhada, quem
           saiu foi o item (a dona o virou tarefa dela, ou o 4.9.1 tentou tira-lo da lista). O 42501 com 401 e o pedido que saiu
           sem o login (foi com a chave anonima) e o 403 de outro codigo e sessao vencida: continuam sendo tentados. */
        const recusada = !!(r && r.error) && String(r.error.code) === "42501" && statusDe(r, r.error) === 403 && await sessaoDe(conta);
        if (recusada && op.tabela === "itens") {
          const alheio = (op.dono && op.dono !== dono) || PV.donoDe.has(op.id);
          const nome = alheio ? nomeDaListaRecusada(op) : "";
          PV.erro = recadoDaRecusa = alheio && await listaAindaComigo(op) ? "Essa mudança não foi salva: o item saiu da lista."
            : nome ? "A lista " + nome + " não está mais compartilhada com você; essa mudança não foi salva."
            : "Uma mudança não foi salva e foi descartada (" + String(r.error.message || "recusada pelo banco").slice(0, 80) + "). As outras seguiram.";
          tirar(op.uid);
          continue;
        }
        if (recusada || permanente(r)) {
          PV.erro = recadoDaRecusa = "Uma mudança não foi salva e foi descartada (" + String(r.error.message || "recusada pelo banco").slice(0, 80) + "). As outras seguiram.";
          tirar(op.uid);
          continue;
        }
        if (r && r.error) {
          PV.frescoEm = 0;
          falhou = true;
          tentarDeNovo();
          break;
        }
        tirar(op.uid);
        // saiu da fila agora: uma leitura que ja tinha comecado traz a versao de antes e nao pode desfazer isto
        if (toqueDe(op)) tocar(toqueDe(op));
        if (op.tabela === "itens" && !op.apagar) await adotarOGravado(op.id, r && r.data, op.soSeNovo);
        if (op.tabela === "planos" && !op.apagar && op.dados.estado === "rascunho") await adotarPlanoGravado(op.id);
      }
    } finally {
      enviando = false;
      const antes = PV.pendentes;
      PV.pendentes = lerFila().length;
      if (antes !== PV.pendentes || PV.erro) avisar();
      if (trocar) await passarDeConta();
      else if (dono && dono !== conta) enviar();  // a fila de quem entrou enquanto este envio ia
    }
  }
  /* o login do aparelho ainda e o desta conta? */
  async function sessaoDe(conta) {
    try { const s = await sessao.obter(); return !!s && s.usuario === conta; } catch (e) { return false; }
  }
  /* A linha de item de outra pessoa so vale se e da lista que ela compartilhou comigo e eu aceitei. `donas`: lista -> dona,
     de listasDeOutros() (a leitura inteira faz a conta uma vez so). */
  const linhaAlheiaVale = (l, donas) => (donas ? donas.get(l.dados && l.dados.colecao) : donoDaLista(l.dados && l.dados.colecao)) === l.dono;
  const donasAceitas = () => [...new Set(listasDeOutros().map(l => l.dono))].sort().join(",");
  const daLinha = c => copia({ dono: c.dono, lista: c.lista, convidado: c.convidado, estado: c.estado, nome_lista: c.nome_lista, ver: c.ver, colunas: c.colunas, mudado: c.mudado });
  /* Convite, resposta ou saida chegou: troca a linha. Se mudaram as donas das listas aceitas, o canal escuta outras e a
     leitura inteira traz (ou tira) os itens delas. Sem isso, e sem o nome da outra pessoa aqui (o convite de quem eu ainda
     nao conhecia), le os nomes: o cartao diria "alguém". */
  function aoVivoCompartilhamento(evento) {
    const c = evento.new;
    if (!c || !c.dono || !c.lista || !c.convidado) return;
    const chave = x => [x.dono, x.lista, x.convidado].join(" ");
    PV.compartilhamentos = [...PV.compartilhamentos.filter(x => chave(x) !== chave(c)), daLinha(c)];
    esquecerListasQueSairam();
    salvarCache();
    avisar();
    if (donasAceitas() === donosOuvidos) {
      const outra = PV.pessoas.get(c.dono === dono ? c.convidado : c.dono);
      if (!(outra && outra.nome)) lerCompartilhados().catch(() => {});
      return;
    }
    escutar();
    recarregar().catch(() => { PV.frescoEm = 0; });
  }
  function aoVivo(tabela, evento) {
    if (tabela === "compartilhamentos") return aoVivoCompartilhamento(evento);
    const mapa = { itens: PV.itens, processos: PV.processos, pagamentos: PV.pagamentos }[tabela] || PV.planos;
    if (tabela === "config") {
      if (evento.new) {  // o que este aparelho mudou e ainda nao subiu vale por cima do que chegou
        const op = lerFila().find(o => o.tabela === "config" && o.id === dono);
        const cfg = Object.assign({}, copia(evento.new.dados || {}), op ? copia(op.dados) : {});
        if (mesmosDados(PV.cfg, cfg)) return;  // o eco do que ja esta aqui
        PV.cfg = cfg;
        avisar();
      }
      return;
    }
    const id = (evento.new && evento.new.id) || (evento.old && evento.old.id);
    if (!id) return;
    /* O banco devolve ao vivo cada linha que este aparelho gravou (mil, depois de uma importacao): o que chega igual ao
       que ja esta na memoria so e marcado (tocar), sem regravar o cache nem redesenhar. */
    if (tabela === "respostas") {
      if (!evento.new || !evento.new.item) return;
      const k = chaveDoLembrete(evento.new);
      tocar("r:" + k);
      if (mesmosDados(PV.respostas.get(k), evento.new)) return;
      porResposta(copia(evento.new));
      salvarCache();
      avisar();
      return;
    }
    if (tabela === "tipos_aviso") {
      if (!evento.new || !evento.new.dados) return;
      tocar("t:" + id);
      if (mesmosDados(PV.tipos.get(id), evento.new.dados)) return;
      porTipo(id, evento.new.dados);
      salvarCache();
      avisar();
      return;
    }
    if (tabela === "itens" && evento.eventType !== "DELETE" && evento.new && evento.new.dono && evento.new.dono !== dono) {
      if (!linhaAlheiaVale(evento.new)) return;  // a mesma regra da leitura
      PV.donoDe.set(id, evento.new.dono);
    }
    const naFila = pendente(tabela, id), atual = mapa.get(id);
    if (naFila && (tabela !== "itens" || evento.eventType === "DELETE" || !atual)) return;
    tocar(toqueDe({ tabela, id }));
    if (evento.eventType === "DELETE") {
      if (!mapa.has(id)) return;  // ja nao esta aqui (o eco de um "apagar de vez"): nada a redesenhar
      mapa.delete(id); avisar(); return;
    }
    if (atual && mesmosDados(atual, evento.new.dados)) return;
    const novo = copia(evento.new.dados);
    if (tabela === "itens") {
      // no empate, vale o que esta na fila daqui; sem fila, vale o banco
      adotar(!atual ? novo : naFila ? juntarItem(novo, atual) : juntarItem(atual, novo));
    } else {
      if (atual && (atual.mudado || 0) > (novo.mudado || 0)) return;
      mapa.set(id, novo);
    }
    salvarCache();
    avisar();
  }
  /* Um canal so: o que e meu, os itens de cada dona de lista que aceitei e os compartilhamentos (os meus, como dona, e os
     que me convidam). Escutar de novo tira o canal de antes; o nome novo nao cruza com o que esta saindo. */
  function escutar() {
    if (!cliente.channel || !dono) return;
    if (canal && cliente.removeChannel) cliente.removeChannel(canal);
    canal = cliente.channel(++nCanal > 1 ? "plano-de-voo-" + nCanal : "plano-de-voo");
    const ouvir = (tabela, filtro, fn) => canal.on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: filtro }, fn);
    ouvePagamentos = temPagamentos;
    for (const tabela of ["itens", "planos", "processos", "config", "tipos_aviso", "respostas", ...(ouvePagamentos ? ["pagamentos"] : [])]) ouvir(tabela, "dono=eq." + dono, ev => aoVivo(tabela, ev));
    donosOuvidos = donasAceitas();
    for (const d of donosOuvidos ? donosOuvidos.split(",") : []) ouvir("itens", "dono=eq." + d, ev => aoVivo("itens", ev));
    for (const campo of ["dono", "convidado"]) ouvir("compartilhamentos", campo + "=eq." + dono, ev => aoVivo("compartilhamentos", ev));
    canal.subscribe();
  }
  async function recarregar() {
    const conta = dono;
    const marco = nToques;  // de antes de qualquer espera: o que mudar daqui em diante vale por cima da leitura
    /* nada de outra conta entra na memoria, no cache ou na fila desta: confere antes de pedir e antes de aplicar (a
       sessao pode mudar com os pedidos no ar) */
    if (await outraConta()) { await passarDeConta(); return false; }
    if (dono !== conta) return false;
    const mexeu = oQue => (toques.get(oQue) || 0) > marco;
    const [a, b, pr, c, t, resp, doAviso, dosPagamentos, dosPlanos, feitas, dasListas, feitasDasListas, comp, pess, aPagar, pagos, noLixo] = await Promise.all([
      cliente.from("itens").select("id,dados").in("lista", ATIVAS).limit(1000),
      cliente.from("planos").select("id,dados").order("mudado", { ascending: false }).limit(1000),
      cliente.from("processos").select("id,dados").order("mudado", { ascending: false }).limit(1000),
      cliente.from("config").select("dados").maybeSingle(),
      cliente.from("tipos_aviso").select("id,dados").limit(300),
      cliente.from("respostas").select("id,item,quando,resposta,ate,aplicar,em").order("em", { ascending: false }).limit(1000),
      // as dos avisos antes, a parte (como o Android): um "Ja vi" de 60 dias atras nao pode sair pela janela das 1000
      cliente.from("respostas").select("id,item,quando,resposta,ate,aplicar,em").like("item", "%:av%").order("em", { ascending: false }).limit(1000),
      // e as dos avisos de pagamento, pelo mesmo motivo (o Android tambem as le a parte)
      cliente.from("respostas").select("id,item,quando,resposta,ate,aplicar,em").like("item", "pag:%").order("em", { ascending: false }).limit(1000),
      // separadas da primeira: frescoEm depende de a leitura das listas ativas vir inteira
      cliente.from("itens").select("id,dados").in("lista", ["passo", "origem"]).order("mudado", { ascending: false }).limit(1000),
      cliente.from("itens").select("id,dados").eq("lista", "feito").not("dados->>plano", "is", null).order("mudado", { ascending: false }).limit(1000),
      // listas (filmes, ideias...): o item de lista e o ticado que ficou nela; a falha deles e tolerada, como a dos processos
      // o dono vem junto: o item de lista pode ser de outra pessoa (lista compartilhada comigo)
      cliente.from("itens").select("id,dono,dados").eq("lista", "colecao").order("mudado", { ascending: false }).limit(1000),
      cliente.from("itens").select("id,dados").eq("lista", "feito").not("dados->>colecao", "is", null).order("mudado", { ascending: false }).limit(1000),
      // compartilhamentos e pessoas: a falha deles e tolerada, como a dos processos (fica o que havia)
      cliente.from("compartilhamentos").select(COLUNAS_COMPARTILHAMENTO),
      cliente.from("pessoas").select("id,nome,email"),
      // pagamentos: as abertas, as pagas e as do Lixo em leituras separadas (as pagas antigas e o Lixo nao empurram as
      // abertas para fora das 1000; o Android tambem deixa o Lixo de fora); a falha deles e tolerada, como a dos processos
      cliente.from("pagamentos").select("id,dados").is("dados->>pagoEm", null).is("dados->>lixoEm", null).order("mudado", { ascending: false }).limit(1000),
      cliente.from("pagamentos").select("id,dados").not("dados->>pagoEm", "is", null).order("mudado", { ascending: false }).limit(1000),
      cliente.from("pagamentos").select("id,dados").not("dados->>lixoEm", "is", null).order("mudado", { ascending: false }).limit(1000),
    ]);
    if (await outraConta()) { await passarDeConta(); return false; }
    if (dono !== conta) return false;
    const erroDosPagamentos = aPagar.error || pagos.error || noLixo.error;
    if (erroDosPagamentos) {
      PV.pagamentosLidos = PV.pagamentosInteiros = false;
      console.warn("Plano de Voo: nao consegui ler os pagamentos; ficam os que ja estavam na tela.", erroDosPagamentos.message || erroDosPagamentos);
    }
    /* os processos ficam fora da conta: a tabela que falta (ou falha) nao pode fazer o app parecer sem internet */
    if ([a, b, c, t, resp, doAviso, dosPagamentos, dosPlanos, feitas].some(x => x.error)) {
      PV.frescoEm = 0;
      if (!PV.pronto && PV.erro !== TEXTO_PAUSADO) PV.erro = SEM_CONEXAO;  // ja dito "pausado": nao volta atras
      avisar();
      suspeitarDePausa();
      return false;
    }
    const aqui = PV.itens, planosDaqui = PV.planos, processosDaqui = PV.processos, pagamentosDaqui = PV.pagamentos, tiposDaqui = PV.tipos, respostasDaqui = PV.respostas;
    /* de quem e cada lista: os compartilhamentos e a configuracao (a minha lista com o mesmo id vale) antes dos itens */
    if (comp.error) console.warn("Plano de Voo: nao consegui ler os compartilhamentos; ficam os que ja estavam.", comp.error.message || comp.error);
    else PV.compartilhamentos = comp.data.map(daLinha);
    if (pess.error) console.warn("Plano de Voo: nao consegui ler os nomes das pessoas; ficam os que ja estavam.", pess.error.message || pess.error);
    else PV.pessoas = new Map(pess.data.map(x => [x.id, copia(x)]));
    PV.cfg = c.data ? copia(c.data.dados) : {};
    const donas = new Map(listasDeOutros().map(l => [l.id, l.dono]));
    PV.itens = new Map();
    /* as duas leituras das listas ficam fora da conta do erro: se falham, ficam as linhas que ja estavam na tela */
    for (const [leitura, e] of [[dasListas, it => it.lista === "colecao"], [feitasDasListas, it => it.lista === "feito" && !!it.colecao]]) {
      if (!leitura.error) continue;
      console.warn("Plano de Voo: nao consegui ler os itens das listas; ficam os que ja estavam na tela.", leitura.error.message || leitura.error);
      for (const [id, it] of aqui) if (e(it)) PV.itens.set(id, it);
    }
    for (const l of [...a.data, ...dosPlanos.data, ...feitas.data, ...(dasListas.error ? [] : dasListas.data), ...(feitasDasListas.error ? [] : feitasDasListas.data)]) {
      if (l.dono && l.dono !== dono) {  // de outra pessoa: so o da lista que ela compartilhou comigo
        if (!linhaAlheiaVale(l, donas)) continue;
        PV.donoDe.set(l.id, l.dono);
      }
      const x = copia(l.dados);
      // mudou de lista entre uma leitura e outra: veio duas vezes
      if (!mexeu("i:" + l.id)) adotar(PV.itens.has(l.id) ? juntarItem(PV.itens.get(l.id), x) : x);
      else if (aqui.has(l.id)) adotar(juntarItem(x, aqui.get(l.id)));
    }
    for (const [id, it] of aqui) if (mexeu("i:" + id) && !PV.itens.has(id)) PV.itens.set(id, it);
    PV.planos = new Map();
    for (const l of b.data) {
      const daqui = planosDaqui.get(l.id);
      if (!mexeu("p:" + l.id)) PV.planos.set(l.id, copia(l.dados));
      else if (daqui) PV.planos.set(l.id, (daqui.mudado || 0) >= (l.dados.mudado || 0) ? daqui : copia(l.dados));
    }
    for (const [id, p] of planosDaqui) if (mexeu("p:" + id) && !PV.planos.has(id)) PV.planos.set(id, p);
    if (pr.error) console.warn("Plano de Voo: nao consegui ler os processos; ficam os que ja estavam na tela.", pr.error.message || pr.error);
    else {
      PV.processos = new Map();
      for (const l of pr.data) {
        const daqui = processosDaqui.get(l.id);
        if (!mexeu("pr:" + l.id)) PV.processos.set(l.id, copia(l.dados));
        else if (daqui) PV.processos.set(l.id, (daqui.mudado || 0) >= (l.dados.mudado || 0) ? daqui : copia(l.dados));
      }
      for (const [id, p] of processosDaqui) if (mexeu("pr:" + id) && !PV.processos.has(id)) PV.processos.set(id, p);
    }
    if (!erroDosPagamentos) {
      PV.pagamentos = new Map();
      for (const l of [...aPagar.data, ...pagos.data, ...noLixo.data]) {
        // mudou aqui durante a leitura: a versao daqui, se nao e mais velha (e o que apaguei nao volta)
        const daqui = pagamentosDaqui.get(l.id);
        const x = !mexeu("pa:" + l.id) ? copia(l.dados) : daqui && ((daqui.mudado || 0) >= (l.dados.mudado || 0) ? daqui : copia(l.dados));
        // pago entre uma leitura e outra: veio duas vezes, fica a mais nova
        if (x && !(PV.pagamentos.has(l.id) && (PV.pagamentos.get(l.id).mudado || 0) > (x.mudado || 0))) PV.pagamentos.set(l.id, x);
      }
      for (const [id, p] of pagamentosDaqui) if (mexeu("pa:" + id) && !PV.pagamentos.has(id)) PV.pagamentos.set(id, p);
      PV.pagamentosLidos = true;
      PV.pagamentosInteiros = aPagar.data.length < 1000;  // abertas cortadas: a ausencia de um pagamento nao prova nada
      temPagamentos = true;
    }
    PV.tipos = new Map();
    for (const l of t.data) porTipo(l.id, l.dados);
    for (const [id, dados] of tiposDaqui) if (mexeu("t:" + id)) porTipo(id, dados);
    PV.respostas = new Map();
    for (const [k, linha] of respostasDaqui) if (mexeu("r:" + k)) porResposta(linha);
    for (const l of [...resp.data, ...doAviso.data, ...dosPagamentos.data]) porResposta(copia(l));  // da mais nova para a mais velha: fica a mais nova
    aplicarFila();
    esquecerListasQueSairam();  // e o donoDe do item que nao veio mais
    /* as donas das listas aceitas mudaram sem o evento ao vivo (o aparelho dormia, ou aceitou em outro), ou os pagamentos
       passaram a ser lidos: escuta de novo */
    if (canal && (donasAceitas() !== donosOuvidos || temPagamentos !== ouvePagamentos)) escutar();
    PV.frescoEm = a.data.length < 1000 ? agora() : 0;  // lista cortada nao prova que uma tarefa sumiu
    PV.leuEm = agora();
    PV.pronto = true;
    /* a leitura boa apaga o aviso; o recado de uma recusa so na leitura seguinte: o voltouRede envia e logo le, e ele
       sumiria antes de ser visto */
    const seguraRecado = !!recadoDaRecusa && PV.erro === recadoDaRecusa;
    recadoDaRecusa = "";
    if (!seguraRecado) PV.erro = "";
    sondouPausa = false; leiturasBoas++;
    salvarCache();
    avisar();
    await conferirCompartilhadas();
    return true;
  }

  /* ---- as funcoes do banco das listas compartilhadas ---- */
  /* Rejeita com Error(texto): o do banco, ou o de sem internet (a biblioteca devolve status 0 quando a rede falha). */
  async function chamar(nome, args) {
    let r;
    try { r = await cliente.rpc(nome, args); } catch (e) { throw new Error(SEM_INTERNET); }
    if (r && r.error) throw new Error(r.status === 0 || !r.error.message ? SEM_INTERNET : String(r.error.message));
    return r ? r.data : null;
  }
  /* o retrato da definicao da lista, que o convidado usa para monta-la */
  function retratoDe(listaId) {
    const L = listaPorId(listaId);
    return L ? { p_nome: L.nome, p_ver: L.ver, p_colunas: L.colunas } : { p_nome: "", p_ver: "tick", p_colunas: listaColunasPadrao() };
  }
  /* Le de novo compartilhamentos e pessoas (o que falhar fica como estava). */
  async function lerCompartilhados() {
    let comp, pess;
    if (await outraConta()) return passarDeConta();
    try {
      [comp, pess] = await Promise.all([cliente.from("compartilhamentos").select(COLUNAS_COMPARTILHAMENTO), cliente.from("pessoas").select("id,nome,email")]);
    } catch (e) { return; }
    if (!dono) return;  // saiu da conta enquanto lia
    if (!comp.error) PV.compartilhamentos = comp.data.map(daLinha);
    if (!pess.error) PV.pessoas = new Map(pess.data.map(x => [x.id, copia(x)]));
    esquecerListasQueSairam();
    salvarCache();
    avisar();
  }
  async function sairDoCompartilhamento(donoDaLista, listaId, convidado) {
    await chamar("sair_do_compartilhamento", { p_dono: donoDaLista, p_lista: listaId, p_convidado: convidado });
    await lerCompartilhados();
  }
  async function retratarLista(listaId) {
    if (!listaPorId(listaId)) return;  // a lista sumiu: quem cuida e conferirCompartilhadas (os convidados saem)
    await chamar("retratar_lista", Object.assign({ p_lista: listaId }, retratoDe(listaId)));
  }
  /* Conserta o que ficou para tras sem internet, nas minhas listas com convidado na lista (convite ou aceito): o retrato
     que mudou vai de novo; a lista que nao existe mais solta cada convidado. Erros engolidos: a proxima leitura tenta de novo. */
  async function conferirCompartilhadas() {
    if (!dono) return;
    const minhas = new Map(listasCompletas().map(l => [l.id, l])), retratadas = new Set();
    const igual = (c, L) => c.nome_lista === L.nome && c.ver === L.ver && JSON.stringify(listaColunasValidas(c.colunas)) === JSON.stringify(L.colunas);
    for (const c of PV.compartilhamentos.filter(x => x.dono === dono && (x.estado === "convite" || x.estado === "aceito"))) {
      const L = minhas.get(c.lista);
      try {
        if (!L) await sairDoCompartilhamento(dono, c.lista, c.convidado);
        else if (!retratadas.has(c.lista) && !igual(c, L)) { retratadas.add(c.lista); await retratarLista(c.lista); }
      } catch (e) { /* engolido */ }
    }
  }

  function desligarCanal() {
    if (canal && cliente.removeChannel) cliente.removeChannel(canal);
    canal = null; donosOuvidos = ""; temPagamentos = ouvePagamentos = false;
  }
  /* nada da conta anterior fica na memoria da pagina (sair, ou outra conta entrando) */
  function esquecerAMemoria() {
    desligarCanal();
    recadoDaRecusa = ""; falhou = false;
    retratos.limpar();
    toques.clear();
    primeiras.clear();
    PV.itens = new Map(); PV.planos = new Map(); PV.processos = new Map(); PV.cfg = {}; PV.pronto = false;
    PV.pagamentos = new Map();
    PV.tipos = new Map(); PV.respostas = new Map(); PV.frescoEm = 0; PV.leuEm = 0;
    PV.arquivo = []; PV.arquivoJanela = null; PV.erro = ""; PV.pendentes = 0;
    PV.compartilhamentos = []; PV.pessoas = new Map(); PV.donoDe = new Map();
    URLS_DE_FOTO.clear();
  }

  const banco = {
    nuvem: true,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      let quem = null;
      try { quem = await sessao.obter(); } catch (e) { quem = null; }
      if (!quem) { PV.precisaEntrar = true; PV.pronto = false; avisar(); return; }
      const anterior = contaDaFila();  // o que se gravou abrindo ja e desta conta: fica na memoria
      dono = quem.usuario;
      PV.eu = dono;  // antes de tudo: sem ele, listasDeOutros() fica vazia e esquecerListasQueSairam() tiraria todo item alheio
      PV.precisaEntrar = false;
      PV.email = quem.email;
      const guardado = ler(CHAVE_CACHE, null);
      migrarFila(guardado && guardado.dono);  // antes de o cache passar a ser de quem entrou
      /* outra conta neste aparelho (ou nesta pagina): nada da anterior fica na memoria, mesmo que a leitura falhe */
      const trocou = (anterior && anterior !== dono) || (guardado && guardado.dono !== dono);
      // sem conta antes (saiu): tambem limpa o que um pedido atrasado ainda pos na memoria
      if (trocou || !anterior) esquecerAMemoria();
      if (trocou) PV.pagamentosLidos = PV.pagamentosInteiros = false;
      if (guardado && guardado.dono === dono) {  // abre na hora com o que tinha; o banco atualiza logo depois
        PV.itens = new Map();
        PV.tipos = new Map(guardado.tipos || []);
        PV.respostas = new Map();
        for (const x of guardado.respostas || []) porResposta(x);
        PV.compartilhamentos = guardado.compartilhamentos || [];  // cache de antes das listas compartilhadas nao tem as tres
        PV.pessoas = new Map(guardado.pessoas || []);
        PV.donoDe = new Map(guardado.donoDe || []);
        for (const i of guardado.itens) adotar(i);
        PV.planos = new Map(guardado.planos.map(p => [p.id, p]));
        PV.processos = new Map((guardado.processos || []).map(p => [p.id, p]));  // cache de antes dos processos nao tem a chave
        PV.pagamentos = new Map((guardado.pagamentos || []).map(p => [p.id, p]));  // idem, dos pagamentos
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
    /* Le o banco de novo. true = deu certo, e por 30 s os dados servem de prova para parar um aviso. */
    async atualizar() { if (!dono) return false; try { return await recarregar(); } catch (e) { PV.frescoEm = 0; return false; } },
    dadosFrescos() { return PV.frescoEm > 0 && agora() - PV.frescoEm <= VALIDADE_DOS_DADOS; },
    /* o id do dono que esta na conta (null fora dela): as gravacoes guardadas no aparelho so sobem para ele */
    quem() { return dono; },
    idsPendentes() { return lerFila().filter(op => op.tabela === "itens" || op.tabela === "pagamentos").map(op => op.id); },
    /* a fila desta conta (o MCP a le) e a saida dela sem subir nada (o MCP, com a IA desligada) */
    fila() { return lerFila().slice(); },
    esvaziarFila() { gravarFila([]); },
    /* porAdiar: a data mudou pelo Adiar, e nao porque ele a trocou a mao. soSeNovo: veja criarItem.
       Item de outra pessoa (o que ja e dela, ou o novo na lista dela) sobe na linha dela, e so se continua item comum da
       mesma lista dela; senao lanca antes de mudar qualquer coisa. */
    item(it, { porAdiar = false, soSeNovo = false } = {}) {
      const deQuem = PV.donoDe.get(it.id) || (it.colecao ? donoDaLista(it.colecao) : null), alheio = !!deQuem && deQuem !== dono;
      if (alheio && (!itemComum(it) || donoDaLista(it.colecao) !== deQuem)) throw new Error(CP_ITEM_ALHEIO);
      if (alheio) PV.donoDe.set(it.id, deQuem);
      const fim = retratos.antesDeGravar(it, porAdiar);
      tocar("i:" + it.id);
      it.mudado = depoisDe(it.mudado);
      if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id);
      PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i));
      enfileirar(Object.assign({ tabela: "itens", id: it.id, dados: copia(it) }, soSeNovo ? { soSeNovo } : {},
        alheio ? { dono: deQuem, nomeLista: listaPorId(it.colecao).nome } : {}));
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    /* Cria um item de id fixo. Se ele ja existe (aqui ou no banco, mesmo editado), nada muda. */
    criarItem(it) { if (!PV.itens.has(it.id)) this.item(it, { soSeNovo: true }); },
    resposta(r) {
      const linha = novaResposta(contaDaFila(), r);
      porResposta(linha);
      tocar("r:" + chaveDoLembrete(linha));
      if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete(linha));  // no app, cala o aviso ja
      enfileirar({ tabela: "respostas", id: linha.id, dados: linha });
    },
    tipo(id, plano) {
      const dados = Object.assign(copia(plano), { mudado: Math.max(agora(), ((PV.tipos.get(id) || {}).mudado || 0) + 1) });
      PV.tipos.set(id, dados);
      tocar("t:" + id);
      enfileirar({ tabela: "tipos_aviso", id, dados: copia(dados) });
    },
    /* As respostas que ainda estao na fila do Android: aparecem na tela, mas quem manda para o banco e ele. */
    respostasDoAparelho(linhas) {
      doAparelho = copia(linhas) || [];
      for (const resp of doAparelho) {
        porResposta(resp);
        const it = PV.itens.get(resp.item);
        if (it) adotar(it);
      }
      if (!dono || !PV.pronto) return;  // ainda nao abriu: gravar agora apagaria o que esta guardado; ligar() aplica
      salvarCache();
      avisar();
    },
    async existeItem(id) {
      if (PV.itens.has(id)) return true;
      const r = await cliente.from("itens").select("id").eq("id", id).limit(1);
      return !!(r.data && r.data.length);
    },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) {
      /* item de outra pessoa nao se apaga de vez (o banco apagaria zero linhas, sem erro, e ele voltaria na leitura): vai
         para o lixo, que e da dona da lista. E o "Desfazer" logo depois de guardar um item novo na lista dela. */
      if (PV.donoDe.has(id)) {
        const it = PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
        if (it) this.item(Object.assign(copia(it), { lista: "lixo", eraItem: true }));
        return;
      }
      const fim = retratos.antesDeApagar(id);
      tocar("i:" + id);
      PV.itens.delete(id);
      PV.arquivo = PV.arquivo.filter(i => i.id !== id);
      enfileirar({ tabela: "itens", id, apagar: true });
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    plano(p) {
      completarRota(p);
      tocar("p:" + p.id);
      p.mudado = depoisDe(Math.max(p.mudado || 0, (PV.planos.get(p.id) || {}).mudado || 0));
      PV.planos.set(p.id, p);
      enfileirar({ tabela: "planos", id: p.id, dados: copia(p) });
    },
    apagarPlano(id) { tocar("p:" + id); PV.planos.delete(id); enfileirar({ tabela: "planos", id, apagar: true }); },
    processo(p) {
      tocar("pr:" + p.id);
      p.mudado = depoisDe(Math.max(p.mudado || 0, (PV.processos.get(p.id) || {}).mudado || 0));
      PV.processos.set(p.id, p);
      enfileirar({ tabela: "processos", id: p.id, dados: copia(p) });
    },
    apagarProcesso(id) { tocar("pr:" + id); PV.processos.delete(id); enfileirar({ tabela: "processos", id, apagar: true }); },
    pagamento(p) {
      tocar("pa:" + p.id);
      p.mudado = depoisDe(Math.max(p.mudado || 0, (PV.pagamentos.get(p.id) || {}).mudado || 0));
      PV.pagamentos.set(p.id, p);
      enfileirar({ tabela: "pagamentos", id: p.id, dados: copia(p) });
    },
    /* Pagamento de id fixo: se ja existe (aqui ou no banco, mesmo editado), nada muda la. */
    criarPagamento(p) {
      if (PV.pagamentos.has(p.id)) return;
      tocar("pa:" + p.id);
      p.mudado = depoisDe(p.mudado);
      PV.pagamentos.set(p.id, p);
      enfileirar({ tabela: "pagamentos", id: p.id, dados: copia(p), soSeNovo: true });
    },
    apagarPagamento(id) { tocar("pa:" + id); PV.pagamentos.delete(id); enfileirar({ tabela: "pagamentos", id, apagar: true }); },
    emLote,
    cfg(parcial) {
      PV.cfg = Object.assign({}, PV.cfg, parcial);
      /* so as chaves que mudaram: o banco junta chave por chave (juntar_cfg) */
      const conta = contaDaFila(), op = lerFila().find(o => o.tabela === "config" && o.id === conta);
      enfileirar({ tabela: "config", id: conta, dados: Object.assign({}, op && op.dados, copia(parcial)) });
    },
    /* O arquivo (feitos e lixo). Sem `desde`: os 500 mais recentes, num pedido so (Concluidos, Lixo, o Hangar...). Com
       `desde` (ms): tudo o que mudou de la para ca, de ARQUIVO_PAGINA em ARQUIVO_PAGINA, ate a pagina que vem curta ou
       ARQUIVO_PAGINAS paginas (a Performance: o mes passado inteiro nao cabe nos 500 quando o lixo entra junto). O id
       desempata o mudado igual (a arrumacao do dia grava muitos no mesmo ms): sem ele as paginas pulariam ou repetiriam
       linha. PV.arquivoJanela diz o que veio (dados.js). Na falha, ate no meio das paginas: PV.erro, e nada muda. */
    async buscarArquivo({ desde = null } = {}) {
      if (await outraConta()) return passarDeConta();
      const pedir = () => cliente.from("itens").select("id,dono,dados").in("lista", ["feito", "lixo"]);
      let linhas, janela = null;
      if (desde === null) {
        const r = await pedir().order("mudado", { ascending: false }).limit(500);
        if (r.error) { PV.erro = ERRO_DO_ARQUIVO; return; }
        linhas = r.data;
      } else {
        linhas = [];
        janela = { desde, completo: false };
        for (let k = 0; k < ARQUIVO_PAGINAS && !janela.completo; k++) {
          const r = await pedir().gte("mudado", new Date(desde).toISOString()).order("mudado", { ascending: false }).order("id", { ascending: true })
            .range(k * ARQUIVO_PAGINA, (k + 1) * ARQUIVO_PAGINA - 1);
          if (r.error) { PV.erro = ERRO_DO_ARQUIVO; return; }
          linhas.push(...r.data);
          janela.completo = r.data.length < ARQUIVO_PAGINA;
        }
      }
      const vistos = new Set();  // uma linha que mudou entre duas paginas pode vir duas vezes
      PV.arquivo = linhas.filter(l => (!l.dono || l.dono === dono) && !vistos.has(l.id) && vistos.add(l.id)).map(l => copia(l.dados));  // o lixo da lista compartilhada e da dona dela
      PV.arquivoJanela = janela;
      for (const i of PV.arquivo) retratos.guardar(i);
    },
    /* ---- o registro (historico): o banco anota sozinho; a pagina so le ----
       Do mais novo para o mais velho pelo id (a ordem em que o banco anotou); `antesDe` pagina pelo id.
       null = nao deu para ler (sem login, sem rede, sem a tabela): a tela diz "com internet". Nao entra
       no ao vivo nem no cache. */
    async historico({ tabela, alvo, antesDe, limite = 100 } = {}) {
      if (!dono) return null;
      try {
        let q = cliente.from("historico").select("id,tabela,alvo,acao,em,feito_em,aparelho,titulo,campos,origem,agente,via,lugar,quem");
        if (tabela) q = q.eq("tabela", tabela);
        if (alvo) q = q.eq("alvo", alvo);
        if (antesDe != null) q = q.lt("id", antesDe);
        const r = await q.order("id", { ascending: false }).limit(limite);
        return r && !r.error && Array.isArray(r.data) ? copia(r.data) : null;
      } catch (e) { return null; }
    },
    /* O menor id de um aparelho no registro inteiro: numera "PC 1", "PC 2" sempre do mesmo jeito.
       Guardado na memoria (uma leitura por aparelho); o que falhou nao fica guardado. */
    primeiraVezDoAparelho(aparelho) {
      if (!dono || typeof aparelho !== "string" || !aparelho) return Promise.resolve(null);
      if (!primeiras.has(aparelho)) {
        const pedido = (async () => {
          try {
            const r = await cliente.from("historico").select("id").eq("aparelho", aparelho).order("id", { ascending: true }).limit(1);
            const id = r && !r.error && Array.isArray(r.data) && r.data.length ? Number(r.data[0].id) : NaN;
            return Number.isFinite(id) ? id : null;
          } catch (e) { return null; }
        })();
        primeiras.set(aparelho, pedido);
        pedido.then(id => { if (id == null && primeiras.get(aparelho) === pedido) primeiras.delete(aparelho); });
      }
      return primeiras.get(aparelho);
    },
    /* ---- listas compartilhadas: so por funcao do banco ---- */
    async convidar(listaId, email) {
      await chamar("convidar", Object.assign({ p_lista: listaId, p_email: email }, retratoDe(listaId)));
      await lerCompartilhados();
    },
    async responderConvite(donoDaLista, listaId, aceitar) {
      await chamar("responder_convite", { p_dono: donoDaLista, p_lista: listaId, p_aceitar: !!aceitar });
      if (!aceitar) { await lerCompartilhados(); return; }
      try { await recarregar(); } catch (e) { PV.frescoEm = 0; }
      escutar();
    },
    sairDoCompartilhamento,
    retratarLista,
    async mudarMeuNome(nome) {
      await chamar("mudar_meu_nome", { p_nome: nome });
      await lerCompartilhados();
    },
    conferirCompartilhadas,
    /* ---- atalho do iPhone: a chave so vive no banco; aqui nada se guarda ---- */
    gerarChaveEntrada() { return chamar("gerar_chave_entrada", {}); },
    estadoChaveEntrada() { return chamar("estado_chave_entrada", {}); },
    async apagarChaveEntrada() { await chamar("apagar_chave_entrada", {}); },
    /* ---- entrar e sair ---- */
    async enviarCodigo(email) { await sessao.enviarCodigo(email); },
    async confirmarCodigo(email, codigo) {
      await sessao.confirmarCodigo(email, codigo);
      await this.ligar();
    },
    async sair() {
      desligarCanal();
      await sessao.sair();
      gravarFila([]);
      gravar(CHAVE_CACHE, null);
      dono = null;
      saiu = true;
      doAparelho = [];
      esquecerAMemoria();
      PV.pagamentosLidos = PV.pagamentosInteiros = true;
      PV.email = ""; PV.eu = null; PV.precisaEntrar = true;
      avisar();
    },
    /* ---- fotos (bucket privado "fotos", pasta do dono) ---- */
    fotos: {
      /* Sem tipo (o navegador nao reconheceu o arquivo): application/octet-stream e a extensao do proprio arquivo, so letras
         e numeros (senao bin), como o app Android faz. Com tipo, a extensao vem do tipo. */
      async upload(blob) {
        const proprio = String(blob.type || ""), tipo = proprio || "application/octet-stream";
        const doNome = (/\.([^./\\]+)$/.exec(String(blob.name || "")) || [])[1] || "";
        const ext = proprio ? (proprio.split("/")[1] || "bin").replace("jpeg", "jpg").replace("+xml", "")
          : doNome.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
        const caminho = `${dono}/${novoId()}.${ext}`;
        const r = await cliente.storage.from("fotos").upload(caminho, blob, { contentType: tipo, upsert: false });
        if (r.error) throw r.error;
        return { id: caminho };
      },
      async url(caminho) {
        const guardada = URLS_DE_FOTO.get(caminho);
        if (guardada && guardada.vale > Date.now()) return guardada.url;
        /* foto HEIC (Samsung "alta eficiencia"): navegador e app nao a mostram, o Supabase converte */
        const opcoes = /\.hei[cf]$/i.test(caminho) ? { transform: { width: 2000, resize: "contain" } } : undefined;
        const r = await cliente.storage.from("fotos").createSignedUrl(caminho, 3600, opcoes);
        if (r.error) throw r.error;
        URLS_DE_FOTO.set(caminho, { url: r.data.signedUrl, vale: Date.now() + 50 * 60000 });
        return r.data.signedUrl;
      },
    },
  };
  return banco;
}
const URLS_DE_FOTO = new Map();

/* Sem banco (previa aberta direto do disco): roda so no navegador, com os exemplos. */
const LOCAL_NAO_COMPARTILHA = "No modo local não dá para compartilhar.";
const ajAtSemBanco = "O atalho do iPhone precisa do banco: entre na sua conta.";
function criarBancoLocal() {
  const CHAVE = "plano-de-voo:v1";
  let avisar = () => {};
  const retratos = criarRetratos();
  let emLoteLocal = false;
  const gravarLocal = () => {
    if (emLoteLocal) return;
    try { localStorage.setItem(CHAVE, JSON.stringify({ itens: [...PV.itens.values()], planos: [...PV.planos.values()], processos: [...PV.processos.values()], pagamentos: [...PV.pagamentos.values()], cfg: PV.cfg, tipos: [...PV.tipos], respostas: [...PV.respostas] })); } catch (e) { /* sem armazenamento */ }
  };
  return {
    nuvem: false,
    async ligar(aoMudar) {
      avisar = aoMudar || avisar;
      PV.local = true;
      let salvo = null;
      try { salvo = JSON.parse(localStorage.getItem(CHAVE) || "null"); } catch (e) { salvo = null; }
      const origem = salvo && (salvo.itens.length || salvo.planos.length || (salvo.processos || []).length || (salvo.pagamentos || []).length) ? salvo : EXEMPLOS();
      PV.itens = new Map(origem.itens.map(i => [i.id, i]));
      PV.planos = new Map(origem.planos.map(p => [p.id, p]));
      PV.processos = new Map((origem.processos || []).map(p => [p.id, p]));
      PV.pagamentos = new Map((origem.pagamentos || []).map(p => [p.id, p]));
      PV.cfg = origem.cfg || {};
      PV.tipos = new Map(origem.tipos || []);
      PV.respostas = new Map(origem.respostas || []);
      for (const i of PV.itens.values()) retratos.guardar(i);
      PV.pronto = true;
      avisar();
    },
    async voltouRede() {},
    async atualizar() { return true; },
    dadosFrescos() { return true; },
    quem() { return "local"; },
    item(it, { porAdiar = false } = {}) {
      const fim = retratos.antesDeGravar(it, porAdiar);
      it.mudado = agora(); PV.itens.set(it.id, it); gravarLocal();
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    criarItem(it) { if (!PV.itens.has(it.id)) this.item(it); },
    resposta(r) { PV.respostas.set(chaveDoLembrete(r), novaResposta("local", r)); gravarLocal(); },
    tipo(id, plano) { PV.tipos.set(id, Object.assign(copia(plano), { mudado: agora() })); gravarLocal(); },
    respostasDoAparelho() {},
    async existeItem(id) { return PV.itens.has(id); },
    async gravarItem(it) { this.item(it); },
    apagarItem(id) {
      const fim = retratos.antesDeApagar(id);
      PV.itens.delete(id); PV.arquivo = PV.arquivo.filter(i => i.id !== id); gravarLocal();
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    plano(p) { completarRota(p); p.mudado = agora(); PV.planos.set(p.id, p); gravarLocal(); },
    apagarPlano(id) { PV.planos.delete(id); gravarLocal(); },
    processo(p) { p.mudado = agora(); PV.processos.set(p.id, p); gravarLocal(); },
    apagarProcesso(id) { PV.processos.delete(id); gravarLocal(); },
    pagamento(p) { p.mudado = agora(); PV.pagamentos.set(p.id, p); gravarLocal(); },
    criarPagamento(p) { if (!PV.pagamentos.has(p.id)) this.pagamento(p); },
    apagarPagamento(id) { PV.pagamentos.delete(id); gravarLocal(); },
    emLote(fn) {
      if (emLoteLocal) return fn();
      emLoteLocal = true;
      try { return fn(); } finally { emLoteLocal = false; gravarLocal(); }
    },
    cfg(parcial) { PV.cfg = Object.assign({}, PV.cfg, parcial); gravarLocal(); },
    /* aqui o aparelho tem tudo: o `desde` da Performance nao muda nada, e o arquivo vem inteiro (desde o comeco) */
    async buscarArquivo() { PV.arquivo = [...PV.itens.values()].filter(i => i.lista === "feito" || i.lista === "lixo"); PV.arquivoJanela = { desde: 0, completo: true }; },
    /* a previa nao tem banco: o Historico e o Registro dizem "com internet" */
    historico() { return Promise.resolve(null); },
    primeiraVezDoAparelho() { return Promise.resolve(null); },
    async enviarCodigo() {}, async confirmarCodigo() {}, async sair() {},
    idsPendentes() { return []; },
    fila() { return []; },
    esvaziarFila() {},
    /* sem banco nao ha com quem compartilhar */
    async convidar() { throw new Error(LOCAL_NAO_COMPARTILHA); },
    async responderConvite() { throw new Error(LOCAL_NAO_COMPARTILHA); },
    async sairDoCompartilhamento() { throw new Error(LOCAL_NAO_COMPARTILHA); },
    async retratarLista() { throw new Error(LOCAL_NAO_COMPARTILHA); },
    async mudarMeuNome() { throw new Error(LOCAL_NAO_COMPARTILHA); },
    async conferirCompartilhadas() {},
    async estadoChaveEntrada() { return null; },
    async gerarChaveEntrada() { throw new Error(ajAtSemBanco); },
    async apagarChaveEntrada() { throw new Error(ajAtSemBanco); },
    fotos: null,
  };
}

const SESSAO_DO_APP = pluginDoApp() && typeof NUVEM !== "undefined" ? sessaoNativa(pluginDoApp(), { url: NUVEM.url, chave: NUVEM.chave }) : null;
const Banco = (typeof window !== "undefined" && window.supabase && typeof NUVEM !== "undefined")
  ? criarBanco(window.supabase.createClient(NUVEM.url, NUVEM.chave, SESSAO_DO_APP
      ? { accessToken: () => SESSAO_DO_APP.token() }  // no app, o token vem do Android
      : { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: CHAVE_SESSAO } }),
    window.localStorage, SESSAO_DO_APP ? { sessao: SESSAO_DO_APP } : {})
  : criarBancoLocal();
