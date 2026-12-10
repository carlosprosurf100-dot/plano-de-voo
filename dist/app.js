"use strict";
/* Endereco do banco e chave PUBLICA (anon). Publica por desenho: quem protege os dados e a RLS. */
const NUVEM = { url: "https://nuwspqbuemkwinrfwqri.supabase.co", chave: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im51d3NwcWJ1ZW1rd2lucmZ3cXJpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTI5MTcsImV4cCI6MjExMTM4ODkxN30.GyPGE-08GCWXyU_Tho32nS_kdpGAg8v4WH22lT-ROJQ" };

const TIPOS_PADRAO = {"lembrete": {"nome": "Lembrete", "simbolo": "sino", "passos": [{"espera": 0, "jeito": "bipar", "bipes": 1}, {"espera": 5, "jeito": "bipar", "bipes": 2}, {"espera": 5, "jeito": "bipar", "bipes": 3}], "repetir": {"espera": 15, "vezes": 0}}, "urgente": {"nome": "Urgente", "simbolo": "sirene", "passos": [{"espera": 0, "jeito": "vibrar", "bipes": 0}, {"espera": 1, "jeito": "vibrar", "bipes": 0}, {"espera": 1, "jeito": "bipar", "bipes": 1}, {"espera": 1, "jeito": "bipar", "bipes": 1}, {"espera": 1, "jeito": "furar", "bipes": 1}, {"espera": 1, "jeito": "furar", "bipes": 2}, {"espera": 1, "jeito": "furar", "bipes": 3}, {"espera": 1, "jeito": "furar", "bipes": 4}, {"espera": 1, "jeito": "furar", "bipes": 5}, {"espera": 1, "jeito": "furar", "bipes": 6}, {"espera": 1, "jeito": "furar", "bipes": 7}, {"espera": 1, "jeito": "furar", "bipes": 8}, {"espera": 1, "jeito": "furar", "bipes": 9}, {"espera": 1, "jeito": "furar", "bipes": 10}], "repetir": {"espera": 15, "vezes": 3}}, "um": {"nome": "Um aviso só", "simbolo": "sino", "passos": [{"espera": 0, "jeito": "bipar", "bipes": 1}], "repetir": {"espera": 15, "vezes": 0}}};
"use strict";
/* Dados do Plano de Voo: o que existe, onde fica guardado e como muda.
   Guardado na parte PRIVADA do banco da pagina (data/users/<id>/pv), que so o
   proprio dono le; o PC e o celular enxergam os mesmos dados. Sem banco (pagina
   aberta fora do Claude) roda em modo local, no navegador. */

const PV = { itens: new Map(), planos: new Map(), cfg: {}, arquivo: [], pronto: false, local: false, erro: "",
  precisaEntrar: false, email: "", pendentes: 0,
  tipos: new Map(), respostas: new Map(), frescoEm: 0, leuEm: 0 };  // tipos de aviso; "item@quando" -> resposta; quando o banco foi lido inteiro
const ATIVAS = ["entrada", "proximas", "aguardando", "umdia", "referencia"];

const agora = () => Date.now();
const novoId = () => agora().toString(36) + Math.random().toString(36).slice(2, 7);
const dois = n => String(n).padStart(2, "0");
const diaISO = (d = new Date()) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const inicioDoDia = () => new Date(new Date().setHours(0, 0, 0, 0)).getTime();
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* O banco entrega os dados CONGELADOS (nao se altera no lugar). A pagina altera itens e
   planos no lugar antes de gravar, entao todo dado lido do banco passa por uma copia.
   Sem isso, concluir, editar e jogar no lixo falhavam em silencio (defeito de 27/11/2026). */
const copia = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
/* Links https do titulo e da nota (o que veio do Compartilhar), sem repetir e sem a pontuacao do fim. */
function linksDoItem(it) {
  const achados = `${it.titulo || ""}\n${it.nota || ""}`.match(/https:\/\/[^\s<>"]+/g) || [];
  return [...new Set(achados.map(u => u.replace(u.includes("(") ? /[.,;:!?'…]+$/ : /[.,;:!?'…)\]]+$/, "")))].slice(0, 5);
}
function blocoLinks(it) {
  const links = linksDoItem(it);
  if (!links.length) return "";
  return `<div class="links">${links.map(u => `<a class="bt" href="${esc(u)}" target="_blank" rel="noopener">Abrir ${esc(u.slice(8).split(/[/?#]/)[0].replace(/^www\./, "").slice(0, 40))}</a>`).join("")}</div>`;
}
const linkSeguro = u => (typeof u === "string" && u.startsWith("https://") ? u : "");

function dataCurta(iso) {
  if (!iso) return "";
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  const dt = new Date(a, m - 1, d), hoje = inicioDoDia(), dif = Math.round((dt.getTime() - hoje) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif === -1) return "ontem";
  return `${dois(d)}/${dois(m)}${a !== new Date().getFullYear() ? "/" + String(a).slice(2) : ""}`;
}
function quandoCurto(iso) {
  if (!iso) return "";
  const hora = String(iso).slice(11, 16);
  return dataCurta(iso) + (hora ? " " + hora : "");
}

function novoItem(campos) {
  const i = Object.assign({ id: novoId(), titulo: "", nota: "", lista: "entrada", hoje: null, sapo: false, contexto: "", contextos: [],
    urgente: false, importante: false, minutos: null, dia: null, quando: null, quem: "", plano: null, escala: null, fotos: [],
    criado: agora(), mudado: agora(), feitoEm: null, agenda: "" }, campos);
  if (campos && campos.contexto && !("contextos" in campos)) porLugares(i, [campos.contexto]);  // contexto == contextos[0], tambem nos exemplos
  return i;
}
function novoPlano(campos) {
  return Object.assign({ id: novoId(), destino: "", porque: "", data: null, rumo: "", escalas: [], chega: [], tempestades: [], diario: [],
    estado: "em_voo", criado: agora(), mudado: agora() }, campos);
}

/* ---- leituras ---- */
const itensDe = lista => [...PV.itens.values()].filter(i => i.lista === lista).sort((a, b) => b.criado - a.criado);
const abertos = lista => itensDe(lista).filter(i => !i.feitoEm);
/* Tres datas independentes: `hoje` (a estrela), `dia` (dia marcado, sem tocar) e `quando` (lembrete,
   com hora, que toca). E de hoje o que tem a estrela ou cujo dia ja chegou. */
/* Planejada para depois de hoje: o lembrete, o dia marcado ou a estrela ja estao num dia que ainda nao chegou. */
const planejadaParaDepois = (i, hoje = diaISO()) => !!((i.quando && String(i.quando).slice(0, 10) > hoje) || (i.dia && i.dia > hoje) || (i.hoje && i.hoje > hoje));
/* A estrela de hoje manda. Uma estrela velha ou um dia que ja chegou so valem se nada a planejou para depois:
   o lembrete adiado para amanha tira a tarefa de hoje (09/12/2026). O prazo que chegou puxa por conta propria (fila.js). */
const marcadaParaHoje = i => { const h = diaISO(); return i.hoje === h || (!!((i.hoje && i.hoje < h) || (i.dia && i.dia <= h)) && !planejadaParaDepois(i, h)); };
const ehDeHoje = i => (marcadaParaHoje(i) || venceHoje(i, agora())) && ATIVAS.includes(i.lista) && i.lista !== "referencia";
function listaDeHoje() {
  return [...PV.itens.values()].filter(ehDeHoje)
    .sort((a, b) => (!!a.feitoEm - !!b.feitoEm) || (b.sapo - a.sapo) || (a.criado - b.criado));
}
/* Com data: todo lembrete e todo dia marcado que ainda nao chegou; com os dois, vale o primeiro. */
const primeiraData = i => [i.quando, i.dia && i.dia > diaISO() ? i.dia : null].filter(Boolean).map(String).sort()[0] || "";
const agendados = () => [...PV.itens.values()].filter(i => primeiraData(i) && !i.feitoEm && ATIVAS.includes(i.lista))
  .sort((a, b) => primeiraData(a).localeCompare(primeiraData(b)));
const planosVivos = () => [...PV.planos.values()].filter(p => p.estado === "em_voo").sort((a, b) => b.criado - a.criado);

/* Dados de exemplo: so aparecem no modo local, quando ainda nao ha nada. */
function EXEMPLOS() {
  const hoje = diaISO(), p = "ex-plano", e1 = "ex-e1", e2 = "ex-e2", e3 = "ex-e3", daqui = dias => diaISO(new Date(agora() + dias * 864e5));
  const it = c => novoItem(Object.assign({ exemplo: true }, c));
  return {
    cfg: { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex-sub", nome: "Exames" }] },
      /* a grade de hoje existe mesmo no fim de semana, para a previa mostrar o Hoje em blocos */
      ["grade." + new Date(agora()).getDay()]: GRADE_DE_FABRICA.map(b => Object.assign({}, b)) },
    itens: [
      it({ id: "ex-1", titulo: "Exemplo: ideia de vitrine nova para o site", lista: "entrada" }),
      it({ id: "ex-2", titulo: "Exemplo: print do concorrente que vi no Instagram", lista: "entrada" }),
      it({ id: "ex-3", titulo: "Exemplo: ligar para a transportadora", lista: "proximas", hoje, sapo: true, contexto: "celular", minutos: 10, urgente: true, importante: true, quando: hoje + "T10:00" }),
      it({ id: "ex-4", titulo: "Exemplo: revisar preços da coleção nova", lista: "proximas", hoje, contexto: "pc", minutos: 45, importante: true, prazo: hoje,
        subtarefas: [{ id: "ex-s1", texto: "Separar a planilha de custos", feito: agora() }, { id: "ex-s2", texto: "Comparar com o preço do concorrente", feito: null }] }),
      it({ id: "ex-5", titulo: "Exemplo: escolher 3 fornecedores para pedir amostra", lista: "proximas", contexto: "pc", minutos: 30, plano: p, escala: e1, importante: true }),
      it({ id: "ex-8", titulo: "Exemplo: enviar as medidas das modelos", lista: "proximas", dia: daqui(6), plano: p, escala: e1 }),
      it({ id: "ex-9", titulo: "Exemplo: pedir as peças-piloto", lista: "passo", plano: p, escala: e2 }),
      it({ id: "ex-10", titulo: "Exemplo: testar o tecido", lista: "passo", plano: p, escala: e2 }),
      it({ id: "ex-11", titulo: "Exemplo: comparar preço e prazo", lista: "passo", plano: "ex-voo", escala: "ex-v2" }),
      it({ id: "ex-12", titulo: "Exemplo: marcar o check-up", lista: "proximas", rota: "saude", sub: "ex-sub", milhas: 500, prazo: daqui(1), minutos: 15 }),
      it({ id: "ex-13", titulo: "Exemplo: arrumar a gaveta de cabos", lista: "proximas", contexto: "casa", minutos: 20, hoje, bloco: { dia: hoje, id: "h1430" } }),
      it({ id: "ex-6", titulo: "Exemplo: resposta do contador sobre o DAS", lista: "aguardando", quem: "Contador" }),
      it({ id: "ex-7", titulo: "Exemplo: curso de fotografia de produto", lista: "umdia" }),
      it({ id: "ex-anot", titulo: "Exemplo: resultado do colesterol", lista: "referencia", rota: "saude", sub: "ex-sub", nota: "Pedir 2ª via no laboratório" }),
    ],
    planos: [novoPlano({
      id: p, exemplo: true, destino: "Exemplo: lançar a linha própria de lingerie", porque: "Margem maior e marca que é nossa",
      rumo: "Crescer a empresa", rota: "trabalho", data: null, chega: [{ plano: "ex-destino", escala: null }],
      escalas: [{ id: e1, nome: "Fornecedor escolhido", feita: false }, { id: e2, nome: "Peças-piloto aprovadas", feita: false, data: daqui(45) }, { id: e3, nome: "Fotos e anúncios prontos", feita: false }],
      tempestades: [{ id: "ex-t1", nome: "Amostra chega com defeito", escala: e2, planoB: "Ter um segundo fornecedor aquecido", resolvida: false }],
      diario: [{ t: agora(), texto: "Plano criado de trás para frente: do lançamento até o primeiro passo." }],
    }), novoPlano({
      id: "ex-destino", exemplo: true, final: true, rota: "trabalho", destino: "Exemplo: empresa com o dobro do lucro",
    }), novoPlano({
      id: "ex-voo", exemplo: true, destino: "Exemplo: amostras comparadas", rumo: "Crescer a empresa", chega: [{ plano: p, escala: e1 }],
      escalas: [{ id: "ex-v1", nome: "Amostras pedidas", feita: true }, { id: "ex-v2", nome: "Amostras recebidas", feita: false }],
    }), novoPlano({
      id: "ex-rascunho", exemplo: true, estado: "rascunho", destino: "Exemplo: marca registrada", rumo: "Crescer a empresa", chega: [{ plano: p, escala: e3 }],
    })],
  };
}

"use strict";
/* Regras dos avisos insistentes, sem tela e sem rede (testadas em testes/avisos.test.mjs).

   - Plano de aviso = { nome, simbolo, passos: [{ espera, jeito, bipes }], repetir: { espera, vezes } }.
   - Lembrete = a tarefa + o dia e a hora dela (a "chave"). Mudou a hora, e outro lembrete.
   - Marcas = quando o dia e a hora, e a conclusao, foram mudados DE PROPOSITO pela ultima vez. E com
     elas que uma ficha velha salva depois nao desfaz um Adiar ou um Feito. O banco junta do mesmo
     jeito (juntar_item, em supabase/esquema.sql); mudou aqui, muda la.
   - TIPOS_PADRAO vem de tipos-padrao.json, o mesmo arquivo do app Android e do Ditado. */

const JEITOS = ["vibrar", "bipar", "furar"];  // os dois primeiros respeitam o silencioso
const LIMITES = { avisos: 20, espera: 120, bipes: 20, vezes: 10, esperaRepetir: 240, total: 720, nome: 40 };
const JANELA_DO_AVISO = 12 * 3600000;

/* ---------- dia e hora ---------- */
function msDoQuando(quando) {
  if (!quando) return -1;
  const s = String(quando), t = s.length >= 16 ? s.slice(0, 16) : s.slice(0, 10) + "T09:00";  // so a data: vale 9h
  const ms = new Date(t).getTime();  // sem fuso no texto = hora do aparelho
  return isNaN(ms) ? -1 : ms;
}
const chaveDoLembrete = it => it.item !== undefined ? it.item + "@" + it.quando : it.id + "@" + it.quando;
/* As 14h, marcar 8h nao toca. E diferente do lembrete que chegou atrasado ao aparelho. */
function escolhidoAntes(it) {
  const hora = msDoQuando(it.quando);
  return hora >= 0 && ((it.marcas && it.marcas.quando) || it.criado || 0) <= hora;
}
function adiarPara(quando, opcao, agoraMs) {
  const texto = d => `${diaISO(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
  if (opcao === "amanha") {
    const d = new Date(agoraMs), q = String(quando || "");
    d.setDate(d.getDate() + 1);
    return diaISO(d) + "T" + (q.length >= 16 ? q.slice(11, 16) : "09:00");
  }
  return texto(new Date(Math.ceil((agoraMs + Number(opcao) * 60000) / 60000) * 60000));
}

/* ---------- tipos de aviso ---------- */
const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
/* Erro na sequencia (nao olha o nome); "" se esta certa. */
function erroDoPlano(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.passos) || !p.repetir || typeof p.repetir !== "object") return "Este aviso está incompleto.";
  if (p.simbolo !== "sino" && p.simbolo !== "sirene") return "Escolha sino ou sirene.";
  if (!inteiro(p.passos.length, 1, LIMITES.avisos)) return `Use de 1 a ${LIMITES.avisos} avisos.`;
  for (let k = 0; k < p.passos.length; k++) {
    const a = p.passos[k];
    if (!a || !JEITOS.includes(a.jeito)) return `Escolha o jeito do ${k + 1}º aviso.`;
    if (k ? !inteiro(a.espera, 1, LIMITES.espera) : a.espera !== 0) return k ? `A espera do ${k + 1}º aviso vai de 1 a ${LIMITES.espera} minutos.` : "O 1º aviso toca na hora marcada, sem espera.";
    if (a.jeito === "vibrar" ? a.bipes !== 0 : !inteiro(a.bipes, 1, LIMITES.bipes)) return a.jeito === "vibrar" ? `O ${k + 1}º aviso só vibra, sem bipes.` : `O ${k + 1}º aviso precisa de 1 a ${LIMITES.bipes} bipes.`;
  }
  if (!inteiro(p.repetir.vezes, 0, LIMITES.vezes)) return `Repita de 0 a ${LIMITES.vezes} vezes.`;
  if (!inteiro(p.repetir.espera, 1, LIMITES.esperaRepetir)) return `A espera antes de repetir vai de 1 a ${LIMITES.esperaRepetir} minutos.`;
  if (duracaoTotal(p) > LIMITES.total) return "Com as repetições, passa de 12 horas. Diminua os intervalos ou as repetições.";
  return "";
}
function validarPlano(p) {
  const nome = p && typeof p.nome === "string" ? p.nome.trim() : "";
  if (!nome) return "Dê um nome a este tipo de aviso.";
  if (nome.length > LIMITES.nome) return `Use um nome de até ${LIMITES.nome} letras.`;
  return erroDoPlano(p);
}
const duracaoDaRodada = p => p.passos.reduce((soma, a, k) => soma + (k ? a.espera : 0), 0);
const duracaoTotal = p => duracaoDaRodada(p) * (p.repetir.vezes + 1) + p.repetir.espera * p.repetir.vezes;
const totalDeAvisos = p => p.passos.length * (p.repetir.vezes + 1);
const tempoCurto = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${dois(min % 60)}`;
function resumoDoPlano(p) {
  const n = p.passos.length, fura = p.passos.findIndex(a => a.jeito === "furar"), v = p.repetir.vezes;
  return [n === 1 ? "1 aviso" : `${n} avisos em ${tempoCurto(duracaoDaRodada(p))}`,
    fura < 0 ? "respeita o silencioso" : `fura o silencioso no ${fura + 1}º`,
    v ? `repete ${v} ${v === 1 ? "vez" : "vezes"}` : "não repete"].join(" · ");
}
/* Fabrica + banco. "um" nunca muda; urgente e lembrete nunca somem; os apagados e os estragados ficam de fora. */
function todosOsTipos(mapa) {
  const tipos = copia(TIPOS_PADRAO);
  for (const [id, p] of mapa) if (id !== "um" && p && !p.apagado && !validarPlano(p)) tipos[id] = copia(p);
  return tipos;
}
/* O plano que vale para a tarefa; null = um aviso so. Plano estragado nunca deixa o aviso mudo. */
function planoDoItem(it, mapa) {
  const a = it.alarme;
  if (a === undefined || a === null || a === "um") return null;
  if (typeof a !== "string") return copia(erroDoPlano(a) ? TIPOS_PADRAO.lembrete : a);
  const guardado = mapa.get(a);
  if (guardado !== undefined && !(guardado && guardado.apagado) && erroDoPlano(guardado)) return copia(TIPOS_PADRAO.lembrete);
  const tipos = todosOsTipos(mapa);
  return Object.prototype.hasOwnProperty.call(tipos, a) ? tipos[a] : tipos.lembrete;
}
/* Identifica o aviso escolhido na tarefa sem depender da ordem dos campos (o banco troca a ordem). */
function assinaturaDoAlarme(a) {
  if (a === undefined || a === null) return "um";
  if (typeof a === "string") return a;
  if (erroDoPlano(a)) return "invalido";
  return [a.simbolo, a.passos.map(p => [p.espera, p.jeito, p.bipes].join(",")).join(";"), a.repetir.espera + "," + a.repetir.vezes].join("|");
}

/* ---------- ajuste rapido do editor ---------- */
/* `apaga` = a mudanca joga fora algo que o ajuste rapido nao saberia recriar; a tela pergunta antes. */
function ajusteRapido(passos, campo, valor) {
  const atuais = copia(passos), esperas = atuais.slice(1).map(p => p.espera);
  const intervalo = esperas.length ? esperas[esperas.length - 1] : 1;
  const limitar = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
  let leves = atuais.filter(p => p.jeito !== "furar"), fortes = atuais.filter(p => p.jeito === "furar"), apaga = false;
  const esperaPropria = p => p !== atuais[0] && p.espera !== intervalo;
  if (campo === "intervalo") {
    const novo = limitar(valor, 1, LIMITES.espera);
    apaga = new Set(esperas).size > 1;
    atuais.forEach((p, k) => { p.espera = k ? novo : 0; });
    return { passos: atuais, apaga };
  }
  if (campo === "suaves") {
    const n = limitar(valor, fortes.length ? 0 : 1, LIMITES.avisos - fortes.length);
    apaga = leves.slice(n).some(p => p.bipes > 1 || esperaPropria(p));
    leves = leves.slice(0, n);
    while (leves.length < n) leves.push({ espera: intervalo, jeito: "bipar", bipes: 1 });
  } else {
    const n = limitar(valor, leves.length ? 0 : 1, LIMITES.avisos - leves.length);
    apaga = fortes.some((p, k) => p.bipes !== k + 1 || esperaPropria(p));
    fortes = Array.from({ length: n }, (_, k) => ({ espera: intervalo, jeito: "furar", bipes: k + 1 }));
  }
  const novos = [...leves, ...fortes];
  novos.forEach((p, k) => { p.espera = k ? p.espera || intervalo : 0; });
  return { passos: novos, apaga };
}

/* ---------- juntar, marcar e responder ---------- */
const marcasDe = it => Object.assign({ quando: 0, feito: 0, quandoMao: 0 }, it.marcas);
const vazioOuValor = v => (v === undefined || v === "" || v === 0 ? null : v);
/* a = o que ja existe; b = o que chega. Nao altera nenhum dos dois. */
function juntarItem(a, b) {
  const nova = (b.mudado || 0) >= (a.mudado || 0), ma = marcasDe(a), mb = marcasDe(b);
  const x = copia(nova ? b : a);
  const deQuem = campo => (mb[campo] > ma[campo] || (mb[campo] === ma[campo] && nova) ? b : a);
  for (const [campo, marca] of [["quando", "quando"], ["feitoEm", "feito"]]) {
    const v = deQuem(marca)[campo];
    if (v !== undefined) x[campo] = copia(v); else if (x[campo] !== undefined) x[campo] = null;
  }
  const marcas = { quando: Math.max(ma.quando, mb.quando), feito: Math.max(ma.feito, mb.feito), quandoMao: Math.max(ma.quandoMao, mb.quandoMao) };
  if (Math.max(marcas.quando, marcas.feito, marcas.quandoMao) > 0) x.marcas = marcas;
  x.mudado = Math.max(a.mudado || 0, b.mudado || 0);
  return x;
}
/* Chamar antes de gravar. `antes` = a ultima versao conhecida da tarefa (null = tarefa nova). */
function marcarMudancas(antes, it, agoraMs, porAdiar) {
  const velho = antes || {}, m = marcasDe(it);
  const mudou = campo => vazioOuValor(velho[campo]) !== vazioOuValor(it[campo]);
  const data = mudou("quando"), feito = mudou("feitoEm");
  if (data && !vazioOuValor(velho.quando) && (it.alarme === undefined || it.alarme === null)) it.alarme = "lembrete";
  if (!data && !feito) return;
  const proxima = v => Math.max(agoraMs, v + 1);  // relogio atrasado nao pode perder para a marca antiga
  if (data) { m.quando = proxima(m.quando); if (!porAdiar) m.quandoMao = Math.max(m.quando, m.quandoMao + 1); }
  if (feito) m.feito = proxima(m.feito);
  it.marcas = m;
}
/* Terminar um lembrete pelo app DEPOIS da hora: devolve { item, quando } para registrar, ou null.
   E esse registro que mantem todos os aparelhos calados se a tarefa for reaberta. it = null: apagada. */
function encerraLembrete(antes, it, agoraMs) {
  if (!antes || antes.feitoEm) return null;
  const hora = msDoQuando(antes.quando);
  if (hora < 0 || hora > agoraMs) return null;
  const acabou = !it || it.feitoEm || vazioOuValor(it.quando) !== vazioOuValor(antes.quando) || (ATIVAS.includes(antes.lista) && !ATIVAS.includes(it.lista));
  return acabou ? { item: antes.id, quando: antes.quando } : null;
}
/* O que o banco faria com uma resposta da notificacao, para a tela mostrar ja (mesmo sem internet). */
function aplicarRespostaLocal(it, r) {
  const x = copia(it), m = marcasDe(x);
  if (!r.aplicar || x.feitoEm) return x;
  if (r.resposta === "adiado" && r.ate && x.quando === r.quando && m.quando < r.em) { x.quando = r.ate; m.quando = r.em; x.marcas = m; }
  if (r.resposta === "feito" && m.feito < r.em && m.quandoMao < r.em) { x.feitoEm = r.em; m.feito = r.em; x.marcas = m; }
  return x;
}

/* ---------- o que falta confirmar e o que pode parar ---------- */
function naoConfirmados(itens, respostas, mapa, agoraMs) {
  return [...itens].filter(i => {
    const hora = msDoQuando(i.quando);
    return hora >= 0 && hora <= agoraMs && !i.feitoEm && ATIVAS.includes(i.lista) && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando })) && planoDoItem(i, mapa);
  }).sort((a, b) => msDoQuando(a.quando) - msDoQuando(b.quando));
}
/* Para cada sequencia tocando no aparelho: "segue", "para" ou "troca" (mudou o aviso DA TAREFA).
   Falta de informacao nunca cala: a tarefa so serve de prova se os dados acabaram de vir do banco
   (`fresco`) ou se a mudanca foi feita neste aparelho e ainda esta na fila (`pendentes`). Um cache
   velho pode ter a hora de antes de um Adiar, por exemplo. Resposta registrada sempre vale. */
function provaDeFim(tocando, itens, respostas, fresco, pendentes) {
  const daqui = new Set(pendentes || []);
  return tocando.map(t => {
    if (respostas.has(chaveDoLembrete(t))) return "para";
    if (!fresco && !daqui.has(t.item)) return "segue";
    const it = itens.get(t.item);
    if (!it || it.feitoEm || it.quando !== t.quando || !ATIVAS.includes(it.lista)) return "para";
    return assinaturaDoAlarme(it.alarme) === t.alarme ? "segue" : "troca";
  });
}

"use strict";
/* Regras dos planos de voo: so contas sobre PV.planos e PV.itens, sem tela e sem banco.

   - Passo: item da lista "passo", escondido das listas ate virar tarefa (so muda de lista).
   - Item de origem: o que virou plano. Vai para a lista "origem" (com `antes`, para poder voltar)
     ou continua na lista dele, se ainda fizer falta ali (veja ficaNaLista).
   - Rota de convergencia: o plano QUE CHEGA guarda onde chega, em `chega: [{ plano, escala }]`;
     escala null = direto no destino.
   - Trecho da vez: a primeira escala por concluir ou, se nao houver, o destino (null).

   Dois aparelhos sem internet podem gravar um circulo (A chega em B, que chega em A): toda conta
   que anda pelos planos guarda por onde ja passou. */

const PASSO_MUDOU = "Este passo já mudou em outro lugar.";
const chegadas = p => (Array.isArray(p.chega) ? p.chega : []);
/* escala apagada vale como "sem escala" (ou destino), sem regravar o dado */
const escalaValida = (p, id) => (id && p.escalas.some(e => e.id === id) ? id : null);

/* Passos e tarefas do plano. escalaId null = sem escala ou de escala apagada; sem ele = todas. */
function acoesDoPlano(planoId, escalaId) {
  const p = PV.planos.get(planoId);
  return [...PV.itens.values()].filter(i => i.plano === planoId && i.lista !== "lixo" && i.lista !== "origem" && !(p && p.origem === i.id)
    && (escalaId === undefined || (p ? escalaValida(p, i.escala) : i.escala || null) === escalaId))
    .sort((a, b) => chaveDeOrdem(a) - chaveDeOrdem(b) || a.criado - b.criado);
}
/* A ordem que ele escolheu (`ordem`); sem ela, a da criacao. So o item movido ganha `ordem`. */
const chaveDeOrdem = i => (typeof i.ordem === "number" && isFinite(i.ordem) ? i.ordem : i.criado || 0);
/* A `ordem` nova para trocar o item de lugar com o vizinho (dir -1 sobe, 1 desce), ou null na ponta. */
function ordemAoMover(lista, id, dir) {
  const k = lista.findIndex(i => i.id === id), alvo = k + dir;
  if (k < 0 || (dir !== 1 && dir !== -1) || alvo < 0 || alvo >= lista.length) return null;
  const vizinho = chaveDeOrdem(lista[alvo]), alem = lista[alvo + dir];
  return alem ? (vizinho + chaveDeOrdem(alem)) / 2 : vizinho + dir;
}
/* A `ordem` nova para soltar o item logo antes de `antesDeId` (null = no fim), com a mesma regra:
   o meio entre os vizinhos novos, ou um a mais/menos na ponta. null quando ele fica no mesmo lugar. */
function ordemAoSoltar(lista, id, antesDeId) {
  const k = lista.findIndex(i => i.id === id), resto = lista.filter(i => i.id !== id);
  const j = antesDeId == null ? resto.length : resto.findIndex(i => i.id === antesDeId);
  if (k < 0 || j < 0 || j === k || !resto.length) return null;
  const antes = resto[j - 1], depois = resto[j];
  return antes && depois ? (chaveDeOrdem(antes) + chaveDeOrdem(depois)) / 2 : depois ? chaveDeOrdem(depois) - 1 : chaveDeOrdem(antes) + 1;
}
const passosAbertos = (planoId, escalaId) => acoesDoPlano(planoId, escalaId).filter(i => i.lista === "passo" && !i.feitoEm);

/* O que a pagina guarda na memoria e no cache: as listas ativas, os passos, os itens guardados nos
   planos e as tarefas concluidas de um plano (sem elas, o aviao andaria para tras no dia seguinte). */
const ficaNaMemoria = it => ATIVAS.includes(it.lista) || it.lista === "passo" || it.lista === "origem" || (it.lista === "feito" && !!it.plano);

/* ---- ligacoes entre planos ---- */
function ondeChega(p) {
  const vistos = new Set(), saida = [];
  for (const c of chegadas(p)) {
    const plano = PV.planos.get(c.plano);
    if (!plano || plano.id === p.id) continue;
    const id = escalaValida(plano, c.escala), chave = plano.id + "|" + id;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ plano, escala: plano.escalas.find(e => e.id === id) || null });
  }
  return saida;
}
/* Os planos que chegam em `planoId`: numa escala, no destino (null) ou, sem escalaId, em qualquer ponto. */
function planosQueChegam(planoId, escalaId) {
  if (!PV.planos.has(planoId)) return [];
  return [...PV.planos.values()].filter(q => ondeChega(q).some(o => o.plano.id === planoId
    && (escalaId === undefined || (o.escala ? o.escala.id : null) === escalaId))).sort((a, b) => a.criado - b.criado);
}
/* `de` chega em `ate`, direto ou passando por outros planos? */
function alcanca(deId, ateId, vistos = new Set()) {
  if (deId === ateId) return true;
  if (vistos.has(deId) || !PV.planos.has(deId)) return false;
  vistos.add(deId);
  return ondeChega(PV.planos.get(deId)).some(o => alcanca(o.plano.id, ateId, vistos));
}
const formariaCirculo = (deId, emId) => alcanca(emId, deId);
const emCirculo = p => ondeChega(p).some(o => alcanca(o.plano.id, p.id));

/* ---- a vez ---- */
const trechoDaVez = p => p.escalas.find(e => !e.feita) || null;
const idDoTrecho = p => { const e = trechoDaVez(p); return e ? e.id : null; };
const planosEsperados = p => planosQueChegam(p.id, idDoTrecho(p)).filter(q => q.estado !== "pousou");
/* Chegou a vez de decidir passos? So os que ele ainda nao deixou para depois. */
function vezPendente(p) {
  if (p.estado !== "em_voo" || planosEsperados(p).length) return null;
  const e = trechoDaVez(p), passos = passosAbertos(p.id, e ? e.id : null).filter(i => !i.depois);
  return passos.length ? { escala: e ? e.id : null, nome: e ? e.nome : p.destino, passos } : null;
}

/* ---- decolar ---- */
/* Um rascunho pode decolar se tem escala ou se algum plano que chega nele ja voou (ou tambem pode). */
function prontoParaDecolar(p, vistos = new Set()) {
  if (p.final || p.escalas.length) return true;
  if (vistos.has(p.id)) return false;
  vistos.add(p.id);
  return planosQueChegam(p.id).some(q => q.estado !== "rascunho" || prontoParaDecolar(q, vistos));
}
/* Os rascunhos que chegam em p, em todos os niveis: os que sobem com ele e os que ainda nao podem. */
function decolamJunto(p) {
  const vao = [], ficam = [], vistos = new Set([p.id]);
  (function descer(id) {
    for (const q of planosQueChegam(id)) {
      if (q.estado !== "rascunho" || vistos.has(q.id)) continue;
      vistos.add(q.id);
      if (!prontoParaDecolar(q)) { ficam.push(q); continue; }
      vao.push(q);
      descer(q.id);
    }
  })(p.id);
  return { vao, ficam };
}

/* ---- quanto do voo ja foi percorrido, de 0 a 1 ---- */
/* Cada escala e um trecho (mais o ultimo, ate o destino). No trecho da vez, contam os passos e
   tarefas feitos e o progresso dos planos que chegam nele (rascunho nao conta). */
function progressoDoPlano(p, vistos = []) {
  if (p.estado === "pousou") return 1;
  if (vistos.includes(p.id)) return 0;
  const trecho = idDoTrecho(p), caminho = [...vistos, p.id];
  const partes = [...acoesDoPlano(p.id, trecho).map(a => ({ peso: milhasDe(a), feito: a.feitoEm ? 1 : 0 })),
    ...planosQueChegam(p.id, trecho).filter(q => q.estado !== "rascunho").map(q => ({ peso: pesoDoVoo(q), feito: progressoDoPlano(q, caminho) }))];
  const total = partes.reduce((a, x) => a + x.peso, 0);
  const parcial = total ? partes.reduce((a, x) => a + x.peso * x.feito, 0) / total * 0.85 : 0;
  return Math.min(1, (p.escalas.filter(e => e.feita).length + parcial) / (p.escalas.length + 1));
}
/* Um plano que chega pesa a soma das milhas das tarefas dele, e nunca menos que uma tarefa media. */
const pesoDoVoo = q => Math.max(250, acoesDoPlano(q.id).reduce((a, x) => a + milhasDe(x), 0));
/* Milhas ja voadas: tarefas feitas do plano e de todo plano (fora rascunho) que chega nele, em qualquer nivel.
   `vistos` e um so para a conta inteira: o plano que chega por dois caminhos (losango) conta uma vez. */
function milhasVoadas(p, vistos = new Set()) {
  if (!p || vistos.has(p.id)) return 0;
  vistos.add(p.id);
  return acoesDoPlano(p.id).filter(a => a.feitoEm).reduce((s, a) => s + milhasDe(a), 0)
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho").reduce((s, q) => s + milhasVoadas(q, vistos), 0);
}

/* ---- listas e revisao ---- */
/* Em voo e sem chegar em outro plano em voo. Num circulo, um dos planos entra, para nenhum sumir. */
function planosPrincipais() {
  const voando = planosVivos(), vistos = new Set();
  const marcar = p => { if (vistos.has(p.id)) return; vistos.add(p.id); planosQueChegam(p.id).filter(q => q.estado === "em_voo").forEach(marcar); };
  const saida = voando.filter(p => !ondeChega(p).some(o => o.plano.estado === "em_voo"));
  saida.forEach(marcar);
  for (const p of voando) if (!vistos.has(p.id)) { saida.push(p); marcar(p); }
  return saida;
}
/* Nenhuma tarefa para fazer e nenhum plano em voo a caminho. Passo, rascunho e um plano que espera
   por este (circulo) nao contam. */
function semAndamento(p) {
  return p.estado === "em_voo" && !acoesDoPlano(p.id).some(a => !a.feitoEm && ["entrada", "proximas", "aguardando"].includes(a.lista))
    && !planosEsperados(p).some(q => q.estado === "em_voo" && !alcanca(p.id, q.id));
}
/* Passos que nada mais vai lembrar: adiados, de escala ja concluida ou sem escala antes da hora. */
function passosParados() {
  return planosVivos().map(plano => {
    const feitas = new Set(plano.escalas.filter(e => e.feita).map(e => e.id)), vez = trechoDaVez(plano);
    return { plano, itens: passosAbertos(plano.id).filter(i => i.depois || feitas.has(i.escala) || (vez && !escalaValida(plano, i.escala))) };
  }).filter(x => x.itens.length);
}
const itensSemPlano = () => [...PV.itens.values()].filter(i => (i.lista === "passo" || i.lista === "origem") && !PV.planos.has(i.plano));

const naoPousaram = l => l.filter(q => q.estado !== "pousou");
function faltaNaEscala(p, escalaId) {
  return { planos: naoPousaram(planosQueChegam(p.id, escalaId)), abertos: acoesDoPlano(p.id, escalaId).filter(i => !i.feitoEm).length, vazio: false };
}
function faltaNoPlano(p) {
  const acoes = acoesDoPlano(p.id), planos = planosQueChegam(p.id);
  return { planos: naoPousaram(planos), abertos: acoes.filter(i => !i.feitoEm).length, vazio: !p.escalas.length && !acoes.length && !planos.length };
}

/* ---- passo <-> tarefa ---- */
/* escolha: { modo: "sem" | "hoje" | "data", dia, hora, alarme }. So com hora a tarefa toca.
   Devolve "" ou a mensagem de erro; com erro, nada muda. */
function virarTarefa(it, escolha, agoraMs = agora()) {
  if (!it || it.lista !== "passo" || it.feitoEm) return PASSO_MUDOU;
  const hoje = diaISO(new Date(agoraMs)), datas = { hoje: null, dia: null, quando: null };
  if (escolha.modo === "hoje") datas.hoje = hoje;
  if (escolha.modo === "data") {
    if (!escolha.dia) return "Escolha o dia.";
    if (escolha.dia < hoje) return "Escolha um dia que ainda não passou.";
    if (escolha.hora) {
      datas.quando = `${escolha.dia}T${escolha.hora}`;
      if (msDoQuando(datas.quando) <= agoraMs) return "Escolha um horário que ainda não passou.";
    } else datas.dia = escolha.dia;
  }
  Object.assign(it, datas, { lista: "proximas" });
  if (datas.quando) it.alarme = escolha.alarme || "lembrete"; else delete it.alarme;
  delete it.depois;
  return "";
}
function voltarAPasso(it) {
  Object.assign(it, { lista: "passo", hoje: null, dia: null, quando: null, sapo: false, bloco: null });
  delete it.alarme; delete it.prazo;  // o passo nunca tem prazo
}

/* ---- item <-> plano ---- */
/* Ao virar plano, o item so continua na lista se ainda fizer falta ali: tem data marcada no futuro,
   espera alguem ou e material de consulta. A estrela (`hoje`) nao e data marcada. */
function ficaNaLista(it, agoraMs = agora()) {
  if (it.lista === "aguardando" || it.lista === "referencia") return true;
  if (!ATIVAS.includes(it.lista)) return false;
  return msDoQuando(it.quando) > agoraMs || !!(it.dia && it.dia > diaISO(new Date(agoraMs)));
}
function levarParaOPlano(it, planoId, agoraMs = agora()) {
  const fica = ficaNaLista(it, agoraMs);
  it.antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  if (!fica) it.lista = "origem";
  it.plano = planoId;
  it.escala = null;
  delete it.depois;
}
/* O plano vai ser apagado: o item volta para onde estava. Nao mexe se ele ja foi desligado do plano. */
function devolverDoPlano(it, planoId) {
  if (!it || it.plano !== planoId || !it.antes) return false;
  const { lista, plano, escala } = it.antes, existe = !!plano && plano !== planoId && PV.planos.has(plano);
  it.plano = existe ? plano : null;
  it.escala = existe ? escala : null;
  if (it.lista === "origem") it.lista = lista === "passo" && !existe ? "entrada" : lista;
  delete it.antes;
  return true;
}

"use strict";
/* Rotas (areas da vida): vem da fabrica, e o cfg["rota.<id>"] troca ou apaga (null = apagada).
   Um item, voo ou plano herda a rota pela cadeia "chega". So contas, sem tela e sem banco. */

const ROTAS_DE_FABRICA = [
  { id: "trabalho", nome: "Trabalho", peso: 2, ordem: 1, subs: [] },
  { id: "familia", nome: "Família", peso: 2, ordem: 2, subs: [] },
  { id: "saude", nome: "Saúde", peso: 2, ordem: 3, subs: [] },
  { id: "pessoal", nome: "Pessoal", peso: 2, ordem: 4, subs: [] },
];
const MILHAS = [100, 250, 500];

/* Locais ("Onde da para fazer"): os de fabrica, e o cfg["local.<id>"] = { nome, ordem } troca, cria ou, com null, apaga.
   Remover nunca mexe em tarefa nem em bloco da grade: o id velho continua gravado e so deixa de valer (localVivo). */
const LOCAIS_DE_FABRICA = [
  { id: "pc", nome: "No PC", ordem: 1 },
  { id: "celular", nome: "No celular", ordem: 2 },
  { id: "empresa", nome: "Na empresa", ordem: 3 },
  { id: "rua", nome: "Na rua", ordem: 4 },
  { id: "casa", nome: "Em casa", ordem: 5 },
  { id: "carro", nome: "No carro", ordem: 6 },
];
/* Os locais vivos, em ordem, como { id, nome, ordem }. Valor null ou que nao e objeto no cfg apaga, como nas rotas. */
function locaisCompletos() {
  const cfg = PV.cfg || {}, mapa = new Map(LOCAIS_DE_FABRICA.map(l => [l.id, Object.assign({}, l)]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("local.")) continue;
    const id = chave.slice(6), v = cfg[chave];
    if (!id || !v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, ordem: 99 };
    mapa.set(id, { id, nome: typeof v.nome === "string" && v.nome.trim() ? v.nome : base.nome, ordem: Number.isFinite(v.ordem) ? v.ordem : base.ordem });
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
/* [id, nome] de cada local vivo: a mesma forma do antigo CONTEXTOS fixo. */
const locais = () => locaisCompletos().map(l => [l.id, l.nome]);
const localVivo = id => !!id && locaisCompletos().some(l => l.id === id);
/* O que sobra de uma lista de ids de locais depois de tirar os apagados. Bloco da grade com lista vazia vale para todas as tarefas. */
const contextosVivos = lista => (Array.isArray(lista) ? lista : []).filter(localVivo);
/* O local de uma tarefa ou de um filtro; um local apagado vale como "Qualquer lugar" (""). Nunca reescreve a tarefa. */
const ctxVivo = id => (localVivo(id) ? id : "");
/* Os lugares onde a tarefa pode ser feita. `contextos` vale so se o primeiro item e o `contexto`: um app velho
   que mude ou limpe o `contexto` mexe so nele, e a mudanca dele e respeitada. Unico lugar que le `i.contexto`. */
function lugaresDe(i) {
  const c = i && i.contexto || "", l = i && i.contextos;
  return Array.isArray(l) && l.length && l[0] === c ? l.slice() : c ? [c] : [];
}
const lugaresVivos = i => contextosVivos(lugaresDe(i));
/* Unica escrita de lugar: tira as repeticoes e grava os dois campos. */
function porLugares(i, lista) {
  const l = [...new Set((Array.isArray(lista) ? lista : []).filter(x => typeof x === "string" && x))];
  i.contextos = l; i.contexto = l[0] || "";
  return i;
}
/* Os nomes dos lugares vivos, juntos com " · "; "" quando nao ha. */
const nomesDosLugares = i => lugaresVivos(i).map(id => (locais().find(x => x[0] === id) || [id, id])[1]).join(" · ");
/* Acende ou apaga um lugar numa lista, sem repetir. */
const alternarLugar = (lista, c) => (lista.includes(c) ? lista.filter(x => x !== c) : [...lista, c]);
const mesmosLugares = (a, b) => a.length === b.length && a.every(x => b.includes(x));

/* As rotas vivas, em ordem. Valor null (apagada) ou que nao e objeto no cfg nao entra. */
function rotas() {
  const cfg = PV.cfg || {}, mapa = new Map(ROTAS_DE_FABRICA.map(r => [r.id, Object.assign({}, r, { subs: [] })]));
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rota.")) continue;
    const id = chave.slice(5), v = cfg[chave];
    if (!v || typeof v !== "object" || Array.isArray(v)) { mapa.delete(id); continue; }
    const base = mapa.get(id) || { id, nome: id, peso: 2, ordem: 99, subs: [] };
    mapa.set(id, Object.assign({}, base, v, { id, subs: Array.isArray(v.subs) ? v.subs : base.subs }));
  }
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
const rotaPorId = id => (id && rotas().find(r => r.id === id)) || null;
const subDaRota = (rotaId, subId) => { const r = rotaPorId(rotaId); return (r && subId && r.subs.find(s => s.id === subId)) || null; };

const semAcento = t => String(t == null ? "" : t).normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
/* O texto do rumo antigo ("Saúde") vira o id da rota de mesmo nome. Primeiro o nome de agora; depois o
   nome de fabrica de uma rota que ainda existe (renomear "Trabalho" nao deixa os planos antigos sem rota). */
function rotaDoRumo(rumo) {
  const q = semAcento(rumo);
  if (!q) return null;
  const vivas = rotas(), r = vivas.find(x => semAcento(x.nome) === q);
  if (r) return r.id;
  const f = ROTAS_DE_FABRICA.find(x => semAcento(x.nome) === q && vivas.some(v => v.id === x.id));
  return f ? f.id : null;
}
/* A rota do plano: a dele; senao a do rumo antigo; senao a do primeiro plano onde ele chega. */
function rotaDoPlano(p, vistos = []) {
  if (!p || vistos.includes(p.id)) return null;
  if (rotaPorId(p.rota)) return p.rota;
  /* rota "" = ele escolheu "Sem rota": o rumo antigo nao conta, mas a heranca pela cadeia continua */
  const doRumo = p.rota === "" ? null : rotaDoRumo(p.rumo);
  if (doRumo) return doRumo;
  const daqui = vistos.concat(p.id);
  for (const o of ondeChega(p)) { const id = rotaDoPlano(o.plano, daqui); if (id) return id; }
  return null;
}
function rotaDoItem(i) {
  if (!i) return null;
  if (rotaPorId(i.rota)) return i.rota;
  return i.plano ? rotaDoPlano(PV.planos.get(i.plano)) : null;
}
function subDoItem(i) { const r = rotaDoItem(i); return r && i ? subDaRota(r, i.sub) : null; }
/* So preenche a rota que falta, a partir do rumo antigo; nunca reescreve em massa. */
function completarRota(p) {
  if (p && (p.rota === undefined || p.rota === null)) { const id = rotaDoRumo(p.rumo); if (id) p.rota = id; }
  return p;
}
const milhasDe = i => (i && MILHAS.includes(i.milhas) ? i.milhas : 250);
const baseDasMilhas = m => (m === 100 ? 1 : m === 500 ? 4 : 2);
const pesoDaRota = id => { const r = rotaPorId(id); return r && r.peso >= 1 && r.peso <= 3 ? r.peso : 2; };

"use strict";
/* A fila de decolagem: uma regra so (milhas x peso da rota + urgencia do prazo + os bonus de sempre)
   que ordena a torre, a matriz e o Hoje. So contas: sem tela e sem banco. */

const diaDeAgora = agoraMs => diaISO(new Date(agoraMs));
/* O dia do prazo ("AAAA-MM-DD"), ou "" quando nao ha prazo valido. */
const diaDoPrazo = i => { const d = i && i.prazo ? String(i.prazo).slice(0, 10) : ""; return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ""; };
/* Venceu: o dia ja passou, ou e hoje, com hora, e a hora ja chegou. Prazo so com data vence ao fim do dia. */
function prazoVencido(i, agoraMs) {
  const dia = diaDoPrazo(i), hoje = diaDeAgora(agoraMs);
  if (!dia) return false;
  if (dia < hoje) return true;
  return dia === hoje && String(i.prazo).length >= 16 && msDoQuando(i.prazo) <= agoraMs;
}
/* Dias inteiros de hoje ate o dia do prazo; negativo quando ja passou. */
function diasAtePrazo(i, agoraMs) {
  const dia = diaDoPrazo(i);
  if (!dia) return null;
  const f = s => { const [a, m, d] = s.split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((f(dia) - f(diaDeAgora(agoraMs))) / 864e5);
}
/* O prazo que ja chegou puxa para Hoje, menos no Um dia, talvez: ali o prazo fica guardado e nao cobra.
   A mesma regra mora em Agenda.paraHoje (Java). */
const prazoPuxaParaHoje = (i, agoraMs) => i.lista !== "umdia" && !!diaDoPrazo(i) && diaDoPrazo(i) <= diaDeAgora(agoraMs);
const venceHoje = (i, agoraMs) => !i.feitoEm && prazoPuxaParaHoje(i, agoraMs);
const URGENCIA_POR_DIA = [150, 100, 60, 40, 35, 30, 25, 20];
function urgenciaDoPrazo(i, agoraMs) {
  const d = diasAtePrazo(i, agoraMs);
  if (d === null) return 0;
  if (prazoVencido(i, agoraMs)) return 200;
  if (d < 8) return URGENCIA_POR_DIA[d];
  return d <= 14 ? 10 : 0;
}
/* O sapo nao entra nos pontos: ele vai na frente em ordenarPorPontos. */
function pontosDeDecolagem(i, agoraMs) {
  const hoje = diaDeAgora(agoraMs), semPrazo = !diaDoPrazo(i), semMilhas = !i.milhas;
  let p = baseDasMilhas(milhasDe(i)) * pesoDaRota(rotaDoItem(i)) * 10 + urgenciaDoPrazo(i, agoraMs);
  if (ehDeHoje(i)) p += 50;
  if (i.quando && String(i.quando).slice(0, 10) <= hoje) p += 60;
  if (i.plano) p += 5;
  if (semMilhas && semPrazo && i.urgente && i.importante) p += 40;
  if (semMilhas && i.importante) p += 20;
  if (semPrazo && i.urgente) p += 15;
  return p;
}
/* Sapo primeiro, depois os pontos (maior antes), depois o mais antigo. */
function ordenarPorPontos(lista, agoraMs) {
  const pts = new Map(lista.map(i => [i, pontosDeDecolagem(i, agoraMs)]));
  return [...lista].sort((a, b) => (!!b.sapo - !!a.sapo) || (pts.get(b) - pts.get(a)) || (a.criado - b.criado));
}

/* ---------- A torre: o que vence agora vem antes de qualquer outra coisa ---------- */
/* Vence agora: tarefa aberta com prazo de hoje ou atrasado, ou com lembrete de hoje (ou antes) cuja hora ja passou. */
function venceAgora(i, agoraMs) {
  if (!i || i.feitoEm) return false;
  if (venceHoje(i, agoraMs)) return true;
  return !!i.quando && String(i.quando).slice(0, 10) === diaDeAgora(agoraMs) && msDoQuando(i.quando) <= agoraMs;  // so o lembrete de hoje (o desenho)
}
/* O momento mais antigo que cobra a tarefa: o prazo ou o lembrete, o que vier primeiro. */
function desdeQuandoVence(i) {
  const ms = [diaDoPrazo(i) ? msDoQuando(i.prazo) : -1, i.quando ? msDoQuando(i.quando) : -1].filter(m => m >= 0);
  return ms.length ? Math.min(...ms) : Infinity;
}
/* Primeiro o que vence agora (o mais atrasado antes); depois o resto, na ordem do ordenarPorPontos. */
function ordenarParaATorre(lista, agoraMs) {
  const base = ordenarPorPontos(lista, agoraMs), vence = base.filter(i => venceAgora(i, agoraMs));
  vence.sort((a, b) => desdeQuandoVence(a) - desdeQuandoVence(b));  // sort estavel: empate fica nos pontos
  return [...vence, ...base.filter(i => !venceAgora(i, agoraMs))];
}
/* Com local escolhido, cabem as tarefas dele e as sem local; local apagado vale como sem local. Local vazio deixa passar tudo. */
const cabeNoLocal = (i, local) => { const l = lugaresVivos(i); return !local || !l.length || l.includes(local); };

/* ---------- A matriz: onde cada tarefa cai, e o que gravar quando ela e solta em outro quadrante ---------- */
/* Importante: milhas valida manda (so 500 e importante); sem milhas valida, vale o booleano antigo. */
const ehImportante = i => (MILHAS.includes(i.milhas) ? i.milhas === 500 : !!i.importante);
/* Urgente pelo lembrete: o lembrete e de hoje ou de antes e a tarefa segue aberta. */
const urgentePeloLembrete = (i, agoraMs) => !!i.quando && !i.feitoEm && String(i.quando).slice(0, 10) <= diaDeAgora(agoraMs);
/* Urgente: prazo a ate 2 dias (ou vencido); sem prazo, o booleano antigo; ou o lembrete de hoje. */
function ehUrgente(i, agoraMs) {
  const porPrazo = diaDoPrazo(i) ? diasAtePrazo(i, agoraMs) <= 2 : !!i.urgente;
  return porPrazo || urgentePeloLembrete(i, agoraMs);
}
/* q1 urgente e importante, q2 so importante, q3 so urgente, q4 nenhum. */
function quadranteDe(i, agoraMs) {
  const u = ehUrgente(i, agoraMs), im = ehImportante(i);
  return u ? (im ? "q1" : "q3") : (im ? "q2" : "q4");
}
const diaMais = (agoraMs, n) => { const d = new Date(agoraMs); d.setDate(d.getDate() + n); return diaISO(d); };
/* Soltar `i` no quadrante `para`. Devolve os campos a gravar, ou { recusa } (o lembrete segura a urgencia),
   ou { perguntarPrazo } (a folha pergunta o prazo e grava { prazo, urgente:false }). So o eixo que mudou e escrito; nunca `quando`. */
function mudancaAoSoltar(i, para, agoraMs) {
  const querU = para === "q1" || para === "q3", querI = para === "q1" || para === "q2";
  const virouU = querU !== ehUrgente(i, agoraMs), virouI = querI !== ehImportante(i);
  const campos = {};
  if (virouI) Object.assign(campos, querI ? { milhas: 500, importante: false } : { milhas: 250, importante: false });
  if (virouU && querU) Object.assign(campos, { prazo: diaMais(agoraMs, 1), urgente: false });
  if (virouU && !querU) {
    if (urgentePeloLembrete(i, agoraMs)) {
      const hora = String(i.quando).slice(11, 16);
      return { recusa: "Urgente pelo lembrete de " + dataCurta(i.quando) + (hora ? " às " + hora : "") + ". Mude o lembrete na ficha" };
    }
    campos.perguntarPrazo = diaMais(agoraMs, 7);
  }
  return campos;
}

"use strict";
/* A grade de slots: o dia tipico em blocos, so como referencia (avisa, nao manda no dia), e o
   congestionamento: os prazos dos proximos 14 dias cabem no tempo livre? So contas, sem tela e sem banco.
   Bloco: { inicio:"HH:MM", fim:"HH:MM", nome, tipo:"rotina"|"agenda"|"tarefas", contextos:[ids] }.
   cfg["grade.<getDay>"] (a Normal): ausente = a de fabrica de segunda a sexta; [] ou null = sem grade nesse dia.
   cfg["rotina.<id>"]: uma rotina com periodo, que vale no lugar da Normal dentro dele (veja gradeDoDia). */

const GRADE_DE_FABRICA = [
  { inicio: "07:00", fim: "09:00", nome: "Rotina pessoal", tipo: "rotina", contextos: [] },
  { inicio: "09:00", fim: "12:00", nome: "Rotina e agenda do trabalho", tipo: "agenda", contextos: [] },
  { inicio: "12:00", fim: "14:30", nome: "Escola e almoço", tipo: "tarefas", contextos: ["carro"] },
  { inicio: "14:30", fim: "16:30", nome: "Agenda e tarefas", tipo: "tarefas", contextos: [] },
  { inicio: "16:30", fim: "17:00", nome: "Rotina", tipo: "rotina", contextos: [] },
];
const DIAS_DA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/* Data "AAAA-MM-DD" -> Date local do meio-dia-zero (sem desvio de fuso). */
function dataLocal(dataISO) {
  const [a, m, d] = String(dataISO).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}
const minDeHora = hhmm => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + (m || 0); };

/* A Normal: a grade de sempre (cfg["grade.<dia>"] ou a de fabrica). E a unica que os aparelhos antigos conhecem. */
function gradeNormalDoDia(dataISO) {
  const dow = dataLocal(dataISO).getDay(), cfg = PV.cfg || {}, chave = "grade." + dow;
  if (chave in cfg && (cfg[chave] === null || Array.isArray(cfg[chave]))) {
    return cfg[chave] && cfg[chave].length ? cfg[chave] : null;
  }
  return dow >= 1 && dow <= 5 ? GRADE_DE_FABRICA : null;
}

/* ---------- Rotinas com periodo ----------
   cfg["rotina.<id>"] = { nome, de:"AAAA-MM-DD", ate:"AAAA-MM-DD", dias:{ "0":[blocos], …, "6":[blocos] } }; null = apagada.
   Dentro do periodo vale a rotina, e um dia sem blocos nela e um dia sem grade (nao cai na Normal). Fora de todos, a Normal.
   Periodos que se cruzam: vale o que comecou por ultimo (maior `de`); no empate, o menor id. */
const DATA_DA_ROTINA = /^\d{4}-\d{2}-\d{2}$/;
const periodoValido = r => !!r && DATA_DA_ROTINA.test(String(r.de)) && DATA_DA_ROTINA.test(String(r.ate)) && r.de <= r.ate;
/* `a` vence `b` no trecho em comum? */
const rotinaVence = (a, b) => a.de > b.de || (a.de === b.de && String(a.id) < String(b.id));
const ehObjeto = v => !!v && typeof v === "object" && !Array.isArray(v);

/* As rotinas vivas, em ordem de inicio. Valor estragado (nao objeto, datas fora de AAAA-MM-DD, de > ate, dias que nao
   e objeto) e ignorado, como se nao existisse. */
function rotinas() {
  const cfg = PV.cfg || {}, out = [];
  for (const chave of Object.keys(cfg)) {
    if (!chave.startsWith("rotina.")) continue;
    const v = cfg[chave], id = chave.slice(7);
    if (!id || !ehObjeto(v) || !periodoValido(v) || !ehObjeto(v.dias)) continue;
    out.push({ id, nome: typeof v.nome === "string" ? v.nome : "", de: v.de, ate: v.ate, dias: v.dias });
  }
  return out.sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* A rotina que vale na data, ou null (vale a Normal). */
function rotinaDoDia(dataISO) {
  const dia = String(dataISO).slice(0, 10);
  let melhor = null;
  for (const r of rotinas()) if (r.de <= dia && dia <= r.ate && (!melhor || rotinaVence(r, melhor))) melhor = r;
  return melhor;
}

/* Os blocos que valem na data: a regra mora so aqui. Tudo o que precisa dos blocos de um dia passa por ela. */
function gradeDoDia(dataISO) {
  const r = rotinaDoDia(dataISO);
  if (!r) return gradeNormalDoDia(dataISO);
  const lista = r.dias[String(dataLocal(dataISO).getDay())];
  return Array.isArray(lista) && lista.length ? lista : null;
}

/* Para o aviso do editor: com quais rotinas de `todas` a `rotina` se cruza e qual delas vale no trecho em comum.
   Rotina sem periodo valido nao cruza com ninguem. */
function cruzamentos(rotina, todas) {
  if (!periodoValido(rotina)) return [];
  return (todas || []).filter(o => o && o.id !== rotina.id && periodoValido(o) && o.de <= rotina.ate && rotina.de <= o.ate)
    .map(outra => ({ outra, vence: rotinaVence(outra, rotina) ? outra : rotina }));
}

function blocoNaHora(quandoISO) {
  const grade = gradeDoDia(String(quandoISO).slice(0, 10)), hora = String(quandoISO).slice(11, 16);
  if (!grade || hora.length < 5) return null;
  const t = minDeHora(hora);
  return grade.find(b => minDeHora(b.inicio) <= t && t < minDeHora(b.fim)) || null;
}

function avisoDaGrade(quandoISO, lugares) {
  const b = blocoNaHora(quandoISO);
  if (!b) return "";
  const hora = String(quandoISO).slice(11, 16), ctxs = contextosVivos(b.contextos);
  if (ctxs.length) {
    if (contextosVivos(Array.isArray(lugares) ? lugares : [lugares]).some(c => ctxs.includes(c))) return "";
    const nomes = ctxs.map(c => (locais().find(x => x[0] === c) || [c, c])[1]);
    return `${hora} cai em ${b.nome}: ali só cabe tarefa ${nomes.join(" ou ")}`;
  }
  return b.tipo === "rotina" || b.tipo === "agenda" ? `${hora} cai em ${b.nome}` : "";
}

/* Minutos livres do dia: os blocos "tarefas". `porContexto` e indexado pelo CONJUNTO de contextos do bloco
   ("carro" ou "carro|casa"), para um bloco compartilhado nao contar uma vez por contexto. Hoje conta so o que vem depois de agoraMs. */
function livreNoDia(dataISO, agoraMs) {
  const hoje = dataISO === diaDeAgora(agoraMs), a = new Date(agoraMs);
  const desde = hoje ? a.getHours() * 60 + a.getMinutes() : 0;
  const grade = gradeDoDia(dataISO), out = { geral: 0, porContexto: {} };
  if (!grade) {
    const cru = (PV.cfg || {}).livreSemGrade, h = cru == null ? 2 : Number(cru);
    out.geral = Math.max(0, Math.min((Number.isFinite(h) && h >= 0 ? h : 2) * 60, 1440 - desde));
    return out;
  }
  for (const b of grade) {
    if (b.tipo !== "tarefas") continue;
    const min = Math.max(0, minDeHora(b.fim) - Math.max(minDeHora(b.inicio), desde));
    if (!min) continue;
    const ctxs = contextosVivos(b.contextos);
    if (!ctxs.length) out.geral += min;
    else { const k = ctxs.slice().sort().join("|"); out.porContexto[k] = (out.porContexto[k] || 0) + min; }
  }
  return out;
}

/* O primeiro dia (de hoje a hoje+13) em que o esforco das tarefas com prazo passa do tempo livre. */
function congestionamento(agoraMs) {
  const hoje = new Date(agoraMs);
  const tarefas = [...PV.itens.values()].filter(i => !i.feitoEm && (i.lista === "entrada" || i.lista === "proximas") && diaDoPrazo(i));
  const esf = i => i.minutos || 30;
  let geral = 0;
  const livrePorCtx = {};
  for (let k = 0; k < 14; k++) {
    const dia = diaISO(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k));
    const l = livreNoDia(dia, agoraMs);
    geral += l.geral;
    for (const c in l.porContexto) livrePorCtx[c] = (livrePorCtx[c] || 0) + l.porContexto[c];
    const due = tarefas.filter(i => diaDoPrazo(i) <= dia);
    const E = due.reduce((s, i) => s + esf(i), 0);
    let soma = 0;
    const emAlgum = new Set();
    for (const k in livrePorCtx) {
      const cs = k.split("|");
      cs.forEach(c => emAlgum.add(c));
      soma += Math.min(livrePorCtx[k], due.filter(i => lugaresDe(i).some(c => cs.includes(c))).reduce((s, i) => s + esf(i), 0));
    }
    /* conjuntos que se cruzam nunca contam os minutos de uma tarefa duas vezes */
    const C = geral + Math.min(soma, due.filter(i => lugaresDe(i).some(c => emAlgum.has(c))).reduce((s, i) => s + esf(i), 0));
    if (E > C) {
      const itens = due.slice().sort((a, b) => (esf(b) - esf(a)) || (milhasDe(a) - milhasDe(b)) || (a.criado - b.criado));
      return { ate: dia, esforco: E, livre: C, itens, semEstimativa: due.filter(i => !i.minutos).length };
    }
  }
  return null;
}

function fmtHoras(min) {
  min = Math.round(min);
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : h + "h";
}

function nomeDoDia(dataISO) {
  const hoje = new Date(), f = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dif = Math.round((f(dataLocal(dataISO)) - f(hoje)) / 864e5);
  if (dif === 0) return "hoje";
  if (dif === 1) return "amanhã";
  if (dif >= 2 && dif <= 6) return DIAS_DA_SEMANA[dataLocal(dataISO).getDay()];
  const [, m, d] = String(dataISO).slice(0, 10).split("-");
  return `${d}/${m}`;
}

const textoDoCongestionamento = c =>
  "Congestionamento: " + fmtHoras(c.esforco) + " de tarefas com prazo até " + nomeDoDia(c.ate) + ", e você tem " + fmtHoras(c.livre) + " livres até lá";

/* ---------- Blocos do dia: id, quem pertence a qual, e mudar de bloco ----------
   O id sai do inicio ("12:00" -> "h1200"), nunca e gravado: a grade salva sem id (o editor 1.5 descarta campos
   desconhecidos) continua valendo. A mesma regra de pertencer existe em Java (Agenda.noBloco): mude nas duas. */
const idDoBloco = b => { const m = minDeHora(b.inicio); return "h" + dois(Math.floor(m / 60)) + dois(m % 60); };

/* Os blocos do dia como objetos NOVOS, ja com `id`; null sem grade. Nunca mexe na cfg nem na grade de fabrica. */
function blocosDoDia(dataISO) {
  const g = gradeDoDia(dataISO);
  /* No relogio: pelo inicio em minutos ("9:00" vem antes de "10:00"); a grade gravada pode estar fora de ordem. */
  return g ? g.map(b => Object.assign({}, b, { contextos: (b.contextos || []).slice(), id: idDoBloco(b) })).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio)) : null;
}

/* "HH:MM" do lembrete; so a data vale 09:00 (como msDoQuando). */
const horaDoQuando = quando => String(quando).length >= 16 ? String(quando).slice(11, 16) : "09:00";

/* O item `i` pertence ao bloco `b` ({id, inicio, fim}) do dia `dia`? Com `quando`, pela data e hora; sem, pelo campo `bloco`. */
function noBloco(i, dia, b) {
  if (!i || i.feitoEm || !ATIVAS.includes(i.lista) || i.lista === "referencia") return false;
  if (i.quando) {
    if (String(i.quando).slice(0, 10) !== dia) return false;
    const t = minDeHora(horaDoQuando(i.quando));
    return minDeHora(b.inicio) <= t && t < minDeHora(b.fim);
  }
  return !!i.bloco && i.bloco.dia === dia && i.bloco.id === b.id;
}

function blocoDoItem(i, dia) {
  const bs = blocosDoDia(dia);
  const b = bs && bs.find(x => noBloco(i, dia, x));
  return b ? b.id : null;
}

const minDeAgora = agoraMs => { const a = new Date(agoraMs); return a.getHours() * 60 + a.getMinutes(); };

/* O primeiro bloco de hoje que ainda nao acabou. */
function proximoBloco(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.fim) > m)) || null;
}
function blocoEmAndamento(agoraMs) {
  const bs = blocosDoDia(diaDeAgora(agoraMs)), m = minDeAgora(agoraMs);
  return (bs && bs.find(b => minDeHora(b.inicio) <= m && m < minDeHora(b.fim))) || null;
}

/* O "Próximo bloco" da folha Quando: o primeiro bloco DEPOIS do da propria tarefa (o do relogio faria ela andar para tras)
   que ainda nao acabou. null = nao ha nenhum hoje (vira amanha cedo) ou a tarefa nao esta num bloco de hoje. */
function blocoDepoisDoItem(i, agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), meu = blocoDoItem(i, dia), m = minDeAgora(agoraMs);
  if (!bs || !meu) return null;
  return bs.slice(bs.findIndex(b => b.id === meu) + 1).find(b => minDeHora(b.fim) > m) || null;
}

const abertosNoBloco = (dia, b) => [...PV.itens.values()].filter(i => noBloco(i, dia, b));

/* O bloco de hoje que acabou mais recentemente e ainda tem tarefa aberta. Os itens vem por pontos; no empate, pelo relogio. */
function fimDeBlocoPendente(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia), m = minDeAgora(agoraMs);
  if (!bs) return null;
  const achados = bs.filter(b => minDeHora(b.fim) <= m).map(b => ({ b, lista: abertosNoBloco(dia, b) })).filter(x => x.lista.length);
  if (!achados.length) return null;
  const ult = achados.reduce((a, x) => (minDeHora(x.b.fim) >= minDeHora(a.b.fim) ? x : a));
  const hora = i => i.quando ? msDoQuando(i.quando) : Infinity;
  return { bloco: ult.b, itens: ordenarPorPontos(ult.lista.slice().sort((a, b) => hora(a) - hora(b)), agoraMs) };
}

/* A estrela segue a tarefa: se `i` tinha estrela e `campos` leva o horario para outro dia, a estrela vai para esse dia
   (senao ficaria em "Qualquer hora" de hoje com o horario de amanha). Devolve `campos`, com `hoje` quando muda. */
function estrelaNoDia(i, campos) {
  const dia = campos.quando ? String(campos.quando).slice(0, 10) : "";
  if (i.hoje && dia && dia !== i.hoje) campos.hoje = dia;
  return campos;
}

/* Agora, arredondado para cima de 5 em 5 minutos, "HH:MM" local. */
function horaArredondada(agoraMs) {
  const d = new Date(Math.ceil(agoraMs / 300000) * 300000);
  return dois(d.getHours()) + ":" + dois(d.getMinutes());
}

/* Os campos a gravar para levar `i` a `para` ("proximo" | "amanha" | "qualquer" | {id}). Nunca muda `i`; `quando` nunca fica no passado
   nem fora do bloco de destino: se "agora arredondado" ja passou do fim dele, vale o bloco seguinte do dia e, sem outro, amanha cedo.
   Tudo em minutos (minDeHora), nunca texto: "7:00" sem zero e a virada da meia-noite contam certo. */
function mudarDeBloco(i, para, agoraMs) {
  const hoje = diaDeAgora(agoraMs), comHora = !!i.quando;
  const hhmm = min => dois(Math.floor(min / 60)) + ":" + dois(min % 60);
  const amanha = () => {
    const dia = diaMais(agoraMs, 1), bs = blocosDoDia(dia);
    if (comHora) return estrelaNoDia(i, { quando: bs ? dia + "T" + hhmm(minDeHora(bs[0].inicio)) : adiarPara(i.quando, "amanha", agoraMs) });
    return { bloco: bs ? { dia, id: bs[0].id } : null, hoje: dia, dia };
  };
  /* sempre solta o bloco: com o horario apagado, um bloco velho guardado junto voltaria a mandar */
  if (para === "qualquer") return comHora ? { quando: null, hoje, bloco: null } : { bloco: null, hoje };
  if (para === "amanha") return amanha();
  const bs = blocosDoDia(hoje);
  let b;
  if (para === "proximo") { b = proximoBloco(agoraMs); if (!b) return amanha(); }
  else {
    b = para && bs && bs.find(x => x.id === para.id);
    if (!b) return {};
  }
  if (comHora) {
    const arred = new Date(Math.ceil(agoraMs / 300000) * 300000);
    if (diaISO(arred) !== hoje) return amanha();  // passou da meia-noite
    const m = arred.getHours() * 60 + arred.getMinutes();
    const alvo = bs.slice(bs.findIndex(x => x.id === b.id)).find(x => m < minDeHora(x.fim));
    if (!alvo) return amanha();
    return { quando: hoje + "T" + hhmm(Math.max(m, minDeHora(alvo.inicio))) };
  }
  return { bloco: { dia: hoje, id: b.id }, hoje };
}

/* Os fins de bloco dos proximos `dias` dias, para o aparelho avisar. `ids` e a foto de quem estava no bloco agora. */
function finsDeBlocoParaOAparelho(agoraMs, dias = 7) {
  const hoje = new Date(agoraMs), saida = [];
  for (let k = 0; k < dias; k++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + k), dia = diaISO(d), bs = blocosDoDia(dia);
    if (!bs) continue;
    for (const b of bs) {
      const f = minDeHora(b.fim), fim = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(f / 60), f % 60).getTime();
      if (fim <= agoraMs) continue;
      saida.push({ fim, dia, id: b.id, nome: b.nome, horaInicio: b.inicio, horaFim: b.fim, ids: abertosNoBloco(dia, b).map(i => i.id) });
    }
  }
  return saida;
}

/* Passos dentro de uma tarefa: item.subtarefas = [{id, texto, feito: ms|null}].
   ("passo" de plano de voo e outra coisa: lista "passo".) Regras puras: devolvem copias, nunca mexem no item recebido. */

const novaSubtarefa = texto => ({ id: novoId(), texto: String(texto).trim(), feito: null });

const subtarefasDe = it => (it && Array.isArray(it.subtarefas) ? it.subtarefas : []);

/* Marca ou desmarca um passo. Marcar o ultimo aberto conclui a tarefa; desmarcar um passo de tarefa concluida reabre. */
function marcarSubtarefa(it, subId, feito, agoraMs) {
  const antes = subtarefasDe(it);
  const feitoEm = it && it.feitoEm ? it.feitoEm : null;
  const alvo = antes.find(s => s.id === subId);
  if (!alvo) return { subtarefas: antes.map(s => Object.assign({}, s)), feitoEm, concluiu: false, reabriu: false };
  const subtarefas = antes.map(s => s.id === subId ? Object.assign({}, s, { feito: feito ? agoraMs : null }) : Object.assign({}, s));
  if (feito) {
    const concluiu = alvo.feito == null && !feitoEm && subtarefas.every(s => s.feito != null);
    return { subtarefas, feitoEm: concluiu ? agoraMs : feitoEm, concluiu, reabriu: false };
  }
  const reabriu = !!feitoEm;
  return { subtarefas, feitoEm: null, concluiu: false, reabriu };
}

/* Tirar um passo nunca conclui a tarefa, nem se era o unico aberto. */
const tirarSubtarefa = (it, subId) => subtarefasDe(it).filter(s => s.id !== subId).map(s => Object.assign({}, s));

/* "2/5": passos feitos / total. Vazio quando nao ha passos. */
function contagemDeSubtarefas(it) {
  const l = subtarefasDe(it);
  return l.length ? l.filter(s => s.feito != null).length + "/" + l.length : "";
}

/* ---- detalhes, ordem e fotos de cada passo: nota (texto livre) e fotos (ids) sao opcionais ---- */
const fotosDoPasso = s => (s && Array.isArray(s.fotos) ? s.fotos : []);
const detalhesDoPasso = s => (s && typeof s.nota === "string" ? s.nota : "");
/* O que a lista mostra em etiquetas pequenas: "nota" e "N foto(s)". */
function rotulosDoPasso(s) {
  const n = fotosDoPasso(s).length, r = [];
  if (detalhesDoPasso(s).trim()) r.push("nota");
  if (n) r.push(n === 1 ? "1 foto" : n + " fotos");
  return r;
}
const passoTemDetalhes = s => rotulosDoPasso(s).length > 0;

/* Muda o texto e/ou os detalhes de um passo. Texto vazio e ignorado (o passo nunca fica sem texto); detalhes
   vazios tiram o campo. Devolve a lista nova de passos, como tirarSubtarefa. */
function editarSubtarefa(it, subId, campos) {
  const c = campos || {};
  return subtarefasDe(it).map(s => {
    const novo = copia(s);
    if (s.id !== subId) return novo;
    if ("texto" in c) { const t = String(c.texto == null ? "" : c.texto).trim(); if (t) novo.texto = t; }
    if ("nota" in c) { const n = String(c.nota == null ? "" : c.nota).trim(); if (n) novo.nota = n; else delete novo.nota; }
    return novo;
  });
}
/* Poe o passo da posicao k na posicao j (fora do intervalo, vai para a ponta). Nunca perde nem repete passo. */
function colocarPasso(lista, k, j) {
  if (k < 0 || !isFinite(j)) return lista;
  const alvo = Math.max(0, Math.min(lista.length - 1, Math.trunc(j)));
  if (alvo === k) return lista;
  const [s] = lista.splice(k, 1);
  lista.splice(alvo, 0, s);
  return lista;
}
/* Setas: delta -1 sobe, 1 desce. */
function moverSubtarefa(it, subId, delta) {
  const l = subtarefasDe(it).map(copia), k = l.findIndex(s => s.id === subId);
  return colocarPasso(l, k, k + (Number(delta) || 0));
}
/* Arrastar: `indice` e a posicao do passo na lista nova (0 = primeiro). */
function moverSubtarefaPara(it, subId, indice) {
  const l = subtarefasDe(it).map(copia);
  return colocarPasso(l, l.findIndex(s => s.id === subId), Number(indice));
}
/* Troca as fotos de um passo (lista de ids, sem repetir); lista vazia tira o campo. */
function fotosDaSubtarefa(it, subId, fotos) {
  const ids = [...new Set((Array.isArray(fotos) ? fotos : []).filter(f => typeof f === "string" && f))];
  return subtarefasDe(it).map(s => {
    const novo = copia(s);
    if (s.id !== subId) return novo;
    if (ids.length) novo.fotos = ids; else delete novo.fotos;
    return novo;
  });
}
/* Links http e https de um texto, sem repetir e sem a pontuacao do fim (so estes viram link clicavel). */
function linksDoTexto(texto) {
  const achados = String(texto == null ? "" : texto).match(/https?:\/\/[^\s<>"]+/gi) || [];
  return [...new Set(achados.map(u => u.replace(u.includes("(") ? /[.,;:!?'…]+$/ : /[.,;:!?'…)\]]+$/, "")))].filter(u => /^https?:\/\/[^/?#]/i.test(u)).slice(0, 8);
}

"use strict";
/* Acoes que se repetem: todo dia, em dias da semana ou todo mes num dia. Cada repeticao (a ocorrencia) e
   uma tarefa comum, que se conclui, adia, filtra e entra em Hoje como qualquer outra, com o campo
   `serie: { id, data }`. A regra mora em cfg["serie.<id>"] (sem lista nova: o Android e o Ditado so leem
   as cinco de sempre) = { regra, modelo, datas, inicio, ate, geradaAte }:
   - regra: { tipo: "dia" } | { tipo: "semana", dias: [0..6] } (domingo = 0) | { tipo: "mes", diaDoMes: 1..31 };
   - modelo: o que cada ocorrencia copia (titulo, nota, lista, rota, sub, milhas, minutos, lugares, quem,
     urgente, importante, alarme). Fotos, passos, ia, plano, sapo, bloco e hoje ficam de fora;
   - datas: a distancia em dias ate a data da ocorrencia, mais a hora:
     { lembrete: { dias, hora } | null, prazo: { dias, hora: "HH:MM" | "" } | null, dia: { dias } | null };
   - inicio: a primeira ocorrencia; ate: a ultima data permitida (null = sem fim); geradaAte: ate onde a serie
     ja nasceu gerada (so muda quando a Ficha a cria ou muda). Apagar a serie = gravar null.
   O avanco da geracao mora numa chave propria, cfg["gerada.<id>"] = "AAAA-MM-DD"; vale o maior entre ela e o
   geradaAte da serie. O gerador so grava essa chave e nunca a serie: o cfg se junta chave por chave, entao um
   aparelho atrasado nao ressuscita uma serie apagada nem desfaz um `ate` ou um modelo mudado em outro aparelho.

   Regras que nao podem quebrar:
   - o id da ocorrencia e "r-" + id da serie + "-" + AAAAMMDD, sem "@" (o app usa id@quando nas respostas
     dos avisos): o PC e o celular criam o mesmo id, e o banco junta as duas versoes numa so;
   - toda ocorrencia nasce por Banco.criarItem, que so cria se o id nao existe (aqui ou no banco, mesmo no
     lixo ou editada); e geradaAte so anda para a frente: uma ocorrencia excluida nao volta;
   - na nuvem, so se gera logo depois de ler o banco (30 s); a virada do dia rele o banco antes de gerar;
   - a referencia de uma ocorrencia e sempre `serie.data`, o dia planejado, e nunca a data para a qual ela
     foi adiada. */

const DIAS_DA_REPETICAO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MAX_ATRASADAS = 31;  // atraso maior que isso: ficam so as mais recentes
/* onde mora uma ocorrencia aberta; a que virou anotacao, passo, item guardado num plano ou foi para o lixo
   nao e tocada pelas operacoes da serie */
const LISTAS_DA_SERIE = ["entrada", "proximas", "aguardando", "umdia"];
const CAMPOS_DO_MODELO = ["titulo", "nota", "lista", "rota", "sub", "milhas", "minutos", "quem", "urgente", "importante", "alarme"];

/* ---------- o calendario, em "AAAA-MM-DD" (conta em UTC: sem horario de verao no meio) ---------- */
const ehDataISO = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const ehHora = h => typeof h === "string" && /^\d{2}:\d{2}$/.test(h);
const msUTC = iso => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
const somarDias = (iso, n) => new Date(msUTC(iso) + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (de, ate) => Math.round((msUTC(ate) - msUTC(de)) / 864e5);
const diaDaSemana = iso => new Date(msUTC(iso)).getUTCDay();
const diasNoMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();  // m de 1 a 12

/* A regra limpa, ou null quando nao vale (semana sem dia, dia do mes fora de 1 a 31). */
function regraValida(r) {
  if (!r || typeof r !== "object") return null;
  if (r.tipo === "dia") return { tipo: "dia" };
  if (r.tipo === "semana") {
    const dias = [...new Set((Array.isArray(r.dias) ? r.dias : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
    return dias.length ? { tipo: "semana", dias } : null;
  }
  if (r.tipo === "mes") { const n = Number(r.diaDoMes); return Number.isInteger(n) && n >= 1 && n <= 31 ? { tipo: "mes", diaDoMes: n } : null; }
  return null;
}
const mesmaRegra = (a, b) => JSON.stringify(regraValida(a)) === JSON.stringify(regraValida(b));
/* O dia `iso` e uma data da regra? No mes, o dia que nao existe vira o ultimo do mes (31 em abril = 30). */
function caiNaRegra(regra, iso) {
  const r = regraValida(regra);
  if (!r || !ehDataISO(iso)) return false;
  if (r.tipo === "dia") return true;
  if (r.tipo === "semana") return r.dias.includes(diaDaSemana(iso));
  const [a, m, d] = iso.split("-").map(Number);
  return d === Math.min(r.diaDoMes, diasNoMes(a, m));
}
/* As datas da regra estritamente depois de `depoisDe`, ate `ate` (inclusive; null = sem fim), no maximo `limite`. */
function proximasDatas(regra, depoisDe, ate, limite) {
  const r = regraValida(regra), out = [];
  if (!r || !ehDataISO(depoisDe) || !(limite > 0) || (ate != null && !ehDataISO(ate))) return out;
  if (ate == null && !Number.isFinite(limite)) return out;  // sem fim e sem limite: nunca acabaria
  if (r.tipo === "mes") {
    let [a, m] = depoisDe.split("-").map(Number);
    while (out.length < limite) {
      const d = `${a}-${dois(m)}-${dois(Math.min(r.diaDoMes, diasNoMes(a, m)))}`;
      if (ate != null && d > ate) break;
      if (d > depoisDe) out.push(d);
      if (++m > 12) { m = 1; a++; }
    }
    return out;
  }
  /* dia a dia; sem `ate`, toda semana tem pelo menos uma data da regra */
  const teto = ate != null ? diasEntre(depoisDe, ate) : 7 * limite + 7;
  for (let k = 1, d = somarDias(depoisDe, 1); k <= teto && out.length < limite; k++, d = somarDias(d, 1)) {
    if (caiNaRegra(r, d)) out.push(d);
  }
  return out;
}
/* As datas a criar agora, em ordem: as da regra depois de geradaAte e ate hoje (inclusive), no maximo as 31
   mais recentes, mais a primeira depois de hoje, para a proxima sempre existir com antecedencia. Nunca antes
   de `inicio` nem depois de `ate`. */
function ocorrenciasAGerar(serie, hojeISO) {
  if (!serie || typeof serie !== "object" || !ehDataISO(hojeISO)) return [];
  const regra = regraValida(serie.regra);
  if (!regra) return [];
  const antesDoInicio = ehDataISO(serie.inicio) ? somarDias(serie.inicio, -1) : "";
  let depoisDe = ehDataISO(serie.geradaAte) ? serie.geradaAte : antesDoInicio;
  if (!depoisDe) return [];
  if (antesDoInicio && depoisDe < antesDoInicio) depoisDe = antesDoInicio;
  const ate = ehDataISO(serie.ate) ? serie.ate : null, fim = ate && ate < hojeISO ? ate : hojeISO;
  const atrasadas = fim > depoisDe ? proximasDatas(regra, depoisDe, fim, Infinity).slice(-MAX_ATRASADAS) : [];
  const [proxima] = proximasDatas(regra, hojeISO, ate, 1);
  return proxima && proxima > depoisDe ? atrasadas.concat(proxima) : atrasadas;
}

/* ---------- a ocorrencia ---------- */
const idDaOcorrencia = (serieId, D) => "r-" + serieId + "-" + String(D).replace(/-/g, "");
/* A data-ancora de uma tarefa: a do lembrete; senao o dia marcado; senao a do prazo; senao hoje. */
function ancoraDe(it, hojeISO = diaISO()) {
  const q = it && it.quando ? String(it.quando).slice(0, 10) : "";
  if (ehDataISO(q)) return q;
  if (it && ehDataISO(it.dia)) return it.dia;
  const p = it && it.prazo ? String(it.prazo).slice(0, 10) : "";
  return ehDataISO(p) ? p : hojeISO;
}
/* As datas da tarefa como distancia ate `ancora` (cada ocorrencia recebe a mesma distancia da sua data). */
function datasDoModelo(it, ancora = ancoraDe(it)) {
  const q = String((it && it.quando) || ""), p = String((it && it.prazo) || "");
  return {
    lembrete: ehDataISO(q.slice(0, 10)) && ehHora(q.slice(11, 16)) ? { dias: diasEntre(ancora, q.slice(0, 10)), hora: q.slice(11, 16) } : null,
    prazo: ehDataISO(p.slice(0, 10)) ? { dias: diasEntre(ancora, p.slice(0, 10)), hora: ehHora(p.slice(11, 16)) ? p.slice(11, 16) : "" } : null,
    dia: it && ehDataISO(it.dia) ? { dias: diasEntre(ancora, it.dia) } : null,
  };
}
/* Os campos de data da ocorrencia do dia D. Sem nenhuma data no modelo, a ocorrencia ganha o dia D. */
function aplicarDatas(datas, D) {
  const d = datas || {}, out = {}, dias = x => (Number.isInteger(x.dias) ? x.dias : 0);
  if (d.lembrete && ehHora(d.lembrete.hora)) out.quando = somarDias(D, dias(d.lembrete)) + "T" + d.lembrete.hora;
  if (d.prazo) out.prazo = somarDias(D, dias(d.prazo)) + (ehHora(d.prazo.hora) ? "T" + d.prazo.hora : "");
  if (d.dia) out.dia = somarDias(D, dias(d.dia));
  if (!out.quando && !out.prazo && !out.dia) out.dia = D;
  return out;
}
/* O modelo que a serie guarda, a partir da tarefa (os lugares sempre pelos dois campos). */
function modeloDe(it) {
  const m = {};
  for (const k of CAMPOS_DO_MODELO) if (it[k] !== undefined && it[k] !== null) m[k] = copia(it[k]);
  m.lista = it.lista === "aguardando" ? "aguardando" : "proximas";
  return porLugares(m, lugaresDe(it));
}
/* A ocorrencia do dia D, nova: o modelo, as datas e a marca da serie. */
function novaOcorrencia(serie, serieId, D) {
  const m = (serie && serie.modelo) || {}, campos = {};
  for (const k of CAMPOS_DO_MODELO) if (m[k] !== undefined && m[k] !== null) campos[k] = copia(m[k]);
  const it = novoItem(Object.assign(campos, { id: idDaOcorrencia(serieId, D), lista: m.lista === "aguardando" ? "aguardando" : "proximas",
    serie: { id: serieId, data: D } }, aplicarDatas(serie && serie.datas, D)));
  return porLugares(it, lugaresDe(m));
}

/* ---------- as series guardadas ---------- */
const serieDe = id => { const v = id && (PV.cfg || {})["serie." + id]; return v && typeof v === "object" && !Array.isArray(v) ? v : null; };
/* Ate onde a serie ja foi gerada: o maior entre o geradaAte dela e o avanco guardado em gerada.<id>. */
function geradaAteDe(id, serie) {
  const g = (PV.cfg || {})["gerada." + id], s = serie && serie.geradaAte;
  return [s, g].filter(ehDataISO).sort().pop() || null;
}
/* E uma ocorrencia: tem a marca da serie e esta numa lista da serie ou em Concluidos. A anotacao, o passo e o
   item guardado num plano que vieram de uma ocorrencia agem como item comum. */
const ehOcorrencia = it => !!(it && it.serie && typeof it.serie === "object" && it.serie.id && (LISTAS_DA_SERIE.includes(it.lista) || it.lista === "feito"));
/* A serie de uma ocorrencia, se ela ainda existe. */
const serieDoItem = it => (ehOcorrencia(it) ? serieDe(it.serie.id) : null);
function seriesGuardadas() {
  const cfg = PV.cfg || {};
  return Object.keys(cfg).filter(k => k.startsWith("serie.")).map(k => [k.slice(6), serieDe(k.slice(6))]).filter(([, s]) => s);
}
/* As ocorrencias abertas da serie: sem feitoEm e numa das listas da serie. */
const ocorrenciasAbertas = serieId => [...PV.itens.values()].filter(i => i.serie && i.serie.id === serieId && !i.feitoEm && LISTAS_DA_SERIE.includes(i.lista));

/* Cria o que falta de cada serie (pelo Banco.criarItem) e anda o gerada.<id>. Com `soSerie`, so aquela. Devolve
   quantas datas criou. Nunca grava a serie. */
function gerarOcorrencias(agoraMs, soSerie) {
  const hoje = diaISO(new Date(agoraMs)), mudou = {};
  let n = 0;
  for (const [id, serie] of seriesGuardadas()) {
    if (soSerie && id !== soSerie) continue;
    const datas = ocorrenciasAGerar(Object.assign({}, serie, { geradaAte: geradaAteDe(id, serie) }), hoje);
    if (!datas.length) continue;
    for (const D of datas) Banco.criarItem(novaOcorrencia(serie, id, D));
    mudou["gerada." + id] = datas[datas.length - 1];
    n += datas.length;
  }
  if (n) Banco.cfg(mudou);
  return n;
}
/* Na nuvem, so logo depois de ler o banco: o cache, ou um aparelho que dormiu, pode trazer uma serie velha. */
const FRESCOR_PARA_GERAR = 30000;
const podeGerarOcorrencias = () => !!PV.pronto && !PV.precisaEntrar && (!Banco.nuvem || (PV.leuEm > 0 && agora() - PV.leuEm < FRESCOR_PARA_GERAR));
const gerarSePuder = agoraMs => (podeGerarOcorrencias() ? gerarOcorrencias(agoraMs) : 0);
/* A virada do dia: na nuvem, le o banco de novo (a resposta cai no aoMudarDados, que gera); sem nuvem, gera ja. */
function gerarNaViradaDoDia(agoraMs) {
  if (!Banco.nuvem) return gerarSePuder(agoraMs);
  Promise.resolve(Banco.atualizar()).catch(() => {});
  return 0;
}

/* ---------- na tela ---------- */
/* "↻ todo dia", "↻ seg · qua" ou "↻ todo dia 10" */
function textoDaRegra(regra) {
  const r = regraValida(regra);
  if (!r) return "";
  if (r.tipo === "dia") return "↻ todo dia";
  if (r.tipo === "mes") return "↻ todo dia " + r.diaDoMes;
  return "↻ " + r.dias.map(d => DIAS_DA_REPETICAO[d].toLowerCase()).join(" · ");
}

/* ---------- criar e mudar a regra (a Ficha chama antes de gravar a tarefa) ---------- */
/* A data da primeira ocorrencia de uma tarefa que passa a se repetir, e a ancora das distancias das datas.
   Vale a primeira data da tarefa (lembrete, dia, prazo) que cai na regra: com lembrete 2 dias antes e prazo no
   dia 10, "Todo mês, dia 10" pega o prazo. Sem nenhuma, a ancora de sempre, e a ocorrencia fica na primeira data
   da regra a partir dela (nunca duas no mesmo mes por causa da ancora). */
function inicioDaSerie(regra, it, hojeISO = diaISO()) {
  const q = it.quando ? String(it.quando).slice(0, 10) : "", p = it.prazo ? String(it.prazo).slice(0, 10) : "";
  const casa = [q, it.dia, p].find(d => ehDataISO(d) && caiNaRegra(regra, d));
  if (casa) return { ancora: casa, data: casa };
  const ancora = ancoraDe(it, hojeISO);
  return { ancora, data: proximasDatas(regra, somarDias(ancora, -1), null, 1)[0] || ancora };
}
/* Copia de `it` para `alvo` os campos do modelo que mudaram ("lugares" = contexto e contextos). */
function copiarDoItem(alvo, it, campos) {
  for (const c of campos) {
    if (c === "lugares") porLugares(alvo, lugaresDe(it));
    else alvo[c] = it[c] == null ? null : copia(it[c]);
  }
  return alvo;
}
/* Manda para o lixo as ocorrencias abertas da serie com data depois de D (menos `exceto`). Devolve [item, lista de antes]. */
function lixoDepoisDe(serieId, D, exceto) {
  const sairam = [];
  for (const o of ocorrenciasAbertas(serieId)) {
    if (o.id === exceto || !(o.serie.data > D)) continue;
    sairam.push([o, o.lista]);
    o.lista = "lixo"; Banco.item(o);
  }
  return sairam;
}
/* A serie que a Ficha cria (ou muda) comeca a gerar de hoje: nada de copias atrasadas de uma tarefa antiga. */
const geradaAteDaFicha = data => { const ontem = somarDias(diaISO(), -1); return data > ontem ? data : ontem; };
/* Uma tarefa comum passa a se repetir: ela vira a primeira ocorrencia (mantem o id) e o modelo e as datas saem dela.
   Sem nenhuma data, ganha o dia da primeira ocorrencia, como as outras. So a serie nova e gerada. */
function criarSerieDoItem(it, regra) {
  const id = novoId(), { ancora, data } = inicioDaSerie(regra, it), datas = datasDoModelo(it, ancora);
  Banco.cfg({ ["serie." + id]: { regra, modelo: modeloDe(it), datas, inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) } });
  if (!datas.lembrete && !datas.prazo && !datas.dia) it.dia = data;
  it.serie = { id, data };
  return () => gerarOcorrencias(agora(), id);
}
/* Numa ocorrencia, Não ou outra regra valem desta em diante: a serie velha acaba nesta (o dia planejado, nunca o
   adiado), as abertas depois dela vao para o lixo e, com outra regra, nasce uma serie nova com esta como a primeira,
   com o modelo e as datas da velha (mais o que ele mudou agora na Ficha). Com Não, esta vira tarefa comum. */
function mudarRegraDaOcorrencia(it, velha, regra, conteudo) {
  const sid = it.serie.id, D0 = it.serie.data, mudou = {};
  mudou["serie." + sid] = Object.assign(copia(velha), { ate: velha.ate && velha.ate < D0 ? velha.ate : D0 });
  lixoDepoisDe(sid, D0, it.id);
  if (!regra) { delete it.serie; Banco.cfg(mudou); return null; }
  const id = novoId(), data = proximasDatas(regra, somarDias(D0, -1), null, 1)[0] || D0;
  mudou["serie." + id] = { regra, modelo: copiarDoItem(copia(velha.modelo || {}), it, conteudo), datas: copia(velha.datas || {}), inicio: data, ate: null, geradaAte: geradaAteDaFicha(data) };
  it.serie = { id, data };
  Banco.cfg(mudou);
  return () => gerarOcorrencias(agora(), id);
}
/* "Esta e as próximas": o modelo da serie e as ocorrencias abertas depois desta recebem os mesmos campos. */
function aplicarNasProximas(it, campos) {
  const sid = it.serie && it.serie.id, s = serieDe(sid);
  if (!s) return;
  Banco.cfg({ ["serie." + sid]: Object.assign(copia(s), { modelo: copiarDoItem(copia(s.modelo || {}), it, campos) }) });
  for (const o of ocorrenciasAbertas(sid)) if (o.id !== it.id && o.serie.data > it.serie.data) Banco.item(copiarDoItem(copia(o), it, campos));
}
/* A etiqueta da ocorrencia aberta: o texto da regra da serie dela. Sem etiqueta quando nenhuma outra vem depois dela
   (a serie acabou nela ou antes, por "Esta e as proximas", "Nao" ou mudar a regra). */
function etiquetaDaSerie(i) {
  if (!i || !i.serie || i.feitoEm) return "";
  const s = serieDoItem(i), segue = s && (!ehDataISO(s.ate) || proximasDatas(s.regra, i.serie.data, s.ate, 1).length > 0);
  const t = segue ? textoDaRegra(s.regra) : "";
  return t ? `<span class="etq">${esc(t)}</span>` : "";
}

"use strict";
/* Anotacoes: item da lista "referencia" (o id interno continua; so o nome na tela muda).
   Aqui so as regras: virar anotacao, a pasta de cada uma e a arvore de pastas. Sem tela e sem banco.
   Quem grava e o chamador, por Banco.item: so assim marcas.quando avanca e o lembrete antigo nao volta do banco. */

/* Tira do item tudo o que o faria tocar, entrar no Hoje ou contar em plano. So muda campos; nao grava.
   A rota do plano fica com ele (herda antes de soltar o plano). milhas, fotos, nota, titulo, rota, sub e feitoEm nao mudam. */
function paraAnotacao(it) {
  if (!it) return it;
  const plano = it.plano ? PV.planos.get(it.plano) : null;
  if (!rotaPorId(it.rota) && plano) { const r = rotaDoPlano(plano); if (r) it.rota = r; }
  it.lista = "referencia";
  it.hoje = null; it.dia = null; it.quando = null; it.prazo = null;
  it.sapo = false; it.bloco = null;
  if (!(plano && plano.origem === it.id)) { it.plano = null; it.escala = null; }
  return it;
}

/* A pasta da anotacao: rota e subcategoria vivas, ou null onde foram apagadas. */
function pastaDaAnotacao(i) {
  const rota = rotaPorId(rotaDoItem(i));
  return { rota, sub: rota ? subDaRota(rota.id, i && i.sub) : null };
}

/* "Saude › Exames", "Saude" ou "Sem pasta". */
function nomeDaPasta(rotaId, subId) {
  const r = rotaPorId(rotaId);
  if (!r) return "Sem pasta";
  const s = subDaRota(rotaId, subId);
  return s ? r.nome + " › " + s.nome : r.nome;
}

/* As pastas com anotacao: rotas na ordem, depois "Sem pasta"; em cada rota as subcategorias na ordem, depois "Sem subcategoria".
   Cada grupo com a mais nova primeiro. Pasta vazia nao entra. */
function arvoreDeAnotacoes(lista) {
  const porRota = new Map();
  for (const i of lista || []) {
    const { rota, sub } = pastaDaAnotacao(i), a = rota ? rota.id : "", b = sub ? sub.id : "";
    if (!porRota.has(a)) porRota.set(a, new Map());
    const m = porRota.get(a);
    if (!m.has(b)) m.set(b, []);
    m.get(b).push(i);
  }
  const monta = (rota, m) => {
    const subs = rota ? rota.subs.filter(s => m.has(s.id)).map(s => ({ sub: s, itens: m.get(s.id) })) : [];
    if (m.has("")) subs.push({ sub: null, itens: m.get("") });
    const grupos = subs.map(g => ({ sub: g.sub, itens: g.itens.slice().sort((x, y) => (y.criado || 0) - (x.criado || 0)) }));
    return { rota, n: grupos.reduce((s, g) => s + g.itens.length, 0), grupos };
  };
  const out = rotas().filter(r => porRota.has(r.id)).map(r => monta(r, porRota.get(r.id)));
  if (porRota.has("")) out.push(monta(null, porRota.get("")));
  return out;
}

/* ---------- na tela ---------- */
/* A arvore de pastas dentro do Arquivo. `abrirTudo` (busca ativa) ignora o que estava recolhido. */
function telaAnotacoes(lista, abrirTudo) {
  const arv = arvoreDeAnotacoes(lista);
  if (!arv.length) return vazio("Nenhuma anotação", "Use + Anotação para tirar algo da cabeça sem virar tarefa.");
  const aberto = k => abrirTudo || !T.anotFechado.has(k);
  const no = (k, nome, n, corpo, classe) => { const ab = aberto(k);
    return `<section class="no-hangar ${classe}"><header><button class="recolher" data-acao="anot-recolher" data-k="${esc(k)}" aria-expanded="${ab}"><span class="seta">${ab ? "▾" : "▸"}</span><span class="nome">${nome}</span><span class="etq">${n}</span></button></header>${ab ? `<div class="corpo-hangar">${corpo}</div>` : ""}</section>`; };
  const data = i => { const d = i.criado ? new Date(i.criado) : null; return d && !isNaN(d) ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : ""; };
  const linha = i => `<div class="ficha" style="grid-template-columns:minmax(0,1fr) auto"><button class="corpo" data-acao="editar" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo)}</span></button><span class="lado apagado mono" style="padding:0 10px;align-self:center">${esc(data(i))}</span></div>`;
  return `<div class="fichas">${arv.map(f => {
    const rk = "r:" + (f.rota ? f.rota.id : "sem");
    const corpo = f.grupos.map(g => { const sk = rk + ":s:" + (g.sub ? g.sub.id : "nsub");
      return no(sk, esc(g.sub ? g.sub.nome : "Sem subcategoria") + " · " + g.itens.length, "", `<div class="fichas">${g.itens.map(linha).join("")}</div>`, "nivel2"); }).join("");
    return no(rk, esc(f.rota ? f.rota.nome : "Sem pasta") + " · " + f.n, "", corpo, "nivel1");
  }).join("")}</div>`;
}

const ACOES_ANOTACOES = {
  "anot-recolher"(d) { if (T.anotFechado.has(d.k)) T.anotFechado.delete(d.k); else T.anotFechado.add(d.k); desenhar(); },
  "anot-nova"() { abrirCaptura("despejo"); },
  /* Salva o que ele digitou e leva para Proximas acoes, na mesma pasta; abre a ficha de tarefa. */
  async "anot-virar-tarefa"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (await salvarItem(d.id, { lista: "proximas" })) { abrirEdicao(d.id); brinde("Virou tarefa em Próximas ações."); }
  },
  "despejo-vira"(d) { C.vira = d.v === "entrada" ? "entrada" : "anotacao"; guardarDigitado(); botoesMudaram(); redesenharFolha("#c-texto"); },
};

/* Regras do Registro: quem fez, de onde e o que mudou, em portugues claro.
   So funcoes puras: sem tela e sem banco. Quem desenha escapa o texto (esc) antes de mostrar. */

const REG_MOBILE = /Android|iPhone|iPad|Mobile/i;
const REG_IGNORADAS = ["mudado", "marcas", "id", "criado"];
/* ao virar anotacao a limpeza de datas, sapo, bloco e plano acontece junto: a frase e uma so */
const REG_LIMPEZA_ANOTACAO = ["hoje", "dia", "quando", "prazo", "sapo", "bloco", "plano", "escala", "rota", "sub"];
const REG_LISTAS = { entrada: "Caixa de entrada", proximas: "Próximas ações", aguardando: "Aguardando", umdia: "Um dia, talvez", referencia: "Anotações", passo: "Passos de um plano", origem: "Guardados num plano", feito: "Concluídos", lixo: "Lixo" };
const REG_CRIOU = { entrada: "Criou na Caixa de entrada", proximas: "Criou em Próximas ações", aguardando: "Criou em Aguardando", umdia: "Criou em Um dia, talvez", passo: "Criou como passo de um plano", origem: "Criou guardado num plano", feito: "Criou já concluída", lixo: "Criou no Lixo" };
const REG_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function rotuloDaOrigem({ origem, agente, via } = {}) {
  const ag = typeof agente === "string" ? agente : "";
  const celular = REG_MOBILE.test(ag);
  let r;
  if (origem === "app") r = "Celular · app";
  else if (origem === "site") r = celular ? "Celular · site" : "PC · site";
  else if (origem === "celular-captura") r = "Celular · Caixa de entrada (ícone ou Compartilhar)";
  else if (origem === "celular-aviso") r = "Celular · botão do aviso";
  else if (origem) r = "Outro programa";
  else if (ag.includes("Python-urllib")) r = "PC · Ditado";
  else if (ag.includes("Dalvik")) r = "Celular · app 1.6 (fora da tela)";
  else if (/^Mozilla\//.test(ag)) r = celular ? "Celular · versão antiga (app 1.6 ou site sem recarregar)" : "PC · site (versão antiga, sem recarregar)";
  else if (!agente) r = "Manutenção (direto no banco)";
  else r = "Outro programa";
  if (via === "aviso:feito") r += " · pelo aviso (Feito)";
  else if (via === "aviso:adiado") r += " · pelo aviso (Adiar)";
  return r;
}

function tipoDoRotulo(rotulo) {
  const r = String(rotulo || "");
  return r.startsWith("PC") ? "PC" : r.startsWith("Celular") ? "Celular" : "";
}

/* "PC 1", "PC 2"... so para o tipo que tem 2 ou mais aparelhos nas linhas; o mais antigo e o 1. */
function numerarAparelhos(linhas, primeiras) {
  const menor = new Map(), tipoDe = new Map();
  for (const l of linhas || []) {
    if (!l || !l.aparelho) continue;
    const tipo = tipoDoRotulo(rotuloDaOrigem(l));
    if (!tipo) continue;
    if (!tipoDe.has(l.aparelho)) tipoDe.set(l.aparelho, tipo);
    if (!menor.has(l.aparelho) || l.id < menor.get(l.aparelho)) menor.set(l.aparelho, l.id);
  }
  const chave = a => (primeiras && primeiras.has(a) ? primeiras.get(a) : menor.get(a));
  const saida = new Map();
  for (const tipo of ["PC", "Celular"]) {
    const aps = [...tipoDe].filter(([, t]) => t === tipo).map(([a]) => a);
    if (aps.length < 2) continue;
    aps.sort((a, b) => chave(a) - chave(b));
    aps.forEach((a, k) => saida.set(a, tipo + " " + (k + 1)));
  }
  return saida;
}

function rotuloDaLinha(linha, numeros) {
  const r = rotuloDaOrigem(linha || {});
  const n = numeros && linha && numeros.get(linha.aparelho);
  return n ? r.replace(/^(PC|Celular)/, n) : r;
}

/* "2026-12-06" -> "06/12"; com hora -> "06/12 09:30"; ano diferente do atual acrescenta "/AA". */
function dataDaFrase(iso, agoraMs = agora()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  const ano = Number(m[1]) !== new Date(agoraMs).getFullYear() ? "/" + m[1].slice(2) : "";
  return `${m[3]}/${m[2]}${ano}${m[4] ? " " + m[4] + ":" + m[5] : ""}`;
}

const regVazio = v => v == null || v === "" || (Array.isArray(v) && !v.length);
/* Numa mudanca, null, undefined, "", [] e false sao o mesmo nada: de nada para nada nao e frase
   (o banco ve null -> [] como mudanca; ninguem ve isso na tela). */
const regNada = v => regVazio(v) || v === false;
const regChavesQueMudaram = c => Object.keys(c).filter(k => !REG_IGNORADAS.includes(k) && !(Array.isArray(c[k]) && regNada(c[k][0]) && regNada(c[k][1])));
const regCorta = (s, n) => String(s == null ? "" : s).slice(0, n);
/* rota ou subcategoria que nao existe mais: o id dela nao diz nada a ninguem */
const regRota = id => (id ? ((rotaPorId(id) || {}).nome || "uma rota apagada") : "Sem rota");
const regSub = (rota, id) => (id ? ((subDaRota(rota, id) || {}).nome || "uma subcategoria apagada") : "—");
const regOuTraco = v => (regVazio(v) ? "—" : String(v));
const regListaNome = l => REG_LISTAS[l] || String(l || "");
const regTemPasta = c => ("rota" in c) || ("sub" in c);

function regPasta(campos, atual) {
  if (regTemPasta(campos)) {
    const rota = "rota" in campos ? campos.rota[1] : atual && atual.rota;
    const sub = "sub" in campos ? campos.sub[1] : atual && atual.sub;
    return nomeDaPasta(rota, sub);
  }
  if (atual) { const p = pastaDaAnotacao(atual); return nomeDaPasta(p.rota && p.rota.id, p.sub && p.sub.id); }
  return null;
}

/* O campo `ia` (agente de IA): uma frase por mudanca de fase, ver agente-ia.js. */
function regFrasesIA(a, b) {
  if (!b) return ["Deixou de ser tarefa de agente de IA"];
  const nome = b.agente || "de IA";
  if (!a) return b.estado === "com" ? ["Marcou para um agente de IA", "Mandou para o agente " + nome] : ["Marcou para um agente de IA"];
  if (b.aprovadoEm && b.aprovadoEm !== a.aprovadoEm) return ["Aprovou o trabalho do agente"];
  const nA = Array.isArray(a.ajustes) ? a.ajustes.length : 0, nB = Array.isArray(b.ajustes) ? b.ajustes.length : 0;
  if (nB > nA) return ["Pediu ajustes ao agente"];
  if (a.estado !== b.estado) {
    if (b.estado === "com") return ["Mandou para o agente " + nome];
    if (b.estado === "revisar") return ["O agente terminou: para revisar"];
    return ["Mudou o agente de IA"];
  }
  if ((a.agente || "") !== (b.agente || "")) return ["Mudou o agente de IA"];
  if ((a.pedido || "") !== (b.pedido || "") || (a.link || "") !== (b.link || "")) return ["Mudou o pedido ao agente"];
  return [];
}
/* Os nomes dos lugares vivos de um lado da frase; local apagado nao conta, e sem nenhum vale "Qualquer lugar". */
const regLugares = (contexto, contextos) => lugaresDe({ contexto: contexto || "", contextos }).map(nomeCtx).filter(Boolean).join(" · ") || "Qualquer lugar";
function regFrasesItem(l, atual, agoraMs) {
  const c = l.campos || {}, out = [];
  if (l.acao === "criou") {
    const lista = c.lista && c.lista[1];
    if (lista === "referencia") out.push("Criou como anotação em " + (regPasta(c, atual) || "Sem pasta"));
    else out.push(REG_CRIOU[lista] || "Criou");
    return out;
  }
  if (l.acao === "apagou") return ["Apagou de vez"];
  const chaves = regChavesQueMudaram(c);
  let virouAnotacao = false, outros = false;
  const par = k => c[k] || [null, null];
  for (const k of chaves) {
    const [a, b] = par(k);
    if (k === "lista") {
      if (b === "referencia") { virouAnotacao = true; const p = regPasta(c, atual); out.push(p ? "Virou anotação em " + p : "Virou anotação"); }
      else if (a === "referencia" && b === "proximas") out.push("Virou tarefa em Próximas ações");
      else if (b === "lixo") out.push("Foi para o lixo");  // antes do "passo": apagar um plano manda os passos ao lixo
      else if (a === "lixo") out.push("Saiu do lixo para " + regListaNome(b));
      else if (c.ia && (a === "proximas" || a === "aguardando") && (b === "proximas" || b === "aguardando")) continue;  // a frase do agente ja diz
      else if (b === "feito") out.push("Foi para Concluídos");
      else if (a === "passo") out.push("Virou tarefa");
      else out.push("Foi para " + regListaNome(b));
    } else if (k === "titulo") out.push(`Mudou o título: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "nota") out.push("Mudou os detalhes");
    else if (k === "feitoEm") {
      const lista = c.lista && c.lista[1], antes = c.lista && c.lista[0];
      if (a == null && b != null) { if (lista !== "feito" && !(c.ia && c.ia[1] && c.ia[1].aprovadoEm)) out.push("Concluiu"); }
      else if (a != null && b == null) { if (antes !== "feito") out.push("Reabriu"); }
      else outros = true;
    } else if (REG_LIMPEZA_ANOTACAO.includes(k) && c.lista && c.lista[1] === "referencia") continue;
    else if (k === "hoje") out.push(regVazio(a) && !regVazio(b) ? "Pôs em Hoje" : !regVazio(a) && regVazio(b) ? "Tirou de Hoje" : "Mudou o dia de Hoje");
    else if (k === "dia" || k === "quando" || k === "prazo") {
      const [nome, tira, muda] = k === "dia" ? ["Marcou o dia", "Tirou o dia marcado", "Mudou o dia marcado"]
        : k === "quando" ? ["Pôs lembrete", "Tirou o lembrete", "Mudou o lembrete"] : ["Pôs prazo", "Tirou o prazo", "Mudou o prazo"];
      if (regVazio(a) && !regVazio(b)) out.push(k === "dia" ? `${nome} ${dataDaFrase(b, agoraMs)}` : `${nome}: ${dataDaFrase(b, agoraMs)}`);
      else if (!regVazio(a) && regVazio(b)) out.push(tira);
      else out.push(`${muda}: ${dataDaFrase(a, agoraMs)} → ${dataDaFrase(b, agoraMs)}`);
    } else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "sub") {
      /* a subcategoria velha se le na rota velha. Mudou de rota e ficou sem subcategoria: "Mudou a rota" ja diz tudo */
      if (chaves.includes("rota") && regVazio(b)) continue;
      const r = c.rota ? c.rota[1] || "" : (atual && atual.rota) || "";
      out.push(`Mudou a subcategoria: ${regSub(c.rota ? c.rota[0] : r, a)} → ${regSub(r, b)}`);
    }
    else if (k === "milhas") out.push(`Mudou as milhas: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "fotos") {
      const A = Array.isArray(a) ? a : [], B = Array.isArray(b) ? b : [];
      const pos = B.filter(x => !A.includes(x)).length, tir = A.filter(x => !B.includes(x)).length;
      const f = n => (n === 1 ? "1 foto" : n + " fotos");
      if (pos && !tir) out.push("Pôs " + f(pos)); else if (tir && !pos) out.push("Tirou " + f(tir)); else out.push("Trocou as fotos");
    } else if (k === "plano") {
      const dest = id => ((PV.planos.get(id) || {}).destino) || "um plano";
      if (!a && b) out.push("Ligou ao plano " + dest(b)); else if (a && !b) out.push("Desligou do plano"); else out.push("Mudou de plano: " + dest(b));
    } else if (k === "escala") out.push("Mudou a escala");
    else if (k === "subtarefas") out.push(...regFrasesDosPassos(a, b));
    else if (k === "alarme") out.push("Mudou o tipo de aviso");
    else if (k === "urgente") out.push("Mudou a urgência");
    else if (k === "importante") out.push("Mudou a importância");
    else if (k === "bloco") out.push(!a && b ? "Pôs num bloco de hoje" : a && !b ? "Tirou do bloco" : "Mudou de bloco");
    else if (k === "sapo") out.push(b ? "Virou o sapo do dia" : "Deixou de ser o sapo");
    else if (k === "contexto") { if (chaves.includes("contextos")) continue; out.push(`Mudou onde: ${regLugares(a)} → ${regLugares(b)}`); }
    else if (k === "contextos") {
      /* cada lado vale pela regra do lugaresDe; sem `contexto` na linha, ele nao mudou: o de depois vale para os dois lados */
      const depois = c.contexto ? c.contexto[1] : (Array.isArray(b) && b[0]) || "", antes = c.contexto ? c.contexto[0] : depois;
      out.push(`Mudou onde: ${regLugares(antes, a)} → ${regLugares(depois, b)}`);
    }
    else if (k === "minutos") out.push(`Mudou o tempo estimado: ${regOuTraco(a)} → ${regOuTraco(b)} min`);
    else if (k === "ia") out.push(...regFrasesIA(a, b));
    else if (k === "quem" && c.ia) continue;
    else if (k === "quem") out.push(`Mudou de quem espera: ${regOuTraco(a)} → ${regOuTraco(b)}`);
    else if (k === "agenda") out.push("Pôs na Google Agenda");
    else if (k === "ordem") out.push("Mudou de posição");
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

/* Os passos de uma tarefa: o que mudou de texto, de detalhes e de ordem tem frase propria; o resto (passo novo,
   tirado, feito, foto) fica em "Mudou os passos". */
function regFrasesDosPassos(a, b) {
  const A = (Array.isArray(a) ? a : []).filter(s => s && typeof s === "object"), B = (Array.isArray(b) ? b : []).filter(s => s && typeof s === "object");
  const antes = new Map(A.map(s => [s.id, s])), out = [];
  let resto = A.length !== B.length;
  for (const s of B) {
    const x = antes.get(s.id);
    if (!x || s.id == null) { resto = true; continue; }
    if (String(x.texto) !== String(s.texto)) out.push(`Mudou o passo: ${regCorta(x.texto, 60)} → ${regCorta(s.texto, 60)}`);
    const notaA = String(x.nota || "").trim(), notaB = String(s.nota || "").trim();
    if (notaA !== notaB) { if (notaB) out.push(`Pôs detalhes no passo ${regCorta(s.texto, 60)}`); else resto = true; }
    if ((x.feito == null) !== (s.feito == null) || JSON.stringify(x.fotos || []) !== JSON.stringify(s.fotos || [])) resto = true;
  }
  if (A.some(s => !B.some(x => x.id === s.id))) resto = true;
  const idsB = B.map(s => s.id), comunsA = A.map(s => s.id).filter(id => idsB.includes(id)), comunsB = idsB.filter(id => comunsA.includes(id));
  if (comunsA.some((id, k) => id !== comunsB[k])) out.push("Mudou a ordem dos passos");
  if (resto || !out.length) out.push("Mudou os passos");
  return out;
}

function regFrasesPlano(l, agoraMs) {
  const c = l.campos || {}, out = [];
  const dest = (c.destino && (c.destino[1] != null ? c.destino[1] : c.destino[0])) || l.titulo || "";
  if (l.acao === "criou") return [(c.estado && c.estado[1]) === "rascunho" ? "Começou o rascunho " + dest : "Criou o plano " + dest];
  if (l.acao === "apagou") return ["Apagou o plano"];
  let outros = false;
  for (const k of regChavesQueMudaram(c)) {
    const [a, b] = c[k];
    if (k === "estado") {
      if (a === "rascunho" && b === "em_voo") out.push("Decolou");
      else if (b === "pousou") out.push("Pousou");
      else if (a === "pousou" && b === "em_voo") out.push("Voltou para o ar");
      else outros = true;
    } else if (k === "destino") out.push(`Mudou o destino: ${regCorta(a, 60)} → ${regCorta(b, 60)}`);
    else if (k === "data") out.push(`Mudou a estimativa: ${a ? dataDaFrase(a, agoraMs) : "—"} → ${b ? dataDaFrase(b, agoraMs) : "—"}`);
    else if (k === "rota") out.push(`Mudou a rota: ${regRota(a)} → ${regRota(b)}`);
    else if (k === "escalas") out.push("Mudou as escalas");
    else if (k === "tempestades") out.push("Mudou as tempestades");
    else if (k === "diario") out.push("Escreveu no diário");
    else if (k === "chega") out.push("Mudou onde o plano chega");
    else if (k === "porque") out.push("Mudou o porquê");
    else if (k === "final") out.push(b ? "Virou destino final" : "Deixou de ser destino final");
    else outros = true;
  }
  if (outros) out.push("Mudou outros detalhes");
  return out;
}

function regFrasesRota(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") return ["Criou a rota " + ((b && b.nome) || "")];
  if (l.acao === "apagou") return ["Apagou a rota " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {}, nome = B.nome || A.nome || "", out = [];
  const subsA = Array.isArray(A.subs) ? A.subs : [], subsB = Array.isArray(B.subs) ? B.subs : [];
  if (A.nome !== B.nome) out.push(`Mudou a rota: ${A.nome || ""} → ${B.nome || ""}`);
  for (const s of subsB) {
    const antes = subsA.find(x => x.id === s.id);
    if (!antes) out.push(`Mudou a rota ${nome}: nova subcategoria ${s.nome}`);
    else if (antes.nome !== s.nome) out.push(`Mudou a rota ${nome}: subcategoria ${antes.nome} → ${s.nome}`);
  }
  for (const s of subsA) if (!subsB.some(x => x.id === s.id)) out.push(`Mudou a rota ${nome}: tirou a subcategoria ${s.nome}`);
  if (A.peso !== B.peso) out.push("Mudou o peso da rota " + nome);
  return out.length ? out : ["Mudou a rota " + nome];
}

/* Um local: o cfg["local.<id>"] guarda { nome, ordem }. Renomear e mover mostram o nome de antes e o de depois. */
function regFrasesLocal(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  if (l.acao === "criou") {
    const fabrica = LOCAIS_DE_FABRICA.find(x => "local." + x.id === l.alvo);  // o primeiro nome novo de um de fabrica
    if (fabrica) return [`Mudou o local: ${fabrica.nome} → ${(b && b.nome) || ""}`];
    return ["Criou o local " + ((b && b.nome) || "")];
  }
  if (l.acao === "apagou") return ["Apagou o local " + ((a && a.nome) || "")];
  const A = a || {}, B = b || {};
  if (A.nome !== B.nome) return [`Mudou o local: ${A.nome || ""} → ${B.nome || ""}`];
  return ["Mudou o local " + (B.nome || A.nome || "")];
}

/* Uma rotina com periodo: o cfg["rotina.<id>"] guarda { nome, de, ate, dias }. Mudar qualquer coisa diz o nome de agora. */
function regFrasesRotina(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && typeof x.nome === "string" ? x.nome : "");
  if (l.acao === "criou") return ["Criou a rotina " + nome(b)];
  if (l.acao === "apagou") return ["Apagou a rotina " + nome(a)];
  return ["Mudou a rotina " + (nome(b) || nome(a))];
}

/* Uma repeticao: o cfg["serie.<id>"] guarda { regra, modelo, ate, ... }. Ganhar um `ate` e encerrar. */
function regFrasesSerie(l) {
  const c = l.campos || {}, [a, b] = c[l.alvo] || [null, null];
  const nome = x => (x && typeof x === "object" && x.modelo && typeof x.modelo.titulo === "string" && x.modelo.titulo ? ` “${x.modelo.titulo}”` : "");
  if (l.acao === "criou") return ["Criou a repetição" + nome(b)];
  if (l.acao === "apagou") return ["Apagou a repetição" + nome(a)];
  const A = a && typeof a === "object" ? a : {}, B = b && typeof b === "object" ? b : {};
  if (B.ate && B.ate !== A.ate) return ["Encerrou a repetição" + (nome(B) || nome(A))];
  return ["Mudou a repetição" + (nome(B) || nome(A))];
}
/* O avanco da geracao das repeticoes (cfg["gerada.<id>"]) anda sozinho todo dia: nao aparece no Registro. */
const linhaDoRegistroEscondida = l => !!l && l.tabela === "config" && String(l.alvo || "").startsWith("gerada.");

function regFrasesConfig(l) {
  const k = String(l.alvo || ""), [, depois] = (l.campos || {})[k] || [null, null];
  if (k.startsWith("rota.")) return regFrasesRota(l);
  if (k.startsWith("local.")) return regFrasesLocal(l);
  if (k.startsWith("rotina.")) return regFrasesRotina(l);
  if (k.startsWith("serie.")) return regFrasesSerie(l);
  if (k.startsWith("grade.")) { const d = REG_DIAS[Number(k.slice(6))]; return [d && /^\d$/.test(k.slice(6)) ? "Mudou a grade de " + d : "Mudou a grade"]; }
  if (k === "revisao") return ["Fez a revisão semanal"];
  if (k === "agendaLigada") return [depois === true ? "Ligou a Agenda" : "Desligou a Agenda"];
  if (k === "registro.lugar") return [depois === false ? "Desligou o lugar no registro" : "Ligou o lugar no registro"];
  return ["Mudou uma configuração"];
}

/* As frases de uma linha do log, em texto simples (a tela escapa). */
function frasesDaLinha(linha, { atual, agoraMs } = {}) {
  const l = linha || {};
  if (l.tabela === "planos") return regFrasesPlano(l, agoraMs);
  if (l.tabela === "tipos_aviso") {
    if (l.acao === "criou") return ["Criou o tipo de aviso " + (((l.campos || {}).nome || [])[1] || l.titulo || "")];
    return [l.acao === "apagou" ? "Apagou o tipo de aviso" : "Mudou o tipo de aviso"];
  }
  if (l.tabela === "config") return regFrasesConfig(l);
  return regFrasesItem(l, atual, agoraMs);
}

const regMinuto = em => Math.floor(new Date(em).getTime() / 60000);
const regSoOrdem = l => l && l.tabela === "itens" && l.acao === "mudou" && l.campos && regChavesQueMudaram(l.campos).join() === "ordem";

/* Linhas seguidas que so mudaram a ordem, do mesmo aparelho e do mesmo minuto, viram um grupo. */
function agruparOrdem(linhas) {
  const saida = [];
  let corrente = null;
  const mesmo = (a, b) => a.origem === b.origem && a.aparelho === b.aparelho && a.agente === b.agente && regMinuto(a.em) === regMinuto(b.em);
  const fechar = () => { if (corrente) saida.push(corrente.length === 1 ? corrente[0] : { grupo: true, n: corrente.length, linhas: corrente }); corrente = null; };
  for (const l of linhas || []) {
    if (regSoOrdem(l)) {
      if (corrente && mesmo(corrente[0], l)) corrente.push(l);
      else { fechar(); corrente = [l]; }
    } else { fechar(); saida.push(l); }
  }
  fechar();
  return saida;
}

const fraseDoGrupo = g => `Mudou a ordem de ${g.n} tarefas`;

function diaDoRegistro(em, agoraMs) {
  const d = new Date(em), hoje = new Date(agoraMs);
  const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoje) - dia(d)) / 86400000);
  if (dif === 0) return "Hoje";
  if (dif === 1) return "Ontem";
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;
}

function horaCurta(em) {
  const d = new Date(em);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

function textoDoLugar(lugar) {
  const ok = v => typeof v === "number" && Number.isFinite(v);
  if (!lugar || !ok(lugar.lat) || !ok(lugar.lon) || !ok(lugar.precisao)) return null;
  return { url: `https://www.google.com/maps?q=${lugar.lat},${lugar.lon}`, texto: lugar.precisao > 1000 ? "lugar aproximado" : "ver no mapa" };
}

/* A mudanca foi feita sem internet quando o banco so a recebeu mais de 5 minutos depois. */
function semInternet(linha) {
  const l = linha || {};
  if (typeof l.feito_em !== "number") return "";
  if (new Date(l.em).getTime() - l.feito_em <= 5 * 60000) return "";
  return "feita sem internet às " + horaCurta(l.feito_em);
}

"use strict";
/* Todas as explicacoes do "?" moram aqui, num lugar so. Mudou a regra, muda aqui. */
const AJUDA = {
  entrada: ["Caixa de entrada", "Tudo o que passar pela sua cabeça cai aqui primeiro, sem organizar: ideia, pendência, print, recado. O único trabalho é tirar da cabeça. Organizar vem depois, na triagem."],
  triagem: ["Triagem", "Você olha um item por vez e responde: isso pede uma ação? Se não, vai para o lixo, para Um dia ou para Anotações. Se sim e leva menos de 2 minutos, faça já. Senão vira próxima ação, espera de alguém, compromisso com data ou um plano. Cada escolha abre só o essencial dela; Mais detalhes abre a ficha completa."],
  hoje: ["Hoje", "As ações que você escolheu fazer hoje e as que têm hoje como dia marcado. O que não foi feito ontem continua aqui até você concluir ou tirar. O avião anda conforme você conclui."],
  sapo: ["Sapo do dia", "A tarefa mais importante ou mais chata do dia. A ideia é fazer primeiro, antes de qualquer outra, porque depois dela o dia fica leve."],
  proximas: ["Próximas ações", "Ações concretas que só dependem de você e podem ser feitas a qualquer momento. Cada uma é um passo físico: ligar, escrever, comprar."],
  aguardando: ["Aguardando", "O que você pediu ou delegou e está esperando alguém devolver. Anote de quem, para saber quem cobrar."],
  agendadas: ["Com data", "Ações e lembretes que têm dia e hora. Os que você mandar para a Google Agenda tocam no celular mesmo com esta página fechada."],
  umdia: ["Um dia, talvez", "Vontades e ideias que você não vai tocar agora, mas não quer perder. Olhe esta lista na revisão semanal e promova o que amadureceu."],
  matriz: ["Matriz urgente × importante", "Separa as próximas ações em quatro caixas, a partir das milhas e do prazo de cada uma. Importante é a tarefa de 500 milhas; urgente é a de prazo em até 2 dias ou com lembrete hoje. Arraste uma ação para outra caixa (no celular, segure um instante antes) e as milhas ou o prazo mudam junto. Urgente pelo lembrete só sai dali mudando o lembrete na ficha. Em cada caixa, primeiro o que tem mais pontos, como na torre. Um toque abre a ficha."],
  quemfaz: ["Quem faz?", "Separa o que você faz sozinho do que um agente de IA faz. Tudo mostra todas as tarefas; Só eu esconde as que estão com IA; Com IA mostra só as que têm um agente. A escolha vale para a torre, o Hoje e as Próximas ações, e volta para Tudo quando o app abre. A fileira só aparece quando existe alguma tarefa com IA."],
  todas: ["Todas", "As suas ações abertas das três listas juntas: Próximas, Aguardando e Um dia, cada uma na sua seção. Use o Filtrar para ver só um pedaço, por exemplo tudo o que dá para fazer no carro. O grupo Lista, dentro do Filtrar, escolhe de qual lista mostrar. Nesta aba não há criação rápida: use o + ou entre numa das listas."],
  filtros: ["Filtrar", "Escolha o que mostrar nas Próximas ações: com ou sem horário, com ou sem data, uma categoria, um lugar, e quem faz (você ou a IA). Cada grupo tem uma escolha só, e os grupos se somam: a ação precisa passar em todos. Tocar numa pílula já filtra a lista atrás. As pílulas em cima da lista mostram o que está ligado; toque numa para tirá-la. Limpar volta tudo para Tudo. Com horário é só o lembrete; Com data conta lembrete, dia marcado e prazo. Os filtros não ficam guardados: ao abrir o app, voltam para Tudo. Quem faz vale também para a torre e o Hoje. Na aba Todas, o grupo Lista escolhe de qual lista mostrar."],
  contexto: ["Onde dá para fazer", "Marca o lugar ou a ferramenta que a ação exige. Dá para marcar vários lugares: a tarefa aparece em cada um deles. Sem nenhum marcado, vale em qualquer lugar. Na rua, você filtra por \"Na rua\" e só vê o que dá para fazer ali."],
  minutos: ["Tempo estimado", "Quanto você acha que leva, em minutos. Serve para montar o dia e para a torre sugerir algo que caiba no tempo que você tem."],
  planos: ["Planos de voo", "Um plano de voo é qualquer desejo que precisa de mais de um passo. O destino é o que você quer; as escalas são as etapas até lá; as tempestades são o que pode atrapalhar."],
  tras: ["De trás para frente", "Você começa pelo destino e pergunta: o que precisa estar pronto logo antes disso? E antes? Repete até chegar em algo que dá para começar hoje. Assim nenhuma etapa fica faltando no meio."],
  escalas: ["Escalas", "As paradas do voo, na ordem em que acontecem. Cada escala tem seus passos, que viram tarefa quando você quiser, e pode esperar outros planos. Concluiu tudo, toque no número dela e o avião avança."],
  passos: ["Passos", "O que precisa ser feito em cada escala. Um passo fica só no plano: não toca e não entra nas listas. Quando quiser, toque em Virar tarefa. Dá para concluir um passo direto no plano."],
  virartarefa: ["Virar tarefa", "O passo entra nas suas listas e continua ligado ao plano. Pode ficar sem data, ir para hoje, ter só um dia (não toca) ou dia e hora (toca). A estimativa da escala nunca é copiada."],
  deondeveio: ["De onde veio", "O item que deu origem a este plano, com anotações, fotos e datas. Se tinha data no futuro, esperava alguém ou era material de consulta, ele continua na lista dele. Senão, fica guardado no plano. Para devolver, abra o item e escolha uma lista."],
  convergencia: ["Rota de convergência", "Quando algo que precisa ficar pronto antes é grande, ele vira outro plano, que chega na escala (ou no destino) deste. A escala espera esse plano pousar. Um plano pode chegar em mais de um lugar, mas nunca em círculo."],
  rascunho: ["Rascunho", "O plano que você está montando fica guardado sozinho, até o texto que você ainda não adicionou. Feche quando quiser e continue depois em Planos. Ele só decola quando você tocar em Decolar."],
  estimativa: ["Estimativa", "Uma data aproximada, sempre opcional. Aparece só no plano: não toca, não entra em Hoje nem em Com data e, se passar, não cobra. As datas reais ficam nas tarefas."],
  vez: ["A vez da escala", "Quando uma escala chega na vez e nenhum plano falta chegar nela, aparecem os passos que ainda não viraram tarefa. Agora não deixa esses passos para depois, e a revisão semanal lembra deles. Um passo novo volta a chamar."],
  mudarordem: ["Mudar ordem", "Liga as setas ao lado de cada passo e de cada tarefa do plano. Cada toque troca o item de lugar com o vizinho, dentro da mesma escala. Também dá para arrastar o item para outro lugar da mesma lista (no celular, segure um instante antes). A ordem vale em todos os aparelhos. Toque em Pronto para esconder as setas."],
  semescala: ["Sem escala", "Passos e tarefas deste plano que não estão em nenhuma escala, ou cuja escala foi apagada. Abra um deles para escolher a escala."],
  parados: ["Passos parados", "Passos que ninguém mais vai lembrar: os que você adiou, os de uma escala já concluída e os sem escala, enquanto ainda há escala por concluir. Vire tarefa, mude de escala ou jogue fora."],
  semplano: ["Passos sem plano", "Itens de um plano que foi apagado em outro aparelho. Nada se move sozinho: abra cada um e escolha outro plano ou outra lista."],
  tempestades: ["Tempestades", "O que pode dar errado no caminho. Dê nome ao risco e escreva o desvio: o que você faz se ele acontecer. Risco com plano B deixa de assustar."],
  diario: ["Diário de bordo", "Anotações, decisões e links deste plano. É o arquivo dele: tudo o que você quiser reencontrar depois."],
  copiloto: ["Copiloto", "Pede ao Claude uma sugestão de escalas e de tempestades para o seu destino. Você revisa e fica só com o que fizer sentido. Usa a sua conta do Claude, sem custo à parte."],
  destinofinal: ["Destino final", "Uma meta grande de uma rota da vida, como \"loja própria vendendo sozinha\". Os voos (planos) chegam nele, e cada voo tem as suas escalas. Dá para criar do zero ou responder às perguntas para montar de trás para frente."],
  equilibrio: ["Equilíbrio das rotas", "Soma as milhas das tarefas que você concluiu nos últimos 7 dias, rota por rota. Mostra onde você andou e qual rota ficou parada. Também conta os destinos finais sem nenhum voo andando."],
  milhasvoadas: ["Milhas voadas", "A soma das milhas das tarefas já feitas neste plano e nos voos que chegam nele. Quanto mais milhas voadas, mais perto do destino."],
  hangar: ["Hangar", "Mostra tudo o que está aberto, rota por rota: os destinos finais com os voos que chegam neles, os voos sem destino final e as tarefas soltas por subcategoria. Toque no título para recolher e em Editar para mudar a rota."],
  locais: ["Locais", "Os lugares onde dá para fazer uma tarefa (No PC, Na rua…). Aqui você muda o nome, cria um local novo ou remove. Remover nunca mexe nas tarefas: as que estavam naquele local passam a valer como “Qualquer lugar”, e um bloco da grade que só valia para ele passa a valer para todas as tarefas."],
  rotahangar: ["Rota", "Uma área da vida. Aqui você muda o nome, o peso e as subcategorias, ou apaga a rota. Apagar nunca mexe nas tarefas: elas passam a aparecer em Sem rota."],
  peso: ["Peso da rota", "Quanto esta rota puxa a fila: Baixo, Normal ou Alto. Tarefas de rota mais pesada sobem na torre, na matriz e em Hoje."],
  agenda: ["Google Agenda", "Mostra os compromissos de hoje direto da sua agenda. Você autoriza uma vez. Nada é alterado na agenda sem você clicar."],
  lembrete: ["Lembrete", "Uma ação com dia e hora. Marcando \"pôr na Google Agenda\", vira um compromisso com aviso, e o celular toca na hora."],
  dia: ["Fazer no dia", "Um dia marcado, sem hora. A tarefa aparece em Com data e, quando o dia chega, entra em Hoje sozinha, sem tocar. Marcar a estrela antes traz a tarefa para hoje e guarda o dia. Para tocar, use o lembrete com dia e hora."],
  celular: ["Ajustes do celular", "O lembrete é um alarme do próprio Android: toca com o app fechado e a tela bloqueada. Para isso o celular precisa deixar o app mostrar avisos, marcar alarme na hora certa e não ser posto para dormir pela economia de bateria. Cada botão abre o ajuste certo; é só ligar e voltar."],
  tipoaviso: ["Tipo de aviso", "Diz como o lembrete insiste: quantas vezes avisa, de quanto em quanto tempo e quando passa a tocar mesmo no silencioso. Só para com Feito, Adiar ou Visto. Dá para mudar os tipos em Arquivo ou montar uma sequência só para uma tarefa."],
  naoconfirmada: ["Não confirmada", "A hora passou e você ainda não respondeu. Feito conclui a tarefa. Adiar muda a hora e recomeça os avisos; Escolher horário abre a folha Quando para escolher dia e hora. Visto para os avisos e deixa a tarefa aberta."],
  jeitos: ["Como cada aviso toca", "Os avisos que respeitam o silencioso vibram ou bipam conforme o modo do celular e ficam mais fortes aos poucos. Os que furam o silencioso tocam como despertador. Só o Silêncio total, e um Não Perturbe que bloqueia alarmes, ainda calam o som."],
  repetir: ["Repetir", "Para a ação que volta sempre, como pagar um boleto todo dia 10: Todo dia, Toda semana (nos dias que você marcar) ou Todo mês (no dia escolhido; num mês mais curto, no último dia dele). Cada vez vira uma tarefa comum, que você conclui ou adia sem mexer nas outras, e a próxima já fica criada com antecedência. As datas da tarefa (lembrete, prazo, dia) acompanham cada vez, na mesma distância. Mudar o nome, os detalhes ou outro dado de uma delas pergunta se vale só para esta ou também para as próximas; mudar só a data vale só para ela. Excluir pergunta se é só esta, esta e as próximas ou todas; as já concluídas ficam em Concluídos."],
  repetiraviso: ["Se ninguém responder", "Depois do último aviso, espera esse tempo e recomeça a sequência. Nada toca mais de 12 horas depois da hora marcada: a partir daí, a tarefa só fica como Não confirmada na tela Hoje."],
  timer: ["Timer de foco", "Um relógio regressivo para trabalhar numa coisa só. 2 minutos é a regra do GTD: se leva isso, faça já. 25 minutos é um bloco de foco clássico."],
  despejo: ["Despejo mental", "Escreva ou dite tudo o que está na cabeça, uma coisa por linha. Cada linha vira uma anotação na pasta que você escolher em Onde guardar, ou um item da caixa de entrada, se você quiser decidir depois o que fazer. A foto ou o print vai junto com a primeira linha (sem texto, vira um item chamado Foto)."],
  ondeguardar: ["Onde guardar", "A pasta das anotações: a rota e, se quiser, a subcategoria, as mesmas do Hangar. Sem escolha, ficam em Sem pasta."],
  importante: ["Importante, sem data certa", "Para a tarefa que é sua e importa, mas ninguém marcou um dia. Ela entra como próxima ação com 500 milhas e um prazo curto, de hoje + 3 dias, que você pode mudar. Daí em diante vale o prazo como em qualquer tarefa: sobe na torre, entra em Faça já quando faltam 2 dias e cai no Hoje no dia."],
  ia: ["Agente de IA", "Para a tarefa que um agente de IA (Claude, ChatGPT…) pode fazer. O app não manda nada sozinho: você copia o pedido, manda ao agente que quiser e acompanha aqui. Para mandar, Com o agente e Para revisar são as três fases; ao aprovar, a tarefa é concluída. O prazo, o lembrete e a estrela valem como em qualquer tarefa."],
  iajamandei: ["Já mandei", "Marque se você já mandou o pedido ao agente. A tarefa vai direto para Com o agente, e você precisa dizer qual agente recebeu. Sem marcar, ela fica em Para mandar, esperando você copiar o pedido e enviar."],
  iamandei: ["Mandei", "Confirma que você mandou o pedido ao agente. Diga qual agente recebeu e, se quiser, cole o link da conversa. A tarefa passa para Com o agente e fica lá até você tocar em Ficou pronto."],
  iaajustes: ["Pedir ajustes", "Escreva o que o agente precisa mudar no trabalho. A tarefa volta para Com o agente, e o texto fica guardado: use Copiar ajustes para mandar a ele."],
  iacopiar: ["Copiar", "O app não conseguiu copiar sozinho. O texto está selecionado nesta folha: copie daqui e cole na conversa com o agente."],
  comia: ["Com IA", "As tarefas que você entregou a um agente de IA, em três grupos. Para mandar: copie o pedido e toque em Mandei. Com o agente: espera o trabalho; toque em Ficou pronto quando ele terminar. Para revisar: Aprovar conclui a tarefa; Pedir ajustes devolve ao agente com o que mudar. Concluir pelo check comum também tira a tarefa daqui."],
  maisdetalhes: ["Mais detalhes", "Guarda o que você já escolheu e abre a ficha completa da tarefa, com todos os campos: lista, datas, passos, plano, minutos e o resto. Ao fechar a ficha, a triagem continua no próximo item."],
  cadalinha: ["Cada linha vira", "Anotação guarda sem virar tarefa: não toca e não conta. Item da Caixa de entrada vai para a triagem, para você decidir depois."],
  anotacao: ["Anotação", "Fica guardada na pasta da rota e da subcategoria: não toca, não entra em Hoje e não conta em nada. Virar tarefa leva para Próximas ações, na mesma rota e subcategoria."],
  rota: ["Rota", "A área da vida a que esta tarefa serve, como Trabalho, Família ou Saúde. Cada rota tem um peso, e tarefas de rota mais pesada sobem na fila. Sem rota, a tarefa conta com o peso normal."],
  sub: ["Subcategoria", "Um jeito de agrupar as tarefas dentro de uma rota, por exemplo Exames dentro de Saúde. Crie uma escolhendo \"+ nova\" na ficha da tarefa ou pelo campo Nova subcategoria na folha da rota, no Hangar."],
  milhas: ["Milhas", "Quanto esta tarefa leva você para perto do destino. 100 é um passo pequeno, 250 médio e 500 grande. Sem escolha, conta como 250."],
  prazo: ["Prazo", "O dia (e, se quiser, a hora) em que isto precisa estar pronto. Não toca: só aumenta a prioridade conforme chega perto e entra na conta do congestionamento."],
  vencehoje: ["Vence hoje", "Tarefas cujo prazo é hoje ou já passou. Elas entram em Hoje sozinhas, no topo, sem acender a estrela. O prazo nunca toca: se precisa de aviso, marque um lembrete."],
  qualquerhora: ["Qualquer hora", "As tarefas de hoje sem horário e sem bloco, mais as de dias anteriores que ficaram atrasadas. Aqui também fica o campo para anotar algo novo para hoje."],
  blocohoje: ["Blocos do dia", "Cada bloco da sua grade vira um grupo, na ordem do relógio. A tarefa com horário entra no bloco em que o horário cai; a sem horário entra no bloco que você escolheu na ficha. O bloco em andamento leva a marca agora; os que já passaram ficam esmaecidos mas mostram o que sobrou."],
  bloco: ["Bloco", "Em qual bloco da sua grade você pretende fazer esta tarefa. Escolha primeiro o dia (Hoje, Amanhã ou Outro dia, com uma data) e depois o bloco daquele dia; Qualquer hora tira do bloco. Bloco de hoje já põe a tarefa em Hoje. Bloco de outro dia marca a tarefa para aquele dia (ela só aparece em Hoje nesse dia; se também vence nesse dia, fica em Vence hoje, com o nome do bloco na etiqueta). Trocar o dia não grava nada: só ao salvar. Tarefa com horário marcado fica no bloco em que o horário cai, e para mudar é preciso mudar o horário."],
  passo: ["Passo", "Guarde aqui o que o passo precisa: o texto dele, detalhes (texto livre; os links http e https viram botões) e fotos, que entram na hora. Salvar grava o texto e os detalhes e volta para a ficha. Feito marca o passo (marcar o último conclui a tarefa, com Desfazer). Apagar passo pede confirmação quando ele tem detalhes ou fotos. Quando você fizer este passo com o cronômetro, os detalhes e as fotos aparecem na folha dele."],
  verpasso: ["Ver passo", "Mostra o que o passo guarda: o texto, os detalhes (os links viram botões) e as fotos, para você ler enquanto faz. É só para ler: nada muda aqui. Para editar o passo, abra a tarefa."],
  ordempassos: ["Mudar ordem dos passos", "Liga as setas ↑ ↓ ao lado de cada passo e o arrastar (no celular, segure o passo um instante e arraste). Cada mudança vale na hora. Pronto desliga."],
  subtarefas: ["Passos da tarefa", "Quebre a tarefa em pedaços pequenos e marque cada um ao terminar. Toque no texto de um passo para editar, escrever detalhes, pôr links e fotos; a etiqueta “nota” ou “2 fotos” avisa quando ele guarda algo. Os passos valem na hora, sem precisar salvar a ficha. Ao marcar o último, a tarefa é concluída (dá para desfazer), e na lista ela mostra quantos já foram, como 2/5."],
  fimdebloco: ["Fim de bloco", "Avisa quando um bloco da grade terminou e ficou tarefa aberta nele. Toque no nome para abrir a tarefa. Para cada uma: Próximo bloco (ou Amanhã cedo, se hoje não há mais), Dia e hora (marque ali mesmo e ela toca nesse horário, insistindo até você responder) ou Qualquer hora. Com mais de uma, Passar leva todas de uma vez; com mais de três, Ver todas abre a lista inteira."],
  quando: ["Adiar para quando", "Amanhã leva a tarefa para o dia seguinte, na mesma hora se ela toca. Escolher dia e hora deixa você marcar o momento exato e adiar. Próximo bloco aparece quando a tarefa está num bloco de hoje e a leva para o bloco seguinte ao dela (ou para amanhã cedo, se não houver). Adiar silencia o aviso que estava tocando."],
  agora: ["Faço agora", "Três jeitos de começar já. Em 2 min liga um timer curto, a regra do GTD: o que leva isso, faça na hora. Definir tempo deixa você escolher os minutos (de 1 a 600; a pílula marcada é o tempo estimado da tarefa). Dividir mostra os passos da tarefa, e Fazer este liga o timer só daquele passo."],
  tempo: ["Terminou?", "O timer chegou a zero. Feito conclui a tarefa, ou só o passo, se o timer era de um passo. Mais 5 min liga outro timer para a mesma coisa. Ainda não fecha esta folha e deixa tudo como está."],
  torre: ["Torre, o que faço agora?", "Diga onde você está e quanto tempo tem. Com um local escolhido, aparecem as tarefas daquele local e as que não prendem a lugar nenhum; as de outro local ficam de fora. Em Qualquer lugar entra tudo. A fila vem assim: primeiro o que vence agora (prazo de hoje ou atrasado, lembrete que já tocou), do mais atrasado para o menos; depois o sapo, o que rende mais milhas pelo peso da rota e o que é de hoje. Toque numa tarefa de Na fila para pô-la como missão; Ver mais mostra mais 5."],
  congestionamento: ["Congestionamento", "Soma o tempo das tarefas com prazo nos próximos 14 dias e compara com o tempo livre da sua grade. Quando o prazo não cabe, esta faixa aparece. Ela some sozinha quando a conta volta a fechar: conclua, adie ou mude o prazo de algo."],
  grade: ["Grade de slots", "O seu dia típico em blocos: rotina, agenda e tarefas, um dia da semana por vez. Só avisa, nunca trava: mostra no Montar o dia quanto cabe, avisa ao escolher a hora de um lembrete e conta o tempo livre do congestionamento. Só os blocos de tarefas contam como tempo livre; um bloco com contextos só vale para tarefas desses contextos."],
  rotinas: ["Rotinas", "Guarde outra grade para uma época diferente, como as férias das crianças. Cada rotina tem um período, de um dia até outro, e o app troca sozinho: dentro do período vale a rotina, fora de todos os períodos vale a Normal. Um dia sem blocos na rotina fica sem grade e usa as horas livres. Se dois períodos se cruzam, vale o que começou por último, como um Natal dentro das férias. Nada é gravado antes de você tocar em Salvar."],
  livregrade: ["Horas livres num dia sem grade", "Quanto tempo livre contar num dia que não tem grade (por padrão, sábado e domingo). Entra na conta do congestionamento. De fábrica, 2 horas."],
  dia135: ["Montar o dia 1-3-5", "Um jeito de não lotar o dia: escolha 1 coisa grande, 3 médias e 5 pequenas. Passou disso, é promessa que não cabe."],
  revisao: ["Revisão semanal", "Uma vez por semana você esvazia a caixa de entrada, repassa as listas e olha os planos. É o que mantém o sistema confiável."],
  referencia: ["Anotações", "O que você quer tirar da cabeça mas não é tarefa: um dado, um link, um print, uma ideia. Fica na pasta da rota e da subcategoria, nunca toca, não entra em Hoje e não conta em nada. Quando virar ação, abra e toque em Virar tarefa."],
  concluidos: ["Concluídos", "O que você já fez. Vai para cá sozinho no dia seguinte."],
  historico: ["Histórico", "Tudo o que aconteceu com este item: quando foi criado e cada mudança, com a hora, o aparelho e, se ele deixou, o lugar. O banco anota sozinho e ninguém apaga."],
  registro: ["Registro", "Todas as criações, mudanças e exclusões, da mais nova para a mais velha: tarefas, anotações, planos, rotas, grade e tipos de aviso. Diz quando, de qual aparelho e, se ele deixou, onde. O que foi apagado fica guardado aqui, e ninguém consegue apagar o registro."],
  lugar: ["Lugar no registro", "Guarda a posição do aparelho em cada mudança, para você ver depois no mapa. A posição fica só no seu banco: o app não manda para ninguém. Desligado, o registro continua, sem o lugar. O Ditado, os botões do aviso do celular, o ícone Caixa de entrada e o Compartilhar não guardam lugar."],
  mic: ["Ditar", "Fale e o texto aparece. Neste navegador usa o ditado do Claude; no celular, use o microfone do teclado; no PC, o seu Ditado (Ctrl direito) também funciona."],
  programa: ["Programa no PC", "Instalado pelo aplicativo do Claude, o Plano de Voo é um programa: janela e ícone próprios, e um ícone de avião ao lado do relógio. Em segundo plano a janela some, mas ele continua recebendo o que você dita. Os dados são os mesmos do celular."],
  voz: ["Caixa de entrada por voz", "Com o Ditado ligado no PC, segure Ctrl direito + Shift direito em qualquer programa, fale e solte. A frase não é escrita onde o cursor está: vai direto para a caixa de entrada. A janela do Plano de Voo precisa estar aberta no PC (pode ficar atrás das outras; minimizada não recebe). Se estiver fechada, as frases esperam e entram quando você abrir."],
  entrar: ["Entrar", "Você recebe um código de 6 números no e-mail e digita aqui. Não há senha para lembrar. Cada aparelho entra uma vez e depois lembra."],
  fila: ["Mudanças esperando", "Sem internet, o que você cria ou muda fica guardado neste aparelho e sobe sozinho quando a conexão voltar, na mesma ordem."],
  foto: ["Foto ou print", "Anexe uma imagem ao item. No PC dá para colar direto (Ctrl+V) um print que você acabou de tirar."],
};

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  mais: svg('<path d="M12 5v14M5 12h14"/>'),
  hoje: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
  entrada: svg('<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>'),
  acoes: svg('<path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/>'),
  planos: svg('<path d="M21 4L3 11l7 2 2 7z"/><path d="M10 13l5-4"/>'),
  arquivo: svg('<path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/>'),
  estrela: svg('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z"/>'),
  lapis: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),
  foto: svg('<rect x="3" y="6" width="18" height="14"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>'),
  relogio: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  sirene: svg('<path d="M7 17v-5a5 5 0 0110 0v5M5 17h14v3H5zM12 3V1.500M4.500 6L3.400 4.900M19.500 6l1.100-1.100M12 11v3"/>'),
  sino: svg('<path d="M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4"/>'),
  torre: svg('<path d="M9 21V10h6v11M7 10h10l-1-5H8zM12 5V2M5 21h14"/>'),
  nuvem: svg('<path d="M7 17a4 4 0 010-8 5 5 0 019.6-1.2A4.5 4.5 0 0117 17z"/><path d="M12 13l-2 4h3l-2 4"/>'),
  sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>'),
  despejo: svg('<path d="M12 3a6 6 0 00-4 10.5V16h8v-2.5A6 6 0 0012 3zM9 19h6M10 22h4"/>'),
  lixo: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  seta: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  voltar: svg('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  raio: svg('<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>'),
  pessoa: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>'),
  agenda: svg('<rect x="3" y="5" width="18" height="16"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  caixa: svg('<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>'),
  check: svg('<path d="M4 12l5 5L20 6"/>'),
  aviao: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22 12c0 .8-.9 1.4-2 1.4h-5.2L9.6 21H7.4l2.4-7.6H5.6L4 15.6H2.4L3.3 12l-.9-3.6H4l1.6 2.2h4.2L7.4 3h2.2l5.2 7.6H20c1.1 0 2 .6 2 1.4z"/></svg>',
};
const ajuda = chave => `<button type="button" class="ajuda" data-ajuda="${chave}" title="${esc(AJUDA[chave] ? AJUDA[chave][1] : "")}" aria-label="O que é isto?">?</button>`;

"use strict";
/* Tarefas para um agente de IA, acompanhadas na mao. O item ganha o campo
   ia = { estado: "mandar" | "com" | "revisar", agente, link, pedido, ajustes: [{ em, texto }], desde: ms, aprovadoEm?: ms }.
   Nao ha lista nova: "mandar" e "revisar" ficam em `proximas`; "com" fica em `aguardando`, com `quem` = o agente.
   Concluir (o check comum) tira a tarefa da aba Com IA: a aba so lista o que nao tem `feitoEm`.
   As regras abaixo mexem no item recebido (como o resto do app) e quem chama le o item de novo (acharItem) antes. */

const IA_ESTADOS = ["mandar", "com", "revisar"];
const IA_LISTA = { mandar: "proximas", com: "aguardando", revisar: "proximas" };
const IA_ROTULO = { mandar: "Para mandar", com: "Com o agente", revisar: "Para revisar" };

const iaDe = it => (it && it.ia && typeof it.ia === "object" && IA_ESTADOS.includes(it.ia.estado) ? it.ia : null);
/* So as tarefas abertas e de lista comum: concluida, no lixo ou guardada num plano sai da aba. */
const iaAberta = it => !!iaDe(it) && !it.feitoEm && (it.lista === "proximas" || it.lista === "aguardando");
const iaLinkSeguro = u => (typeof u === "string" && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : "");

/* O pedido que ja vem escrito: o titulo e, abaixo, a nota. */
const iaPedidoPadrao = it => String((it && it.titulo) || "").trim() + (it && it.nota && String(it.nota).trim() ? "\n\n" + String(it.nota).trim() : "");

function iaIrPara(it, estado, agoraMs) {
  const ia = Object.assign({}, it.ia, { estado, desde: agoraMs });
  delete ia.aprovadoEm;
  it.ia = ia;
  it.lista = IA_LISTA[estado];
  if (estado === "com") it.quem = ia.agente || it.quem || "";
  else if (it.quem && it.quem === ia.agente) it.quem = "";  // o agente nao e mais quem a gente espera
  return it;
}
/* Marca a tarefa para um agente. `mandado`: ja foi mandada (vai direto para Com o agente). */
function iaMarcar(it, { agente = "", pedido = "", link = "", mandado = false } = {}, agoraMs = agora()) {
  it.ia = { estado: "mandar", agente: String(agente).trim(), link: String(link).trim(), pedido: String(pedido).trim() || iaPedidoPadrao(it), ajustes: [], desde: agoraMs };
  return iaIrPara(it, mandado && it.ia.agente ? "com" : "mandar", agoraMs);
}
function iaMandei(it, agente, link, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "mandar") return false;
  const nome = String(agente == null ? ia.agente : agente).trim(); if (!nome) return false;
  it.ia = Object.assign({}, ia, { agente: nome, link: String(link == null ? ia.link || "" : link).trim() });
  iaIrPara(it, "com", agoraMs);
  return true;
}
function iaPronto(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "com") return false;
  iaIrPara(it, "revisar", agoraMs);
  return true;
}
function iaAprovar(it, agoraMs = agora()) {
  const ia = iaDe(it); if (!ia || ia.estado !== "revisar") return false;
  it.ia = Object.assign({}, ia, { aprovadoEm: agoraMs });
  it.feitoEm = agoraMs;
  return true;
}
/* Texto vazio nao grava. Os ajustes se acumulam, do mais velho ao mais novo, sobre o que o item tem agora.
   Se outro aparelho ja pediu um ajuste (a tarefa ja voltou para Com o agente), o novo entra depois dele: nenhum se perde. */
function iaPedirAjustes(it, texto, agoraMs = agora()) {
  const ia = iaDe(it), t = String(texto == null ? "" : texto).trim();
  if (!ia || it.feitoEm || (ia.estado !== "revisar" && ia.estado !== "com") || !t) return false;
  it.ia = Object.assign({}, ia, { ajustes: (Array.isArray(ia.ajustes) ? ia.ajustes : []).concat([{ em: agoraMs, texto: t }]) });
  iaIrPara(it, "com", agoraMs);
  return true;
}
/* "Nao e mais com IA": tira o campo e a tarefa volta a ser proxima acao, mesmo vinda de Aguardando. */
function iaTirar(it) {
  const ia = iaDe(it);
  if (it.quem && ia && it.quem === ia.agente) it.quem = "";
  it.ia = null;
  if (it.lista === "aguardando") it.lista = "proximas";
  return it;
}
const iaUltimoAjuste = it => { const a = (iaDe(it) || {}).ajustes; return Array.isArray(a) && a.length ? a[a.length - 1].texto : ""; };
function iaDiasCom(it, agoraMs = agora()) {
  const n = Math.max(0, Math.floor((agoraMs - ((iaDe(it) || {}).desde || agoraMs)) / 864e5));
  return n === 0 ? "desde hoje" : n === 1 ? "há 1 dia" : `há ${n} dias`;
}
/* As tres filas da aba Com IA. */
function iaGrupos(agoraMs = agora()) {
  const todas = [...PV.itens.values()].filter(iaAberta);
  const por = e => todas.filter(i => i.ia.estado === e);
  return { mandar: ordenarPorPontos(por("mandar"), agoraMs), com: por("com").sort((a, b) => (a.ia.desde || 0) - (b.ia.desde || 0)), revisar: ordenarPorPontos(por("revisar"), agoraMs) };
}
/* Os agentes ja usados, do mais recente ao mais antigo, para os atalhos. */
function iaAgentesUsados(limite = 6) {
  const vistos = new Map();
  for (const i of [...PV.itens.values(), ...PV.arquivo]) { const a = i.ia && typeof i.ia.agente === "string" ? i.ia.agente.trim() : ""; if (a) vistos.set(a, Math.max(vistos.get(a) || 0, i.mudado || 0)); }
  return [...vistos].sort((x, y) => y[1] - x[1]).slice(0, limite).map(x => x[0]);
}
/* Etiqueta da ficha, em qualquer lista, enquanto a tarefa esta aberta. */
function iaEtiqueta(i) {
  const ia = iaDe(i); if (!ia || i.feitoEm) return "";
  const txt = ia.estado === "mandar" ? "IA · mandar" : ia.estado === "revisar" ? "IA · revisar" : "IA · com " + (ia.agente || "o agente");
  return `<span class="etq ceu">${esc(txt)}</span>`;
}

/* ---------- a aba Com IA ---------- */
function iaBotoes(i) {
  const ia = iaDe(i), id = esc(i.id), b = (acao, rot, forte) => `<button class="bt${forte ? " forte" : ""}" data-acao="${acao}" data-id="${id}">${rot}</button>`;
  const link = iaLinkSeguro(ia.link);
  if (ia.estado === "mandar") return b("ia-copiar", "Copiar pedido") + b("ia-mandei", "Mandei", true);
  if (ia.estado === "com") return (link ? `<a class="bt" href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a>` : "") + (iaUltimoAjuste(i) ? `<button class="bt" data-acao="ia-copiar" data-id="${id}" data-o="ajustes">Copiar ajustes</button>` : "") + b("ia-pronto", "Ficou pronto", true);
  return b("ia-ajustes", "Pedir ajustes") + b("ia-aprovar", "Aprovar", true);
}
function iaCartao(i) {
  const ia = iaDe(i);
  return `<div class="ia-item">${ficha(i)}<div class="av-botoes ia-botoes">${ia.estado === "com" ? `<span class="sub">${esc(ia.agente || "agente")} · ${iaDiasCom(i)}</span>` : ""}${iaBotoes(i)}</div></div>`;
}
function telaComIA() {
  const g = iaGrupos(agora());
  const corpo = IA_ESTADOS.filter(e => g[e].length).map(e => `<div class="rotulo" style="margin-top:8px">${IA_ROTULO[e]} · ${g[e].length}</div>${g[e].map(iaCartao).join("")}`).join("");
  return secao("Com IA", "comia", corpo || vazio("Nenhuma tarefa com agente", "Na triagem, escolha “Um agente de IA pode fazer”; ou, na ficha de uma tarefa, a seção Agente de IA."));
}

/* ---------- a seção da Ficha ---------- */
function iaSecaoDaFicha(it) {
  if (it.lista !== "proximas" && it.lista !== "aguardando") return "";
  const ia = iaDe(it);
  if (!ia) return `<details class="ia-ficha"><summary>Agente de IA ${ajuda("ia")}</summary><p class="sub">Uma tarefa que um agente de IA pode fazer: você manda o pedido e acompanha aqui.</p>
    <button type="button" class="bt ceu" data-acao="ia-marcar" data-id="${esc(it.id)}">Marcar para um agente de IA</button></details>`;
  const link = iaLinkSeguro(ia.link), ajustes = (Array.isArray(ia.ajustes) ? ia.ajustes : []);
  return `<details class="ia-ficha"><summary>Agente de IA ${ajuda("ia")}</summary>
    <p class="sub">Estado: <b>${IA_ROTULO[ia.estado]}</b>${ia.estado === "com" ? " · " + esc(iaDiasCom(it)) : ""}</p>
    <label class="campo"><span class="rotulo">Agente</span><input type="text" id="e-ia-agente" value="${esc(ia.agente || "")}"></label>
    <label class="campo"><span class="rotulo">Link da conversa</span><input type="text" id="e-ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
    ${link ? `<p class="sub"><a href="${esc(link)}" target="_blank" rel="noopener">Abrir conversa</a></p>` : ia.link ? '<p class="sub">Este link não é http nem https; fica só como texto.</p>' : ""}
    <label class="campo"><span class="rotulo">O pedido</span><textarea id="e-ia-pedido" rows="4">${esc(ia.pedido || "")}</textarea></label>
    ${ajustes.length ? `<div class="campo"><span class="rotulo">Ajustes já pedidos</span><ol>${ajustes.map(a => `<li>${esc(a.texto)}</li>`).join("")}</ol></div>` : ""}
    <button type="button" class="bt" data-acao="ia-tirar" data-id="${esc(it.id)}">Não é mais com IA</button></details>`;
}
/* O que ele editou na seção, so o que mudou desde que a Ficha abriu, sobre o `ia` que o item tem agora. */
function iaGravarDaFicha(it, aoAbrir) {
  if (!aoAbrir || !iaDe(it) || !document.querySelector("#folha #e-ia-agente")) return;
  const novo = { agente: valor("#e-ia-agente").trim(), link: valor("#e-ia-link").trim(), pedido: valor("#e-ia-pedido").trim() };
  const mudou = Object.keys(novo).filter(k => novo[k] !== aoAbrir[k]);
  if (!mudou.length) return;
  const ia = Object.assign({}, it.ia);
  for (const k of mudou) ia[k] = novo[k];
  if (!ia.pedido) ia.pedido = iaPedidoPadrao(it);
  it.ia = ia;
  if (mudou.includes("agente") && ia.estado === "com") it.quem = ia.agente;
}

/* ---------- copiar ---------- */
/* Sem permissao de copiar (ou sem o recurso), o texto aparece selecionado numa folha. Nunca quebra. */
function iaMostrarParaCopiar(texto) {
  abrirFolha({ desenhar: () => cabecalho("Copiar", "iacopiar") + `<p class="sub">Não consegui copiar sozinho. O texto está selecionado: copie daqui.</p><textarea id="ia-copia" rows="8" readonly>${esc(texto)}</textarea>
    <div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>` });
  botoesMudaram();
  try { const t = document.getElementById("ia-copia"); if (t) { t.focus({ preventScroll: true }); t.select(); } } catch (e) { /* sem selecao: o texto continua na folha */ }
}
function iaCopiar(texto) {
  const falhou = () => iaMostrarParaCopiar(texto), deu = () => brinde("Copiado.");
  try {
    const p = typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText(texto);
    if (!p) { falhou(); return Promise.resolve(false); }
    return Promise.resolve(p).then(() => { deu(); return true; }, () => { falhou(); return false; });
  } catch (e) { falhou(); return Promise.resolve(false); }
}

/* ---------- as ações ---------- */
function iaVivo(d, estado, tambem) {  // o item de agora, e so se ainda estiver onde o botao dizia
  const it = acharItem(d.id), ia = iaDe(it);
  if (!it || !ia || !iaAberta(it) || (ia.estado !== estado && ia.estado !== tambem)) { brinde("Esta tarefa mudou em outro aparelho."); desenhar(); return null; }
  return it;
}
function iaFolhaDePergunta(d, tipo) {
  const it = iaVivo(d, tipo === "mandei" ? "mandar" : "revisar"); if (!it) return;
  botoesMudaram();
  abrirFolha({
    IA: { id: it.id, tipo },
    desenhar() {
      const v = acharItem(it.id), ia = iaDe(v) || {};
      return tipo === "mandei"
        ? cabecalho("Mandei", "iamandei") + `<p class="sub">${esc(it.titulo)}</p>${ia.agente ? "" : '<label class="campo"><span class="rotulo">Agente</span><input type="text" id="ia-agente" data-foco placeholder="Claude, ChatGPT…"></label>'}
          <label class="campo"><span class="rotulo">Link da conversa (opcional)</span><input type="text" id="ia-link" inputmode="url" value="${esc(ia.link || "")}"></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-mandei-ok">Confirmar</button></div>`
        : cabecalho("Pedir ajustes", "iaajustes") + `<p class="sub">${esc(it.titulo)}</p><label class="campo"><span class="rotulo">O que mudar?</span><textarea id="ia-texto" rows="5" data-foco></textarea></label>
          <div class="rodape"><button class="bt forte" data-acao="ia-ajustes-ok">Confirmar</button></div>`;
    },
  });
}
const ACOES_IA = {
  "ia-copiar"(d) {
    const it = acharItem(d.id), ia = iaDe(it); if (!ia) return;
    const texto = d.o === "ajustes" ? iaUltimoAjuste(it) : ia.pedido || iaPedidoPadrao(it);
    return iaCopiar(texto);
  },
  "ia-mandei"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "mandei"); },
  "ia-mandei-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const it = iaVivo({ id: f.id }, "mandar"); if (!it) return fecharFolha();
    const agente = temCampo("#ia-agente") ? valor("#ia-agente") : it.ia.agente;
    if (!String(agente).trim()) return brinde("Diga qual agente recebeu o pedido.");
    iaMandei(it, agente, valor("#ia-link"), agora()); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Agora ele está com o agente.");
  },
  "ia-pronto"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "com"); if (!it) return;
    iaPronto(it, agora()); Banco.item(it); botoesMudaram(); desenhar(); brinde("Para revisar.");
  },
  "ia-aprovar"(d) {
    if (toqueRepetido()) return;
    const it = iaVivo(d, "revisar"); if (!it) return;
    iaAprovar(it, agora()); Banco.item(it); botoesMudaram(); desenhar();
    brinde("Aprovado. Tarefa concluída.", () => { const x = acharItem(d.id); if (x && x.ia) { x.feitoEm = null; x.ia = Object.assign({}, x.ia); delete x.ia.aprovadoEm; Banco.item(x); } });
  },
  "ia-ajustes"(d) { if (toqueRepetido()) return; iaFolhaDePergunta(d, "ajustes"); },
  "ia-ajustes-ok"() {
    const f = folhaAtual && folhaAtual.IA; if (!f || toqueRepetido()) return;
    const texto = valor("#ia-texto").trim();
    if (!texto) return brinde("Escreva o que mudar.");
    const it = iaVivo({ id: f.id }, "revisar", "com"); if (!it) return fecharFolha();
    iaPedirAjustes(it, texto, agora()); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Ajuste pedido. Use Copiar ajustes para mandar ao agente.");
  },
  /* na Ficha: primeiro salva o que ele escreveu, como as outras acoes da Ficha */
  async "ia-marcar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    iaMarcar(it, {}, agora()); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Marcada para um agente de IA.");
  },
  async "ia-tirar"(d) {
    if (toqueRepetido()) return;
    botoesMudaram();
    if (!(await salvarItem(d.id))) return;
    const it = acharItem(d.id); if (!it || !iaDe(it)) { brinde("Esta tarefa mudou em outro aparelho."); return; }
    iaTirar(it); Banco.item(it); botoesMudaram(); fecharFolha(); brinde("Voltou a ser uma próxima ação.");
  },
};

"use strict";
/* O mapa do plano de voo: uma rota curva da pista de HOJE ate o destino, com as
   escalas no caminho, os outros planos se juntando a ela (rotas de convergencia), nuvens
   passando, tempestades sobre os trechos de risco e o
   aviao na posicao do progresso real. Desenhado em canvas. */

const ROTA = { a: [0.07, 0.80], c1: [0.30, 0.20], c2: [0.62, 0.92], b: [0.93, 0.34] };
function pontoDaRota(t, W, H) {
  const u = 1 - t, { a, c1, c2, b } = ROTA;
  const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
  const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
  return [x * W, y * H];
}
function anguloDaRota(t, W, H) {
  const [x1, y1] = pontoDaRota(Math.max(0, t - 0.01), W, H), [x2, y2] = pontoDaRota(Math.min(1, t + 0.01), W, H);
  return Math.atan2(y2 - y1, x2 - x1);
}
const posicaoDaEscala = (i, n) => (i + 1) / (n + 1);

/* Onde cada plano que chega se junta a rota: ate 2 por ponto, um de cada lado; os outros viram "+N".
   A curva sai da borda de cima ou de baixo, (x0, y0), passa por (cx, cy) e termina na escala ou no destino. */
function rotasQueChegam(p, W, H) {
  const rotas = [], extras = [], n = p.escalas.length;
  const pontos = [...p.escalas.map((e, i) => [e.id, posicaoDaEscala(i, n), i]), [null, 1, n]];
  for (const [escalaId, t, i] of pontos) {
    const [x, y] = pontoDaRota(t, W, H), chegam = planosQueChegam(p.id, escalaId);
    chegam.slice(0, 2).forEach((q, k) => {
      const deCima = (i + k) % 2 === 0, y0 = deCima ? 24 : H - 24;
      const x0 = Math.max(deCima ? 16 : W * ROTA.a[0] + 62, x - Math.min(90, W * 0.22));  // embaixo, a esquerda, fica o HOJE
      rotas.push({ plano: q, estado: q.estado, progresso: progressoDoPlano(q), x0, y0, cx: x0 + 6, cy: (y0 + y) / 2, x, y });
    });
    if (chegam.length > 2) extras.push({ x, y, n: chegam.length - 2 });
  }
  return { rotas, extras };
}
const pontoDaChegada = (r, t) => [(1 - t) * (1 - t) * r.x0 + 2 * (1 - t) * t * r.cx + t * t * r.x, (1 - t) * (1 - t) * r.y0 + 2 * (1 - t) * t * r.cy + t * t * r.y];
function distanciaDaRota(r, x, y) {
  let menor = Infinity;
  for (let k = 0; k <= 30; k++) { const [a, b] = pontoDaChegada(r, k / 30); menor = Math.min(menor, Math.hypot(a - x, b - y)); }
  return menor;
}
/* Em cima da escala vale a escala; perto de uma rota, o plano dela; perto da escala, a escala. */
function oQueFoiTocado(p, rotas, W, H, x, y) {
  let escala = null, dEscala = 30, rota = null, dRota = 22;
  p.escalas.forEach((e, i) => { const [ex, ey] = pontoDaRota(posicaoDaEscala(i, p.escalas.length), W, H), d = Math.hypot(ex - x, ey - y); if (d < dEscala) { dEscala = d; escala = e; } });
  for (const r of rotas) { const d = distanciaDaRota(r, x, y); if (d < dRota) { dRota = d; rota = r; } }
  if (rota && !(escala && dEscala <= 14)) return { plano: rota.plano.id };
  return escala ? { escala: escala.id } : null;
}

function coresDoTema() {
  const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
  return { ceu: v("--ceu"), tinta: v("--tinta"), tinta2: v("--tinta-2"), rota: v("--rota"), nuvem: v("--nuvem"), brava: v("--nuvem-brava"),
    verde: v("--verde"), ambar: v("--ambar"), folha: v("--folha"), linha: v("--linha") };
}

/* As nuvens e o relogio sao da pagina, nao de cada mapa: a tela e redesenhada a
   cada mudanca e o ceu nao pode "pular" quando isso acontece. */
const NUVENS = Array.from({ length: 6 }, () => ({ x: Math.random(), y: 0.08 + Math.random() * 0.5, s: 0.6 + Math.random() * 0.9, v: 0.004 + Math.random() * 0.006 }));
const CEU_T0 = performance.now();

function ligarMapa(canvas, aoTocarEscala, aoTocarPlano) {
  const ctx = canvas.getContext("2d");
  const parado = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plano = null, alvo = 0, pos = 0, cores = coresDoTema(), W = 0, H = 0, vivo = true;
  let chegam = { rotas: [], extras: [] };  // calculadas so quando os dados ou o tamanho mudam
  const nuvens = NUVENS, t0 = CEU_T0;

  function medir() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(200, r.width); H = Math.max(140, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (plano) chegam = rotasQueChegam(plano, W, H);
  }
  function nuvem(x, y, s, cor, alfa) {
    ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.beginPath();
    for (const [dx, dy, rx, ry] of [[0, 0, 26, 11], [-16, 3, 15, 9], [15, 4, 17, 9], [2, -7, 14, 10]]) {
      ctx.moveTo(x + (dx + rx) * s, y + dy * s); ctx.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.globalAlpha = 1;
  }
  function rotulo(texto, x, y, cor, alinhar) {
    ctx.font = "500 11px 'IBM Plex Mono', ui-monospace, monospace"; ctx.textAlign = alinhar || "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(texto).width + 8, x0 = alinhar === "left" ? x - 4 : alinhar === "right" ? x - w + 4 : x - w / 2;
    ctx.globalAlpha = 0.82; ctx.fillStyle = cores.folha; ctx.fillRect(Math.max(2, Math.min(W - w - 2, x0)), y - 8, w, 16); ctx.globalAlpha = 1;
    ctx.fillStyle = cor; ctx.textAlign = "left"; ctx.fillText(texto, Math.max(2, Math.min(W - w - 2, x0)) + 4, y + 0.5);
  }
  function aviao(x, y, angulo, tamanho, cor) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angulo); ctx.scale(tamanho, tamanho); ctx.fillStyle = cor; ctx.strokeStyle = cores.folha; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(4, -3); ctx.lineTo(-3, -14); ctx.lineTo(-7, -14); ctx.lineTo(-4, -3); ctx.lineTo(-12, -2.5);
    ctx.lineTo(-15, -7); ctx.lineTo(-17.5, -7); ctx.lineTo(-16, 0); ctx.lineTo(-17.5, 7); ctx.lineTo(-15, 7); ctx.lineTo(-12, 2.5); ctx.lineTo(-4, 3);
    ctx.lineTo(-7, 14); ctx.lineTo(-3, 14); ctx.lineTo(4, 3); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }
  /* pousado: linha cheia e verde; rascunho: clara e sem aviao */
  function desenharChegadas() {
    for (const r of chegam.rotas) {
      const pousou = r.estado === "pousou", cor = pousou ? cores.verde : cores.ceu;
      ctx.strokeStyle = cor; ctx.lineWidth = pousou ? 2.5 : 1.8; ctx.setLineDash(pousou ? [] : [3, 5]); ctx.globalAlpha = r.estado === "rascunho" ? 0.5 : 1;
      ctx.beginPath(); ctx.moveTo(r.x0, r.y0); ctx.quadraticCurveTo(r.cx, r.cy, r.x, r.y); ctx.stroke(); ctx.setLineDash([]);
      if (r.estado === "em_voo") {
        const t = Math.min(0.94, r.progresso), [x, y] = pontoDaChegada(r, t), [a, b] = pontoDaChegada(r, t + 0.05);
        aviao(x, y, Math.atan2(b - y, a - x), 0.6, cor);
      }
      ctx.globalAlpha = 1;
    }
    const letras = W < 420 ? (chegam.rotas.length > 3 ? 8 : 14) : 22;
    for (const r of chegam.rotas) rotulo(curto(r.plano.destino || "Plano", letras), r.x0, r.y0 < H / 2 ? r.y0 - 12 : r.y0 + 12, r.estado === "rascunho" ? cores.tinta2 : cores.tinta, "left");
    for (const e of chegam.extras) rotulo("+" + e.n, e.x + 22, e.y, cores.ceu);
  }
  const curto = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

  function desenhar(agora) {
    const seg = (agora - t0) / 1000, n = plano.escalas.length, pousou = plano.estado === "pousou";
    ctx.clearRect(0, 0, W, H);

    // nuvens de fundo, andando devagar
    for (const c of nuvens) {
      const x = ((c.x + (parado ? 0 : seg * c.v)) % 1.2 - 0.1) * W;
      nuvem(x, c.y * H, c.s, cores.nuvem, 0.55);
    }
    // rota: tracejada inteira, cheia no trecho ja voado
    ctx.lineWidth = 2; ctx.strokeStyle = cores.rota; ctx.setLineDash([5, 6]); ctx.globalAlpha = 0.55; ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const [x, y] = pontoDaRota(i / 60, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.beginPath();
    const passos = Math.max(1, Math.round(pos * 60));
    for (let i = 0; i <= passos; i++) { const [x, y] = pontoDaRota(pos * i / passos, W, H); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();

    desenharChegadas();

    // origem (pista de hoje) e destino
    const [ax, ay] = pontoDaRota(0, W, H), [bx, by] = pontoDaRota(1, W, H);
    ctx.fillStyle = cores.tinta; ctx.fillRect(ax - 14, ay + 6, 28, 4);
    rotulo("HOJE", ax, ay + 22, cores.tinta2);
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by + 8); ctx.lineTo(bx, by - 18); ctx.stroke();
    ctx.fillStyle = cores.rota; ctx.beginPath(); ctx.moveTo(bx, by - 18); ctx.lineTo(bx + 15, by - 13); ctx.lineTo(bx, by - 8); ctx.fill();
    if (pousou && !parado) for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = (Math.floor(seg * 4) % 5 === i) ? 1 : 0.25; ctx.fillStyle = cores.verde;
      ctx.beginPath(); ctx.arc(bx - 40 + i * 9, by + 12, 2.2, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    rotulo(curto(plano.destino || "Destino", W < 420 ? 16 : 28), bx, by + (by < 40 ? 24 : -30), cores.tinta, "right");

    // escalas
    plano.escalas.forEach((e, i) => {
      const [x, y] = pontoDaRota(posicaoDaEscala(i, n), W, H);
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath();
      ctx.fillStyle = e.feita ? cores.verde : cores.folha; ctx.fill(); ctx.strokeStyle = e.feita ? cores.verde : cores.tinta; ctx.lineWidth = 2; ctx.stroke();
      const nome = W < 420 || n > 4 ? String(i + 1) : (i + 1) + " " + curto(e.nome, 18);
      rotulo(nome, x, y + (i % 2 ? -20 : 20), cores.tinta2);
    });

    // tempestades sobre o trecho que chega na escala de risco
    plano.tempestades.forEach((s, k) => {
      const idx = Math.max(0, plano.escalas.findIndex(e => e.id === s.escala));
      const tt = n ? (idx + 0.5) / (n + 1) : 0.5, [x, y0] = pontoDaRota(tt, W, H), y = y0 - 34 - (k % 2) * 8;
      if (s.resolvida) { nuvem(x, y, 0.8, cores.nuvem, 0.9); ctx.fillStyle = cores.ambar; ctx.beginPath(); ctx.arc(x + 18, y - 9, 6, 0, 7); ctx.fill(); return; }
      const treme = parado ? 0 : Math.sin(seg * 2 + k) * 2;
      nuvem(x + treme, y, 1.05, cores.brava, 0.95);
      const clarao = !parado && ((seg * 1.3 + k * 0.7) % 3) < 0.18;
      ctx.strokeStyle = cores.ambar; ctx.lineWidth = clarao ? 3 : 2; ctx.globalAlpha = clarao ? 1 : 0.75; ctx.beginPath();
      ctx.moveTo(x + 2, y + 8); ctx.lineTo(x - 5, y + 20); ctx.lineTo(x + 3, y + 20); ctx.lineTo(x - 3, y + 32); ctx.stroke(); ctx.globalAlpha = 1;
      if (!parado) { ctx.strokeStyle = cores.tinta2; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
        for (let g = 0; g < 4; g++) { const gx = x - 18 + g * 12, gy = y + 12 + ((seg * 40 + g * 9) % 18); ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy + 6); ctx.stroke(); }
        ctx.globalAlpha = 1; }
    });

    // o aviao
    const aqui = pontoDaRota(pos, W, H), px = aqui[0];
    let py = aqui[1];
    if (!parado && !pousou) py += Math.sin(seg * 2.2) * 2.5;
    aviao(px, py, anguloDaRota(pos, W, H), 1, cores.tinta);
  }
  function quadro(agora) {
    if (!vivo || !canvas.isConnected) { vivo = false; return; }
    if (plano) { pos += (alvo - pos) * 0.045; if (Math.abs(alvo - pos) < 0.0005) pos = alvo; desenhar(agora); }
    requestAnimationFrame(quadro);
  }
  canvas.addEventListener("click", ev => {
    if (!plano) return;
    const r = canvas.getBoundingClientRect(), alvoTocado = oQueFoiTocado(plano, chegam.rotas, W, H, ev.clientX - r.left, ev.clientY - r.top);
    if (alvoTocado && alvoTocado.plano) aoTocarPlano(alvoTocado.plano);
    else if (alvoTocado) aoTocarEscala(alvoTocado.escala);
  });
  const aoRedimensionar = () => { if (canvas.isConnected) { medir(); if (parado && plano) desenhar(performance.now()); } };
  window.addEventListener("resize", aoRedimensionar);
  medir();
  if (!parado) requestAnimationFrame(quadro);
  return {
    /* `de`: de onde o aviao parte (o progresso ja mostrado antes); ele voa dali ate o atual. */
    atualizar(p, de) {
      plano = p; cores = coresDoTema(); alvo = progressoDoPlano(p); chegam = rotasQueChegam(p, W, H);
      pos = parado || typeof de !== "number" ? alvo : de;
      if (parado) desenhar(performance.now());
    },
    parar() { vivo = false; window.removeEventListener("resize", aoRedimensionar); },
  };
}

/* Rota pequena e parada, para o cartao de cada plano. */
function miniRota(p) {
  const W = 300, H = 74, n = p.escalas.length, prog = progressoDoPlano(p);
  const pt = t => pontoDaRota(t, W, H).map(v => v.toFixed(1)).join(" ");
  const caminho = ate => Array.from({ length: 25 }, (_, i) => (i ? "L" : "M") + pt(ate * i / 24)).join("");
  const ponto = (t, cor, larg) => `<path d="M${pt(t)}l0 0" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  const escalas = p.escalas.map((e, i) => ponto(posicaoDaEscala(i, n), e.feita ? "var(--verde)" : "var(--tinta-2)", 7)).join("");
  const riscos = p.tempestades.filter(s => !s.resolvida).length;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${caminho(1)}" fill="none" stroke="var(--rota)" stroke-width="2" stroke-dasharray="4 5" opacity=".6" vector-effect="non-scaling-stroke"/>
    <path d="${caminho(Math.max(prog, 0.001))}" fill="none" stroke="var(--rota)" stroke-width="3" vector-effect="non-scaling-stroke"/>
    ${escalas}${ponto(1, "var(--rota)", 9)}${ponto(prog, "var(--folha)", 15)}${ponto(prog, "var(--tinta)", 10)}
  </svg>${riscos ? `<span class="etq amb" style="position:absolute;right:8px;top:8px;background:var(--folha)">${riscos} tempestade${riscos > 1 ? "s" : ""}</span>` : ""}`;
}

"use strict";
/* As telas. Cada funcao devolve o HTML de uma tela a partir dos dados; quem
   reage aos toques e o arquivo acoes.js. Todo texto do usuario passa por esc(). */

const T = { rota: "hoje", sub: "todas", ctx: "", quem: "", fHora: "", fData: "", fRota: "", fLista: "", planosSub: "voos", hangarFechado: new Set(), planoAberto: null, ordenar: null, arquivoSub: "referencia", busca: "", anotFechado: new Set() };
const Agenda = { estado: "desligada", eventos: [], erro: "" };

const nomeCtx = c => (locais().find(x => x[0] === c) || ["", ""])[1];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function etiquetas(i) {
  const e = [];
  if (i.lista === "passo") e.push('<span class="etq">passo</span>');
  if (rascunhoDoItem(i.id)) e.push('<span class="etq mag">plano em rascunho</span>');
  if (i.sapo && !i.feitoEm) e.push('<span class="etq ver">SAPO</span>');
  const deAntes = [i.hoje, i.dia].filter(d => d && d < diaISO()).sort()[0];
  if (deAntes && !i.feitoEm) e.push(`<span class="etq amb">de ${esc(dataCurta(deAntes))}</span>`);
  if (i.dia && i.dia > diaISO() && !i.feitoEm) { const d = dataCurta(i.dia); e.push(`<span class="etq">${/\d/.test(d) ? "dia " : ""}${esc(d)}</span>`); }
  if (i.quando) {
    const f = i.feitoEm ? { classe: "", texto: "" } : faixaDoHorario(i.quando, agora());
    e.push(`<span class="etq ceu${f.classe ? " " + f.classe : ""}">${esc(quandoCurto(i.quando))}${f.texto ? " · " + esc(f.texto) : ""}${i.agenda ? " · agenda" : ""}</span>`);
  }
  if (diaDoPrazo(i) && !i.feitoEm) {
    const agoraMs = agora(), dia = diaDoPrazo(i);
    if (prazoVencido(i, agoraMs)) {
      e.push(`<span class="etq mag">venceu ${esc(dataCurta(dia))}</span>`);
    } else if (dia === diaISO()) e.push('<span class="etq mag">vence hoje</span>');
    else e.push(`<span class="etq">prazo ${esc(dataCurta(dia))}</span>`);
  }
  const rep = etiquetaDaSerie(i); if (rep) e.push(rep);  // a acao que se repete: "↻ todo dia 10"
  if (i.milhas === 500 && !i.feitoEm) e.push('<span class="etq">500 milhas</span>');
  if (i.quando && !i.feitoEm && (PV.respostas.get(i.id + "@" + i.quando) || {}).resposta === "visto") e.push('<span class="etq ver">visto</span>');
  if (i.quem && !(iaDe(i) && i.ia.estado === "com" && !i.feitoEm)) e.push(`<span class="etq amb">de ${esc(i.quem)}</span>`);
  const ia = iaEtiqueta(i); if (ia) e.push(ia);
  const onde = nomesDosLugares(i); if (onde) e.push(`<span class="etq">${esc(onde)}</span>`);
  if (i.minutos) e.push(`<span class="etq">${Number(i.minutos)} min</span>`);
  const passos = contagemDeSubtarefas(i); if (passos) e.push(`<span class="etq">${esc(passos)}</span>`);
  const p = i.plano && PV.planos.get(i.plano);
  if (p && i.lista !== "passo") e.push(`<span class="etq mag">${esc(p.destino.replace(/^Exemplo: /, "").slice(0, 22))}</span>`);
  if (i.urgente && i.importante) e.push('<span class="etq mag">urgente + importante</span>');
  for (const f of (i.fotos || []).slice(0, 2)) e.push(imgFoto(f, "mini-foto"));
  if (i.nota) e.push('<span class="etq">nota</span>');
  return e.join("");
}
function ficha(i, modo, etqExtra, arrastavel) {
  const feita = !!i.feitoEm, meta = etiquetas(i) + (etqExtra || "");
  const esquerda = modo === "triar"
    ? `<button class="caixa" data-acao="triar" data-id="${i.id}" title="Decidir o que fazer com isto" aria-label="Fazer a triagem deste item">${ICO.seta}</button>`
    : `<button class="caixa" data-acao="concluir" data-id="${i.id}" aria-label="${feita ? "Reabrir" : "Concluir"}"><i></i></button>`;
  const passo = i.lista === "passo";  // escondido das listas: no lugar da estrela, o botao de virar tarefa
  const direita = modo === "triar" || modo === "simples" || (passo && feita) ? "" : passo
    ? `<span class="lado"><button class="virar" data-acao="virar-tarefa" data-id="${esc(i.id)}">Virar tarefa</button></span>` :
    `<span class="lado"><button data-acao="hoje" data-id="${i.id}" aria-pressed="${marcadaParaHoje(i) && !feita}" title="Fazer hoje" aria-label="Pôr ou tirar da lista de hoje">${ICO.estrela}</button></span>`;
  return `<div class="ficha${feita ? " feita" : ""}${passo ? " passo" : ""}${i.sapo && !feita ? " sapo" : ""}"${arrastavel ? ` data-arrasta="${esc(i.id)}"` : ""}>${esquerda}
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo) || "<span class='apagado'>(sem título)</span>"}</span>${meta ? `<span class="meta">${meta}</span>` : ""}</button>${direita}</div>`;
}
const fichas = (lista, modo, arrastavel) => `<div class="fichas">${lista.map(i => ficha(i, modo, "", arrastavel)).join("")}</div>`;
const vazio = (titulo, texto) => `<div class="vazio"><b>${titulo}</b>${texto}</div>`;
const secao = (titulo, chave, corpo, extra) => `<section class="secao"><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div>${extra || ""}</header>${corpo}</section>`;
const rapido = (form, dica, botao) => `<form class="rapido" data-form="${form}" autocomplete="off"><input type="text" id="rapido-${form}" name="t" placeholder="${dica}" aria-label="${dica}" enterkeyhint="done"><button class="bt" type="submit">${botao || "Adicionar"}</button></form>`;

/* ---------- Hoje ---------- */
/* Primeiro o que vence hoje (ou ja venceu), depois o que nao tem hora (sapo no topo, o resto pelos pontos),
   depois o que tem hora, na ordem do relogio; feitas no fim. */
function paraHoje() {
  const hoje = diaISO(), agoraMs = agora();
  const todas = [...PV.itens.values()].filter(i => ATIVAS.includes(i.lista) && i.lista !== "referencia" &&
    (marcadaParaHoje(i) || prazoPuxaParaHoje(i, agoraMs) || (i.quando && String(i.quando).slice(0, 10) <= hoje)) &&
    (!i.feitoEm || i.feitoEm >= inicioDoDia()));
  const abertas = todas.filter(i => !i.feitoEm), vence = abertas.filter(i => venceHoje(i, agoraMs));
  const resto = abertas.filter(i => !vence.includes(i)), soltas = resto.filter(i => !i.quando), comHora = resto.filter(i => i.quando);
  const peloRelogio = (a, b) => String(a.quando || "").localeCompare(String(b.quando || "")) || (a.criado - b.criado);
  const feitas = todas.filter(i => i.feitoEm)
    .sort((a, b) => (!!a.quando - !!b.quando) || (!a.quando && !b.quando ? b.sapo - a.sapo : 0) || peloRelogio(a, b));
  return [...ordenarPorPontos(vence, agoraMs), ...ordenarPorPontos(soltas, agoraMs), ...comHora.sort(peloRelogio), ...feitas];
}
/* O grupo do topo do Hoje: o que ja venceu ou vence hoje, ainda aberto. */
const grupoVenceHoje = lista => lista.filter(i => venceHoje(i, agora()));
/* O Hoje em blocos: Vence hoje, Qualquer hora, um grupo por bloco da grade (na ordem do relogio), feitas no fim.
   Cada aberta cai em exatamente um grupo. Dia sem grade: null, e a tela fica como era. A ordem dentro de cada grupo
   e a de paraHoje (sem hora pelos pontos, depois pelo relogio), que so e filtrada aqui. */
function secoesDoHoje(agoraMs) {
  const dia = diaDeAgora(agoraMs), bs = blocosDoDia(dia);
  if (!bs) return null;
  const lista = paraHoje(), abertas = lista.filter(i => !i.feitoEm), m = minDeAgora(agoraMs);
  const vence = grupoVenceHoje(abertas), resto = abertas.filter(i => !vence.includes(i));
  const blocos = bs.map(b => ({ bloco: b, itens: [], estado: minDeHora(b.fim) <= m ? "passou" : minDeHora(b.inicio) <= m ? "agora" : "depois" }));
  const qualquer = [];
  for (const i of resto) {
    const g = blocos.find(x => noBloco(i, dia, x.bloco));
    (g ? g.itens : qualquer).push(i);
  }
  return { vence, qualquer, blocos, feitas: lista.filter(i => i.feitoEm) };
}
const tituloDoBloco = b => `${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)}`;
/* `zona`: onde soltar uma tarefa arrastada ("bloco:<id>"; "bloco:" = Qualquer hora). */
const secaoDoHoje = (id, titulo, chave, corpo, classe, zona) =>
  `<section class="secao ${classe || ""}" data-secao="${id}"${zona != null ? ` data-solta="${zona}"` : ""}><header><div class="esq"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div></header>${corpo}</section>`;
function blocoDeHoje(g, comAjuda) {
  const b = g.bloco, classe = "bloco-hoje " + g.estado;
  if (!g.itens.length) return `<div class="bloco-vazio ${g.estado}" data-secao="${b.id}" data-solta="bloco:${b.id}">${tituloDoBloco(b)}${g.estado === "agora" ? ' <span class="marca-agora">agora</span>' : ""}</div>`;
  const titulo = tituloDoBloco(b) + (g.estado === "agora" ? ' <span class="marca-agora">agora</span>' : "");
  return `<section class="secao ${classe}" data-secao="${b.id}" data-solta="bloco:${b.id}"><header><div class="esq"><h2>${titulo}</h2>${comAjuda ? ajuda("blocohoje") : ""}</div></header>${fichas(g.itens, undefined, true)}</section>`;
}
/* Qual tarefa do fim de bloco esta com "Dia e hora" aberto (uma so, no aviso da Hoje ou na folha) e o que ja foi
   digitado nela: a tela se redesenha a cada mudanca de dados, ate as que chegam de outro aparelho. */
let linhaFimAberta = null, linhaFimValores = {};
function abrirLinhaFim(id) { linhaFimAberta = id; linhaFimValores = {}; }
/* chamado pelos eventos input/change da pagina */
function guardarLinhaFim(el) {
  const form = el && el.closest ? el.closest('form[data-form="fim-marcar"]') : null;
  if (form && el.name && form.dataset.id === linhaFimAberta) linhaFimValores[el.name] = String(el.value || "");
}
/* Uma tarefa que ficou aberta no fim do bloco (aviso da Hoje e folha Fim de bloco): o nome abre a ficha;
   Proximo bloco, Dia e hora (marcado ali mesmo) e Qualquer hora. Quem atende os botoes e agora.js. */
function linhaFimDeBloco(i, prox, agoraMs) {
  const id = esc(i.id), aberta = linhaFimAberta === i.id;
  const form = aberta ? `<form class="fim-dh" data-form="fim-marcar" data-id="${id}"><div class="fim-dh-campos">
      <label class="campo"><span class="rotulo">Dia</span><input type="date" name="dia" value="${esc(linhaFimValores.dia || diaDeAgora(agoraMs))}"></label>
      <label class="campo"><span class="rotulo">Hora</span><input type="time" name="hora" value="${esc(linhaFimValores.hora || "")}"></label>
      <button type="submit" class="bt forte">Marcar</button></div></form>` : "";
  return `<div class="av-pendente"><button type="button" class="corpo abre" data-acao="editar" data-id="${id}"><span class="titulo">${esc(i.titulo)}</span></button>
    <div class="av-botoes"><button type="button" class="bt${aberta ? "" : " forte"}" data-acao="fim-mover" data-id="${id}" data-para="proximo">${prox ? "Próximo bloco" : "Amanhã cedo"}</button>
    <button type="button" class="bt${aberta ? " forte" : ""}" data-acao="fim-dh" data-id="${id}" aria-expanded="${aberta}">Dia e hora</button>
    <button type="button" class="bt" data-acao="fim-mover" data-id="${id}" data-para="qualquer">Qualquer hora</button></div>${form}</div>`;
}
/* O aviso do bloco que acabou com tarefa aberta: ate 3 tarefas resolvidas ali mesmo; mais que isso, a folha. */
function faixaFimDeBloco(agoraMs) {
  const f = fimDeBlocoPendente(agoraMs);
  if (!f) return "";
  const prox = proximoBloco(agoraMs), n = f.itens.length, dia = diaDeAgora(agoraMs);
  const mostrar = ordenarPorPontos(f.itens, agoraMs).slice(0, 3);
  const passar = n > 1 ? `<button class="bt" data-acao="bloco-passar" data-dia="${dia}" data-id="${f.bloco.id}">Passar as ${n} para ${prox ? esc(prox.nome) : "amanhã cedo"}</button>` : "";
  const ver = n > mostrar.length ? `<button class="bt" data-acao="bloco-ver" data-dia="${dia}" data-id="${f.bloco.id}">Ver todas as ${n}</button>` : "";
  return `<div class="aviso fim-bloco"><div class="fim-cab"><span>${esc(f.bloco.nome)} terminou com ${plural(n, "tarefa aberta", "tarefas abertas")}</span>${ajuda("fimdebloco")}</div>
    <div class="fim-linhas">${mostrar.map(i => linhaFimDeBloco(i, prox, agoraMs)).join("")}</div>${passar || ver ? `<span class="botoes-aviso">${passar}${ver}</span>` : ""}</div>`;
}
/* O quanto falta para a hora: neutro com mais de 60 min, ambar ate 60, laranja ate 15, vermelho depois. */
const UM_MINUTO = 60000;
function faixaDoHorario(quando, agoraMs) {
  const nada = { classe: "", texto: "" }, hora = msDoQuando(quando);
  if (hora < 0 || String(quando).length < 16) return nada;
  const falta = hora - agoraMs;
  if (falta <= 0) {
    const passou = Math.floor(-falta / UM_MINUTO);
    return { classe: "hora-atrasada", texto: passou < 1 ? "agora" : passou < 60 ? `há ${passou} min` : passou < 1440 ? `há ${Math.floor(passou / 60)} h` : "" };
  }
  const min = Math.ceil(falta / UM_MINUTO);
  if (min > 60) return nada;
  return { classe: min <= 15 ? "hora-perto" : "hora-breve", texto: `em ${min} min` };
}
/* Muda so quando algum sinal do Hoje muda: o relogio redesenha a tela so nessa hora. */
const marcaDosHorarios = () => {
  const itens = paraHoje().filter(i => i.quando && !i.feitoEm)
    .map(i => { const f = faixaDoHorario(i.quando, agora()); return `${i.id}:${f.classe}:${f.texto}`; }).join("|");
  /* o estado de cada bloco e o fim de bloco pendente tambem dependem do relogio */
  const em = secoesDoHoje(agora()), fim = fimDeBlocoPendente(agora());
  const blocos = em ? em.blocos.map(g => g.bloco.id + g.estado[0]).join(",") : "";
  return itens + "#" + blocos + "#" + (fim ? fim.bloco.id + ":" + fim.itens.length : "");
};
function blocoAgenda() {
  if (Agenda.estado === "indisponivel") return "";
  let corpo;
  if (Agenda.estado === "desligada") corpo = `<div class="vazio"><b>Agenda desligada</b>Veja aqui os compromissos de hoje da sua Google Agenda.<br><br><button class="bt ceu" data-acao="ligar-agenda">${ICO.agenda}Ligar a Google Agenda</button></div>`;
  else if (Agenda.estado === "carregando") corpo = '<div class="vazio">Buscando seus compromissos…</div>';
  else if (Agenda.estado === "erro") corpo = `<div class="aviso"><span>${esc(Agenda.erro)}</span><button class="bt" data-acao="ligar-agenda">Tentar de novo</button></div>`;
  else if (!Agenda.eventos.length) corpo = vazio("Céu limpo", "Nenhum compromisso na agenda para hoje.");
  else corpo = Agenda.eventos.map(ev => {
    const link = linkSeguro(ev.link);
    return `<div class="evento"><div class="hora">${esc(ev.hora)}</div><div class="oque">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(ev.titulo)}</a>` : esc(ev.titulo)}</div></div>`;
  }).join("");
  return secao("Agenda de hoje", "agenda", `<div class="fichas">${corpo}</div>`);
}
function blocoTimer() {
  const t = PV.cfg.timer;
  if (!t || !t.fim) return "";
  const it = t.item && t.sub ? acharItem(t.item) : null, p = it && passoDe(it, t.sub), temPasso = !!p && passoTemDetalhes(p);  // so quando ha o que ver
  return `<div class="cronometro" id="cronometro"><div><div class="rotulo">Foco${t.titulo ? " · " + esc(String(t.titulo).slice(0, 40)) : ""}</div><div class="t" id="cronometro-t">--:--</div></div>
    <div style="display:flex;gap:6px">${temPasso ? '<button class="bt" data-acao="timer-passo">Ver passo</button>' : ""}<button class="bt" data-acao="timer-parar">Parar</button></div></div>`;
}
/* "Quem faz?": so muda o que se desenha. Quem conta (N de M, painel, fim de bloco) usa a lista inteira. */
const filtroQuem = (lista, quem = T.quem) => (quem === "ia" ? lista.filter(i => !!iaDe(i)) : quem === "eu" ? lista.filter(i => !iaDe(i)) : lista);
/* A fileira so aparece se ha tarefa de IA aberta entre as da tela, ou se o filtro ja nao e Tudo (para poder voltar). */
function fileiraQuem(semFiltro, quem = T.quem) {
  if (!quem && !semFiltro.some(i => !i.feitoEm && iaDe(i))) return "";
  const p = (q, n) => `<button class="pilula" data-acao="quem" data-q="${q}" aria-pressed="${quem === q}">${n}</button>`;
  return `<div class="rotulo">Quem faz? ${ajuda("quemfaz")}</div><div class="trilho" role="group" aria-label="Quem faz">${p("", "Tudo")}${p("eu", "Só eu")}${p("ia", "Com IA")}</div>`;
}
/* O filtro esconde tudo o que a tela teria: diz como voltar. */
function vazioDoQuem(todas, quem = T.quem) {
  if (!quem || !todas.length || filtroQuem(todas, quem).length) return "";
  return vazio("Nada por aqui", quem === "ia" ? "Nenhuma tarefa com IA aqui. Toque em Tudo para ver as outras." : "Nenhuma tarefa só sua aqui. Toque em Tudo para ver as outras.");
}
/* ---------- Filtros das Proximas (folha "Filtrar") ----------
   O estado mora em T (nao e guardado): fHora e fData "" | "com" | "sem"; fRota "" | id | "sem"; ctx e quem sao os de sempre. */
/* "lista" (de qual lista a tarefa e) so existe na aba Todas: nas Proximas o filtro fica guardado, mas nao conta nem esconde. */
const filtrosDeT = () => ({ hora: T.fHora, data: T.fData, rota: T.fRota, ctx: T.ctx, quem: T.quem, lista: T.sub === "todas" ? T.fLista : "" });
const LISTAS_DE_TODAS = [["proximas", "Próximas"], ["aguardando", "Aguardando"], ["umdia", "Um dia"]];
/* Rota apagada vale como Todas; local apagado, como Qualquer. */
const rotaDoFiltro = r => (r === "sem" || rotaPorId(r) ? r : "");
/* "Com horario" e so o lembrete (quando); "Com data" e quando, dia ou prazo. */
function passaNosFiltros(i, f) {
  if (f.lista && i.lista !== f.lista) return false;
  if (f.hora === "com" && !i.quando) return false;
  if (f.hora === "sem" && i.quando) return false;
  const temData = !!(i.quando || i.dia || i.prazo);
  if (f.data === "com" && !temData) return false;
  if (f.data === "sem" && temData) return false;
  const rota = rotaDoFiltro(f.rota);
  if (rota === "sem" && rotaDoItem(i)) return false;
  if (rota && rota !== "sem" && rotaDoItem(i) !== rota) return false;
  const lugar = ctxVivo(f.ctx);
  if (lugar && !lugaresVivos(i).includes(lugar)) return false;
  return filtroQuem([i], f.quem).length > 0;
}
/* Os filtros ligados, na ordem da folha: [grupo, texto da pilula]. Filtro apagado nao conta. */
function filtrosLigados(f = filtrosDeT()) {
  const l = [], rot = rotaDoFiltro(f.rota), lugar = ctxVivo(f.ctx), lis = LISTAS_DE_TODAS.find(([v]) => v === f.lista);
  if (lis) l.push(["lista", lis[1]]);
  if (f.hora) l.push(["hora", f.hora === "com" ? "Com horário" : "Sem horário"]);
  if (f.data) l.push(["data", f.data === "com" ? "Com data" : "Sem data"]);
  if (rot) l.push(["rota", rot === "sem" ? "Sem categoria" : rotaPorId(rot).nome]);
  if (lugar) l.push(["ctx", nomeCtx(lugar)]);
  if (f.quem) l.push(["quem", f.quem === "ia" ? "Com IA" : "Só eu"]);
  return l;
}
/* A tarefa criada pela linha rapida das Proximas some da tela se nao passa nos filtros: diz onde ela foi parar. */
const escondidaPelosFiltros = it => { if (it && !passaNosFiltros(it, filtrosDeT())) brinde("Criada. Está escondida pelos filtros."); return it; };
function corpoEmBlocos(em0) {
  const em = Object.assign({}, em0, { vence: filtroQuem(em0.vence), qualquer: filtroQuem(em0.qualquer), feitas: filtroQuem(em0.feitas), blocos: em0.blocos.map(g => Object.assign({}, g, { itens: filtroQuem(g.itens) })) });
  const cheio = em0;
  const dia = diaISO(), nomeDe = i => { const g = em.blocos.find(x => noBloco(i, dia, x.bloco)); return g ? `<span class="etq">${esc(g.bloco.nome)}</span>` : ""; };
  const primeiro = em.blocos.findIndex(g => g.itens.length);  // so para o "?": o primeiro bloco que ainda aparece
  const tudoVazio = !cheio.vence.length && !cheio.qualquer.length && cheio.blocos.every(g => !g.itens.length) && !cheio.feitas.length;
  return [
    em.vence.length ? secaoDoHoje("vence", "Vence hoje", "vencehoje", `<div class="fichas">${em.vence.map(i => ficha(i, undefined, nomeDe(i))).join("")}</div>`) : "",
    secaoDoHoje("qualquer", "Qualquer hora", "qualquerhora", (em.qualquer.length ? fichas(em.qualquer, undefined, true) : tudoVazio ? vazio("Nada marcado para hoje", "Toque na estrela de uma ação, use “Montar o dia” ou escreva aqui embaixo.") : "") + rapido("hoje", "Algo para fazer hoje…"), "", "bloco:"),
    ...em.blocos.map((g, k) => blocoDeHoje(g, k === primeiro)),
    em.feitas.length ? secaoDoHoje("feitas", "Feitas", "", fichas(em.feitas)) : "",
  ].join("\n    ");
}
function telaHoje() {
  const lista = paraHoje(), feitas = lista.filter(i => i.feitoEm).length, total = lista.length;
  const vence = grupoVenceHoje(lista), restante = lista.filter(i => !vence.includes(i));
  const frac = total ? feitas / total : 0, d = new Date();
  const semana = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][d.getDay()];
  const nEntrada = abertos("entrada").length, ultima = (PV.cfg.revisao && PV.cfg.revisao.ultima) || 0;
  const congest = congestionamento(agora());
  const em = secoesDoHoje(agora()), rotina = rotinaDoDia(diaDeAgora(agora()));
  const pedeRevisao = PV.pronto && (PV.itens.size > 0) && (agora() - ultima > 7 * 864e5);
  return `<header class="topo"><div><div class="rotulo mono">${semana} · ${dois(d.getDate())}/${dois(d.getMonth() + 1)}</div><h1>Hoje</h1></div>
      <div class="acoes-topo"><button class="bt" data-acao="dia135">Montar o dia</button><button class="bt ceu" data-acao="torre">${ICO.torre}O que faço agora?</button></div></header>
    ${congest ? `<div class="aviso congest"><button type="button" class="abre" data-acao="congestionamento">${esc(textoDoCongestionamento(congest))}</button>${ajuda("congestionamento")}</div>` : ""}
    ${em ? faixaFimDeBloco(agora()) : ""}
    <div class="torre" role="group" aria-label="Painel">
      <button data-ir="entrada"><span class="n${nEntrada ? " alerta" : ""}">${nEntrada}</span><span class="rotulo">Entrada</span></button>
      <button data-ir="hoje"><span class="n">${total - feitas}</span><span class="rotulo">Para hoje</span></button>
      <button data-ir="acoes" data-sub="aguardando"><span class="n">${abertos("aguardando").length}</span><span class="rotulo">Aguardando</span></button>
      <button data-ir="planos"><span class="n">${planosVivos().length}</span><span class="rotulo">Em voo</span></button>
    </div>
    <div class="voo-do-dia" title="O avião anda conforme você conclui as ações de hoje"><div class="pista"></div>
      <div class="aviao" style="left:${(5 + frac * 78).toFixed(1)}%">${ICO.aviao}</div><div class="txt">${total ? `${feitas} de ${total}` : "dia livre"}</div></div>
    ${blocoNaoConfirmados()}
    ${blocoDaVez()}
    ${blocoAjustesDoCelular()}
    ${blocoTimer()}
    ${pedeRevisao ? `<div class="aviso"><span>Faz mais de uma semana desde a última revisão semanal.</span><span style="display:flex;gap:6px;align-items:center">${ajuda("revisao")}<button class="bt" data-acao="revisao">Fazer agora</button></span></div>` : ""}
    ${rotina ? `<p class="rotina-hoje">Rotina: ${esc(rotina.nome)}</p>` : ""}
    ${fileiraQuem(lista)}${vazioDoQuem(lista)}
    ${em ? corpoEmBlocos(em) : `${filtroQuem(vence).length ? secao("Vence hoje", "vencehoje", fichas(filtroQuem(vence))) : ""}
    ${secao("Para hoje", "hoje", (filtroQuem(restante).length ? fichas(filtroQuem(restante)) : (vence.length || restante.length) ? "" : vazio("Nada marcado para hoje", "Toque na estrela de uma ação, use “Montar o dia” ou escreva aqui embaixo.")) + rapido("hoje", "Algo para fazer hoje…"))}`}
    ${blocoAgenda()}`;
}

/* ---------- Caixa de entrada ---------- */
function telaEntrada() {
  const lista = abertos("entrada");
  return `<header class="topo"><div><div class="rotulo">${plural(lista.length, "item esperando decisão", "itens esperando decisão")}</div><h1>Caixa de entrada ${ajuda("entrada")}</h1></div>
      <div class="acoes-topo">${lista.length ? `<button class="bt forte" data-acao="triar">Fazer a triagem ${ICO.seta}</button>` : ""}${ajuda("triagem")}</div></header>
    ${rapido("entrada", "Tirar da cabeça: escreva e Enter…", "Guardar")}
    ${dicaDeVoz()}
    ${lista.length ? fichas(lista, "triar") : vazio("Pista livre", "Nada esperando decisão. Use o + para capturar o que aparecer.")}`;
}

/* ---------- Acoes ---------- */
function telaAcoes() {
  const subs = [["todas", "Todas"], ["proximas", "Próximas"], ["aguardando", "Aguardando"], ["comia", "Com IA"], ["agendadas", "Com data"], ["umdia", "Um dia"], ["matriz", "Matriz"]];
  let corpo = "";
  if (T.sub === "proximas" || T.sub === "todas") {
    const emTodas = T.sub === "todas", MODOS = { umdia: "simples" };
    const todas = emTodas ? LISTAS_DE_TODAS.flatMap(([l]) => abertos(l)) : abertos("proximas"), f = filtrosDeT(), ligados = filtrosLigados(f), lista = todas.filter(i => passaNosFiltros(i, f));
    const barra = `<div class="trilho lugares"><button class="bt${ligados.length ? " forte" : ""}" data-acao="filtrar">${ligados.length ? "Filtrar · " + ligados.length : "Filtrar"}</button>${ajuda("filtros")}</div>`;
    const ligadas = !ligados.length ? "" : `<div class="trilho lugares">${ligados.map(([g, t]) => `<button class="pilula" data-acao="filtro-tirar" data-g="${g}" aria-pressed="true">${esc(t)} ✕</button>`).join("")}<span class="mono">${lista.length} de ${todas.length}</span></div>`;
    const feitasHoje = emTodas ? [] : itensDe("proximas").filter(i => i.feitoEm && passaNosFiltros(i, f));
    const vaziaPorFiltro = ligados.length && todas.length && !lista.length;
    const aviso = vaziaPorFiltro ? vazio("Nada por aqui", `Nenhuma ação com esses filtros.<br><br><button class="bt" data-acao="filtro-limpar">Limpar filtros</button>`) : vazio("Nada por aqui", "Faça a triagem da caixa de entrada ou crie uma ação pelo +.");
    if (emTodas) {
      const secoes = LISTAS_DE_TODAS.map(([l, nome]) => { const d = lista.filter(i => i.lista === l); return d.length ? `<div class="rotulo" style="margin-top:8px">${nome} (${d.length})</div>${fichas(d, MODOS[l])}` : ""; }).join("");
      corpo = secao("Todas as ações", "todas", barra + ligadas + (lista.length ? secoes : aviso));
    } else corpo = secao("Próximas ações", "proximas", barra + ligadas + (lista.length ? fichas(lista) : aviso) +
      rapido("proximas", "Nova próxima ação…") + (feitasHoje.length ? `<div class="rotulo" style="margin-top:8px">Concluídas hoje</div>${fichas(feitasHoje)}` : ""));
  } else if (T.sub === "aguardando") {
    const lista = abertos("aguardando");
    corpo = secao("Aguardando", "aguardando", (lista.length ? fichas(lista) : vazio("Ninguém te deve nada", "O que você delegar ou pedir aparece aqui.")) + rapido("aguardando", "Estou esperando… (de quem?)"));
  } else if (T.sub === "comia") {
    corpo = telaComIA();
  } else if (T.sub === "agendadas") {
    const lista = agendados();
    corpo = secao("Com data", "agendadas", lista.length ? fichas(lista) : vazio("Sem compromissos", "Crie um lembrete pelo + para ele aparecer aqui."));
  } else if (T.sub === "umdia") {
    const lista = abertos("umdia");
    corpo = secao("Um dia, talvez", "umdia", (lista.length ? fichas(lista, "simples") : vazio("Lista vazia", "Guarde aqui as vontades que ainda não têm hora.")) + rapido("umdia", "Um dia eu quero…"));
  } else {
    /* O quadrante vem das milhas e do prazo (fila.js); dentro dele, a ordem dos pontos. Arrastar e o arrastar.js. */
    const agoraMs = agora(), por = { q1: [], q2: [], q3: [], q4: [] };
    for (const i of ordenarPorPontos(abertos("proximas"), agoraMs)) por[quadranteDe(i, agoraMs)].push(i);
    const quad = (q, titulo, dica) => `<div class="quad ${q}" data-solta="${q}"><h3>${titulo}</h3><span class="apagado" style="font-size:.82rem">${dica}</span>${por[q].map(i => `<button class="linha" data-acao="editar" data-id="${esc(i.id)}" data-arrasta="${esc(i.id)}">${esc(i.titulo)}</button>`).join("") || '<span class="apagado" style="font-size:.85rem">—</span>'}</div>`;
    corpo = secao("Urgente × importante", "matriz", `<div class="matriz">${quad("q1", "Faça já", "urgente e importante")}${quad("q2", "Agende", "importante, sem pressa")}${quad("q3", "Delegue", "urgente, pouco importante")}${quad("q4", "Corte", "nem um nem outro")}</div><p class="sub">Arraste uma ação para outro quadrante para mudar as milhas ou o prazo. Toque para abrir a ficha.</p>`);
  }
  return `<header class="topo"><h1>Ações</h1></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-sub="${s}" aria-selected="${T.sub === s}">${n}</button>`).join("")}</div>${corpo}`;
}

/* ---------- Arquivo ---------- */
function telaArquivo() {
  const subs = [["referencia", "Anotações"], ["feito", "Concluídos"], ["lixo", "Lixo"], ["registro", "Registro"]];
  const sub = T.arquivoSub, ehAnot = sub === "referencia", ehRegistro = sub === "registro";
  const fonte = ehAnot ? itensDe("referencia") : ehRegistro ? [] : PV.arquivo.filter(i => i.lista === sub).sort((a, b) => (b.feitoEm || b.mudado) - (a.feitoEm || a.mudado));
  const termo = T.busca.trim().toLowerCase();
  const lista = termo ? fonte.filter(i => (i.titulo + " " + (i.nota || "")).toLowerCase().includes(termo)) : fonte;
  const linha = i => `<div class="ficha"><span class="caixa" style="color:var(--tinta-2)">${sub === "feito" ? ICO.check : ICO.lixo}</span>
    <button class="corpo" data-acao="editar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}${i.feitoEm ? `<span class="etq ver">feito ${new Date(i.feitoEm).toLocaleDateString("pt-BR")}</span>` : ""}</span></button>
    <span class="lado"><button data-acao="restaurar" data-id="${i.id}" title="Devolver para as próximas ações" aria-label="Restaurar">${ICO.voltar}</button></span></div>`;
  const chaveAjuda = { referencia: "referencia", feito: "concluidos", lixo: "concluidos", registro: "registro" }[sub] || "concluidos";
  const corpo = ehRegistro ? telaRegistro()
    : ehAnot ? `<div><button class="bt forte" data-acao="anot-nova">+ Anotação</button></div>${telaAnotacoes(lista, !!termo)}`
    : `<div class="fichas" id="arquivo-lista">${lista.length ? lista.map(linha).join("") : vazio("Nada aqui", termo ? "Nenhum item com esse texto." : "Ainda não há itens nesta parte do arquivo.")}</div>`;
  const temExemplo = [...PV.itens.values()].some(i => i.exemplo) || [...PV.planos.values()].some(p => p.exemplo);
  return `<header class="topo"><div><h1>Arquivo</h1><p class="sub">O que você guardou e o que já fez.</p></div></header>
    <input type="search" id="busca" placeholder="Procurar no arquivo…" aria-label="Procurar no arquivo" value="${esc(T.busca)}">
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-asub="${s}" aria-selected="${sub === s}">${n}</button>`).join("")}${ajuda(chaveAjuda)}</div>
    ${corpo}
    ${sub === "lixo" && fonte.length ? '<div><button class="bt perigo" data-acao="esvaziar-lixo">Esvaziar o lixo</button></div>' : ""}
    ${temExemplo ? '<div class="aviso"><span>Os itens marcados “Exemplo” são só para você ver como funciona.</span><button class="bt" data-acao="limpar-exemplos">Apagar os exemplos</button></div>' : ""}
    ${blocoItensSemPlano()}
    ${secao("Rotina", "revisao", `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt" data-acao="revisao">Fazer a revisão semanal</button></div>${PV.cfg.revisao && PV.cfg.revisao.ultima ? `<p class="sub">Última revisão: ${new Date(PV.cfg.revisao.ultima).toLocaleDateString("pt-BR")} · sequência de ${plural(PV.cfg.revisao.sequencia || 1, "semana", "semanas")}.</p>` : ""}`)}
    ${secao("Avisos", "tipoaviso", '<p class="sub">Como os lembretes insistem até você responder.</p><div><button class="bt" data-acao="av-tipos">Tipos de aviso</button></div>')}
    ${blocoPrograma()}
    ${PV.email ? secao("Conta", "", `<p class="sub">Você entrou como <b>${esc(PV.email)}</b>.</p><div><button class="bt" data-acao="sair">Sair deste aparelho</button></div>`) : ""}
    ${PV.local ? '<p class="sub">Modo local: os dados estão só neste navegador. Aberto pelo Claude, eles ficam na sua conta e aparecem no PC e no celular.</p>' : ""}`;
}

function abas() {
  const n = abertos("entrada").length;
  const aba = (r, nome, ico, conta) => `<button data-ir="${r}" aria-current="${T.rota === r ? "page" : "false"}">${ico}<span>${nome}</span>${conta ? `<span class="conta">${conta}</span>` : ""}</button>`;
  return `<div class="marca">PLANO<br>DE VOO</div>${aba("hoje", "Hoje", ICO.hoje)}${aba("entrada", "Entrada", ICO.entrada, n)}${aba("acoes", "Ações", ICO.acoes)}${aba("planos", "Planos", ICO.planos)}${aba("arquivo", "Arquivo", ICO.arquivo)}`;
}
function telaAtual() {
  if (PV.precisaEntrar) return telaEntrar();
  if (!PV.pronto) return `<header class="topo"><h1>Plano de Voo</h1></header>${PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : vazio("Preparando a cabine", "Buscando seus dados…")}`;
  const tela = { hoje: telaHoje, entrada: telaEntrada, acoes: telaAcoes, planos: telaPlanos, arquivo: telaArquivo }[T.rota] || telaHoje;
  const fila = PV.pendentes ? `<div class="aviso"><span>${plural(PV.pendentes, "mudança esperando", "mudanças esperando")} a internet voltar. Nada se perde.</span>${ajuda("fila")}</div>` : "";
  return (PV.erro ? `<div class="aviso">${esc(PV.erro)}</div>` : "") + fila + tela();
}

"use strict";
/* As telas e folhas dos planos de voo. As regras moram em planos.js; aqui so se desenha, se grava e
   se responde aos toques. Todo texto do usuario passa por esc().

   Uma folha pode ficar aberta enquanto outro aparelho muda os dados: antes de gravar, busca-se o item
   ou o plano de novo. E, logo depois de os botoes mudarem de lugar, os toques nao contam
   (toqueRepetido, em telas-avisos.js): o segundo toque de um toque duplo valeria para outra coisa. */

const botoesMudaram = () => { botoesMudaramEm = agora(); };

/* ---------- passo -> tarefa ---------- */
/* voltar: o que abrir quando esta folha fechar (por exemplo, a folha da vez da escala). */
function abrirVirarTarefa(id, { voltar } = {}) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "passo" || it.feitoEm) { brinde(PASSO_MUDOU); return voltar ? voltar() : desenhar(); }
  botoesMudaram();
  const escolha = (modo, ico, titulo, sub) => `<button class="escolha" data-acao="vt" data-modo="${modo}">${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    VT: { id, alarme: "lembrete" },
    aoFechar: voltar,
    desenhar() {
      return cabecalho("Virar tarefa", "virartarefa") + `<p style="overflow-wrap:anywhere"><b>${esc((PV.itens.get(id) || it).titulo)}</b></p>
        <div class="escolhas">${escolha("sem", ICO.acoes, "Sem data", "Vai para Próximas ações")}${escolha("hoje", ICO.hoje, "Para hoje", "Entra em Hoje, sem tocar")}</div>
        <form data-form="vt-data" autocomplete="off" style="display:flex;flex-direction:column;gap:10px">
          <div class="linha2"><label class="campo"><span class="rotulo">Dia</span><input type="date" id="vt-dia" min="${diaISO()}"></label>
            <label class="campo"><span class="rotulo">Hora (opcional)</span><input type="time" id="vt-hora"></label></div>
          <p class="sub">Só o dia: entra em Hoje nessa data, sem tocar. Com hora, toca.</p>
          ${caixaTipo("vt", this.VT.alarme, true)}
          <div class="rodape"><button class="bt forte" type="submit">Virar tarefa com data</button></div></form>`;
    },
  });
}
function fazerVirarTarefa(id, escolha) {
  const it = PV.itens.get(id), erro = virarTarefa(it, escolha);
  if (erro) { brinde(erro); return false; }
  Banco.item(it);
  brinde(it.quando ? `Virou lembrete: toca ${quandoCurto(it.quando)}.` : it.dia ? `Virou tarefa para ${dataCurta(it.dia)}. Não toca.`
    : it.hoje ? "Virou tarefa e entrou em Hoje." : "Virou tarefa, sem data.", () => {
    const x = acharItem(id);
    if (!x || x.lista !== "proximas" || x.feitoEm) return brinde("Esta tarefa já mudou. Nada foi desfeito.");
    voltarAPasso(x);
    Banco.item(x);
  });
  return true;
}
/* Um erro de data mantem a folha aberta; se o passo mudou em outro lugar, ela fecha. */
function escolherVirarTarefa(escolha) {
  const VT = folhaAtual && folhaAtual.VT;
  if (!VT || toqueRepetido()) return;
  const it = PV.itens.get(VT.id), mudou = !it || it.lista !== "passo" || it.feitoEm;
  if (!fazerVirarTarefa(VT.id, escolha) && !mudou) return;
  botoesMudaram();
  fecharFolha();
}

/* ---------- planos que chegam em outro ---------- */
/* Muda um plano a partir da versao mais nova: a copia do assistente, se for ele que esta aberto. */
function mudarPlano(id, fn) {
  const W = assistenteAberto();
  if (W && !W.saiu && W.p.id === id) {
    lerCamposDoAssistente(W);
    fn(W.p);
    gravarAssistente(W);
    redesenharFolha("#nenhum");
    return true;
  }
  const atual = PV.planos.get(id);
  if (!atual) { brinde("Este plano não existe mais."); return false; }
  const p = copia(atual);
  fn(p);
  Banco.plano(p);
  desenhar();
  if (W && !W.saiu) { lerCamposDoAssistente(W); redesenharFolha("#nenhum"); }  // o assistente mostra os planos que chegam
  return true;
}
const diaMes = iso => { const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}${Number(a) !== new Date().getFullYear() ? "/" + a.slice(2) : ""}`; };
const textoDaEstimativa = data => `estimativa ${diaMes(data)}${data < diaISO() ? ", já passou" : ""}`;
const situacaoDoPlano = p => (p.estado === "pousou" ? "pousou" : p.estado === "rascunho" ? `rascunho, ${plural(p.escalas.length, "escala", "escalas")}` : `em voo, ${Math.round(progressoDoPlano(p) * 100)}% do caminho`);
/* A linha de um plano que chega. Com paiId, mostra tambem o botao de desligar. */
function linhaDoVoo(q, paiId, escalaId) {
  return `<div class="voo ${q.estado === "pousou" ? "pousou" : q.estado === "rascunho" ? "rascunho" : ""}">${ICO.planos}<button type="button" class="abrir" data-acao="voo-abrir" data-id="${esc(q.id)}"><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></button>${
    paiId ? `<button type="button" class="bt leve" data-acao="voo-desligar" data-id="${esc(q.id)}" data-de="${esc(paiId)}" data-escala="${esc(escalaId || "")}">Desligar</button>` : ""}</div>`;
}
function criarVoo(planoId, escalaId, nome) {
  const pai = PV.planos.get(planoId);
  /* a rota do pai vai junto, ate o "" de Sem rota: sem ela, o rumo copiado poria o filho em outra rota */
  const q = comoRascunho(novoPlano(Object.assign({ estado: "rascunho", destino: nome }, pai && pai.rota != null ? { rota: pai.rota } : {}, pai && pai.rumo ? { rumo: pai.rumo } : {}, { chega: [{ plano: planoId, escala: escalaId || null }] })));
  Banco.plano(q);
  return q;
}
const ligadoEm = (q, planoId, escalaId) => ondeChega(q).some(o => o.plano.id === planoId && (o.escala ? o.escala.id : null) === (escalaId || null));
const planosParaLigar = (planoId, escalaId) => [...PV.planos.values()]
  .filter(q => q.estado !== "pousou" && !q.final && !formariaCirculo(q.id, planoId) && !ligadoEm(q, planoId, escalaId))
  .sort((a, b) => a.destino.localeCompare(b.destino, "pt-BR"));
/* Confere tudo de novo na hora: os dados podem ter mudado com a folha aberta. */
function ligarPlano(id, planoId, escalaId) {
  const q = PV.planos.get(id), pai = PV.planos.get(planoId);
  const erro = !q || !pai || q.estado === "pousou" ? "Este plano já pousou ou não existe mais."
    : q.final ? "Um destino final não chega em outro plano."
    : escalaId && !escalaValida(pai, escalaId) ? "Esta escala não existe mais."
    : formariaCirculo(id, planoId) ? "Esta ligação formaria um círculo." : "";
  if (erro) { brinde(erro); return false; }
  if (ligadoEm(q, planoId, escalaId)) return true;
  return mudarPlano(id, p => { p.chega = chegadas(p).concat({ plano: planoId, escala: escalaId || null }); });
}
function desligarPlano(id, planoId, escalaId) {
  const pai = PV.planos.get(planoId), q = PV.planos.get(id);
  if (!pai || !q || !ligadoEm(q, planoId, escalaId)) return desenhar();
  mudarPlano(id, p => { p.chega = chegadas(p).filter(c => c.plano !== planoId || escalaValida(pai, c.escala) !== (escalaId || null)); });
  brinde("Ligação desfeita. O plano continua existindo.", () => ligarPlano(id, planoId, escalaId));
}
/* Rascunho continua no assistente (dentro do que estiver aberto); os outros abrem na tela deles. */
function abrirPlano(id) {
  const p = PV.planos.get(id), W = assistenteAberto();
  if (!p) { brinde("Este plano não existe mais."); return desenhar(); }
  if (p.estado === "rascunho") {
    if (!W) return abrirAssistente({ planoId: id, tela: T.rota === "planos" ? T.planoAberto : null });
    guardarAssistente({ criar: true });
    const volta = [...W.volta, W.p.id], k = volta.indexOf(id);
    W.saiu = true;
    return abrirAssistente({ planoId: id, volta: k < 0 ? volta : volta.slice(0, k), tela: W.tela });
  }
  if (folhaAtual) fecharFolha();
  T.planoAberto = id;
  T.ordenar = null;
  navegarParaPlano();
}
/* ---------- mudar a ordem: setas no lugar da estrela, so enquanto o modo esta ligado ---------- */
/* Tambem se arrasta (arrastar.js), mas so dentro da propria lista: a zona de soltar e a da escala. */
const ordenando = p => T.ordenar === p.id;
const zonaDaOrdem = (planoId, escalaId) => `ordem:${planoId}:${escalaId || ""}`;
function fichasComSetas(lista, zona) {
  const seta = (i, dir, rotulo, ico, ponta) => `<button class="bt leve" data-acao="ordem-mover" data-id="${esc(i.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(i.titulo)}”" title="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="fichas" data-solta="${esc(zona)}">${lista.map((i, k) => `<div class="ordenar" data-arrasta="${esc(i.id)}">${ficha(i, "simples")}<span class="setas">${seta(i, -1, "Subir", "↑", k === 0)}${seta(i, 1, "Descer", "↓", k === lista.length - 1)}</span></div>`).join("")}</div>`;
}
const listaDoPlano = (p, lista, escalaId) => (ordenando(p) ? fichasComSetas(lista, zonaDaOrdem(p.id, escalaId)) : fichas(lista));
function botaoMudarOrdem(p) {
  const listas = [...p.escalas.map(e => acoesDoPlano(p.id, e.id)), acoesDoPlano(p.id, null)];
  if (!listas.some(l => l.length >= 2)) return "";
  return `<span style="display:flex;align-items:center;gap:6px"><button class="bt leve" data-acao="mudar-ordem" aria-pressed="${ordenando(p)}">${ordenando(p) ? "Pronto" : "Mudar ordem"}</button>${ajuda("mudarordem")}</span>`;
}
function moverNaOrdem(id, dir) {
  if (toqueRepetido()) return;
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano);
  if (!p) return;
  const nova = ordemAoMover(acoesDoPlano(p.id, escalaValida(p, it.escala)), id, dir);
  if (nova === null) return;
  it.ordem = nova;
  Banco.item(it);
  botoesMudaram();
  desenhar();
}
/* Soltou um item arrastado: so na propria lista (a escala nao muda por aqui) e so o item movido e gravado. */
function soltarNaOrdem(zona, id, antesDeId) {
  const it = PV.itens.get(id), p = it && PV.planos.get(it.plano), escala = p ? escalaValida(p, it.escala) : null;
  if (!p || zona !== zonaDaOrdem(p.id, escala)) return desenhar();
  const nova = ordemAoSoltar(acoesDoPlano(p.id, escala), id, antesDeId);
  if (nova === null) return;
  const x = copia(it);
  x.ordem = nova;
  Banco.item(x);
  botoesMudaram();
  desenhar();
}
/* Folha "Outro plano antes": cria um plano que chega naquele ponto ou liga um que ja existe.
   volta e tela: para o assistente do plano novo. voltar: o que abrir depois de ligar ou desistir. */
function abrirOutroPlano(planoId, escalaId, { volta = [], tela = null, voltar } = {}) {
  botoesMudaram();
  abrirFolha({
    OP: { planoId, escalaId: escalaId || null, volta, tela },
    aoFechar: voltar,
    desenhar() {
      const pai = PV.planos.get(planoId), escala = pai && pai.escalas.find(e => e.id === escalaId);
      if (!pai) return cabecalho("Outro plano antes") + vazio("Este plano não existe mais", "Ele foi apagado em outro aparelho.");
      const outros = planosParaLigar(planoId, escalaId);
      return cabecalho("Outro plano antes", "convergencia") + `<p class="sub">Ele vai chegar em “${esc(escala ? escala.nome : pai.destino)}”.</p>
        <form data-form="op-criar" autocomplete="off" class="col"><label class="campo"><span class="rotulo">O que precisa de um plano próprio?</span><input type="text" id="op-nome" data-foco placeholder="Ex.: fornecedor escolhido"></label>
          <div class="rodape"><button class="bt forte" type="submit">Criar o plano</button></div></form>
        <div class="rotulo">Ou ligar um que já existe</div>
        ${outros.length ? `<div class="escolhas">${outros.map(q => `<button class="escolha" data-acao="op-ligar" data-id="${esc(q.id)}">${ICO.planos}<span><b>${esc(q.destino)}</b><small>${situacaoDoPlano(q)}</small></span></button>`).join("")}</div>`
          : '<p class="sub">Nenhum outro plano pode chegar aqui sem formar um círculo.</p>'}`;
    },
  });
}
/* Os passos vao para o lixo, e o item de origem volta para onde estava (no rascunho, quase sempre ele
   nem saiu de la; mas pode ter saido numa decolagem que o banco recusou).
   As tarefas ficam nas listas. A ligacao fica no plano que chega: os outros planos nao mudam. */
function apagarPlanoInteiro(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  for (const i of acoesDoPlano(id)) if (i.lista === "passo") { i.lista = "lixo"; Banco.item(i); }
  const origem = p.origem && acharItem(p.origem);
  if (origem && devolverDoPlano(origem, id)) Banco.item(origem);
  Banco.apagarPlano(id);
  if (T.planoAberto === id) T.planoAberto = null;
}

function pedirParaApagarPlano(id) {
  const p = PV.planos.get(id);
  if (!p) return;
  const passos = acoesDoPlano(id).filter(i => i.lista === "passo").length, chegam = planosQueChegam(id).length;
  const origem = p.origem && acharItem(p.origem);
  confirmar(["Apagar este plano de voo?",
    passos ? `${plural(passos, "passo vai", "passos vão")} para o Lixo.` : "",
    "As tarefas continuam nas suas listas.",
    origem && origem.plano === id && origem.antes ? `“${origem.titulo}” volta para onde estava.` : "",
    chegam ? `${plural(chegam, "plano que chega aqui continua, separado", "planos que chegam aqui continuam, separados")}.` : "",
  ].filter(Boolean).join(" "), "Apagar plano", () => { apagarPlanoInteiro(id); desenhar(); brinde("Plano apagado."); });
}

/* ---------- a tela do plano ---------- */
/* Nomes de planos numa frase, SEM esc(): quem mostra na tela escapa. */
function nomesDosPlanos(lista) {
  const nomes = lista.slice(0, 3).map(q => `“${q.destino}”`);
  if (lista.length > 3) nomes.push(`mais ${lista.length - 3}`);
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0] || "";
}
function textoDoQueFalta({ planos, abertos: n, vazio: semNada }) {
  return [semNada ? "Este plano está vazio." : "", planos.length ? `${nomesDosPlanos(planos)} ainda não ${planos.length > 1 ? "pousaram" : "pousou"}.` : "",
    n ? `${plural(n, "passo ou tarefa continua aberto", "passos ou tarefas continuam abertos")}.` : ""].filter(Boolean).join(" ");
}
function blocoOndeChega(p) {
  const onde = ondeChega(p), circulo = onde.filter(o => alcanca(o.plano.id, p.id));
  return onde.map(o => `<button class="bt leve voltar" data-acao="voo-abrir" data-id="${esc(o.plano.id)}">${ICO.voltar}Chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, de “${esc(o.plano.destino)}”` : ""}</button>`).join("")
    + (circulo.length ? `<div class="aviso"><span><b>Ligação em círculo.</b> Este plano espera por um que espera por ele. Desligue uma das ligações. ${ajuda("convergencia")}</span>${
      circulo.map(o => `<button class="bt" data-acao="voo-desligar" data-id="${esc(p.id)}" data-de="${esc(o.plano.id)}" data-escala="${esc(o.escala ? o.escala.id : "")}">Desligar de “${esc(o.plano.destino)}”</button>`).join("")}</div>` : "");
}
const NOME_DA_LISTA = { entrada: "na Caixa de entrada", proximas: "em Próximas ações", aguardando: "em Aguardando", umdia: "em Um dia", referencia: "em Anotações", passo: "passo de um plano", origem: "guardado aqui", feito: "concluído" };
function blocoDeOndeVeio(p) {
  if (!p.origem) return "";
  const it = acharItem(p.origem);
  if (!it || it.lista === "lixo") return secao("De onde veio", "deondeveio", '<p class="sub">O item original foi apagado ou está no Lixo.</p>');
  return secao("De onde veio", "deondeveio", `<div class="origem"><button class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span>
    <span class="meta"><span class="etq">${NOME_DA_LISTA[it.lista] || esc(it.lista)}</span>${etiquetas(Object.assign({}, it, { plano: null, nota: "", fotos: [] }))}</span></button>
    ${it.nota ? `<p class="nota">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${(it.fotos || []).length ? `<div class="fotos">${it.fotos.map((f, k) => `<div class="foto">${fotoQueAbre(f, k)}</div>`).join("")}</div>` : ""}</div>`);
}
const textoEsperando = l => (l.length ? `<p class="sub">Esperando ${esc(nomesDosPlanos(l))}.</p>` : "");
const botaoOutroPlano = (escalaId, rotulo) => `<div><button class="bt leve" data-acao="outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}${rotulo}</button></div>`;
function cartaoDaEscala(p, e, numero) {
  const acoes = acoesDoPlano(p.id, e.id), daVez = p.estado === "em_voo" && trechoDaVez(p) === e;
  return `<div class="escala${e.feita ? " feita" : ""}" id="escala-${esc(e.id)}"><header><button class="num" data-acao="escala-feita" data-plano="${esc(p.id)}" data-id="${esc(e.id)}" title="${e.feita ? "Reabrir esta escala" : "Marcar escala como concluída"}" aria-label="Concluir ou reabrir a escala ${numero}">${e.feita ? "✓" : numero}</button>
      <div><div class="nome">${esc(e.nome)}</div><button class="est" data-acao="escala-editar" data-id="${esc(e.id)}" data-plano="${esc(p.id)}">${e.data ? esc(textoDaEstimativa(e.data)) : "pôr estimativa (opcional)"}</button></div>
      <span class="lado" style="display:flex"><button class="bt leve" data-acao="escala-editar" data-id="${esc(e.id)}" data-plano="${esc(p.id)}" aria-label="Editar a escala" title="Editar a escala">${ICO.lapis}</button><button class="bt leve" data-acao="escala-apagar" data-plano="${esc(p.id)}" data-id="${esc(e.id)}" aria-label="Apagar escala" title="Apagar escala">${ICO.lixo}</button></span></header>
    <div class="dentro">${planosQueChegam(p.id, e.id).map(q => linhaDoVoo(q, p.id, e.id)).join("")}${daVez ? textoEsperando(planosEsperados(p)) : ""}
      ${acoes.length ? listaDoPlano(p, acoes, e.id) : '<span class="apagado" style="font-size:.9rem">Nenhum passo nesta escala ainda.</span>'}
      <form class="rapido" data-form="passo-escala" data-escala="${esc(e.id)}" autocomplete="off"><input type="text" name="t" id="passo-${esc(e.id)}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala"><button class="bt" type="submit">Adicionar</button></form>
      ${botaoOutroPlano(e.id, "Outro plano antes")}</div></div>`;
}
function telaPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length, prox = trechoDaVez(p), voando = p.estado === "em_voo";
  const pct = Math.round(progressoDoPlano(p) * 100), milhas = milhasVoadas(p), passou = voando && p.data && p.data < diaISO();
  const soltos = acoesDoPlano(p.id, null), noDestino = planosQueChegam(p.id, null);
  /* o destino final so convida a pousar quando algum voo chega nele e todos ja pousaram */
  const podePousar = voando && !prox && (!p.final || (planosQueChegam(p.id).length > 0 && planosEsperados(p).length === 0));
  const temp = p.tempestades.map(s => {
    const e = p.escalas.find(x => x.id === s.escala);
    return `<div class="tempestade${s.resolvida ? " passou" : ""}"><div class="ico">${s.resolvida ? ICO.sol : ICO.nuvem}</div>
      <div class="txt"><b>${esc(s.nome)}</b>${e ? `<small>antes de: ${esc(e.nome)}</small>` : ""}${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</div>
      <span class="lado" style="display:flex"><button class="bt leve" data-acao="tempestade-passou" data-id="${esc(s.id)}">${s.resolvida ? "Voltou" : "Passou"}</button><button class="bt leve" data-acao="tempestade-apagar" data-id="${esc(s.id)}" aria-label="Apagar">${ICO.lixo}</button></span></div>`;
  }).join("");
  const diario = (p.diario || []).slice().reverse().map(d => `<li><span class="mono apagado" style="font-size:.78rem">${new Date(d.t).toLocaleDateString("pt-BR")}</span><br>${esc(d.texto).replace(/\n/g, "<br>")}</li>`).join("");
  return `<header class="topo"><div style="min-width:0"><button class="bt leve" data-acao="fechar-plano">${ICO.voltar}Planos</button>
      <h1 style="overflow-wrap:anywhere">${esc(p.destino)}</h1>${p.porque ? `<p class="sub">Porque: ${esc(p.porque)}</p>` : ""}${blocoOndeChega(p)}</div>
      <div class="acoes-topo"><button class="bt" data-acao="editar-plano">${ICO.lapis}Editar</button>${Cap.amostra ? `<button class="bt ceu" data-acao="copiloto">Copiloto</button>${ajuda("copiloto")}` : ""}</div></header>
    ${blocoDeOndeVeio(p)}
    <div class="mapa"><div class="ceu"><canvas id="mapa" aria-label="Mapa do plano de voo: ${pct}% do caminho, ${feitas} de ${n} escalas"></canvas></div>
      <div class="placa">${p.estado === "pousou" ? "POUSO CONFIRMADO" : `${pct}% DO CAMINHO${milhas > 0 ? ` · ${milhas} MILHAS VOADAS` : ""}${passou ? " · ESTIMATIVA PASSOU" : ""}`}<br>${prox ? "PRÓXIMA ESCALA: " + esc(prox.nome.toUpperCase().slice(0, 34)) : n ? "TODAS AS ESCALAS FEITAS" : "SEM ESCALAS"}${p.data ? "<br>POUSO ESTIMADO: " + esc(diaMes(p.data)) : ""}${milhas > 0 && p.estado !== "pousou" ? " " + ajuda("milhasvoadas") : ""}</div></div>
    ${podePousar ? `<div class="aviso"><span>${n ? "Todas as escalas concluídas. Pista liberada." : "Nenhuma escala por concluir. Dá para pousar quando quiser."}</span><button class="bt forte" data-acao="pousar" data-id="${esc(p.id)}">Pousar</button></div>` : ""}
    ${secao("Escalas", "escalas", `<div class="fichas">${p.escalas.map((e, k) => cartaoDaEscala(p, e, k + 1)).join("") || vazio("Sem escalas", "Adicione a primeira etapa abaixo. Um plano também pode ser feito só de outros planos.")}</div>` + rapido("escala", "Nova escala (etapa)…"), botaoMudarOrdem(p))}
    ${secao("Antes do destino", "convergencia", `${noDestino.map(q => linhaDoVoo(q, p.id, null)).join("")}${voando && !prox ? textoEsperando(planosEsperados(p)) : ""}${botaoOutroPlano(null, "Outro plano antes do destino")}`)}
    ${soltos.length ? secao("Sem escala", "semescala", listaDoPlano(p, soltos, null)) : ""}
    ${secao("Tempestades", "tempestades", `<div class="fichas">${temp || vazio("Céu limpo", "Nenhum risco anotado. O que pode dar errado no caminho?")}</div><button class="bt" data-acao="nova-tempestade">${ICO.nuvem}Anotar um risco</button>`)}
    ${secao("Diário de bordo", "diario", `<form data-form="diario" style="display:flex;flex-direction:column;gap:6px"><textarea name="t" id="diario-t" placeholder="Decisão, link, anotação…" aria-label="Nova anotação"></textarea><div><button class="bt" type="submit">Anotar</button></div></form><ul class="diario">${diario}</ul>`)}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${p.estado === "pousou" ? '<button class="bt" data-acao="decolar-de-novo">Voltar para o ar</button>' : ""}<button class="bt perigo" data-acao="apagar-plano">${ICO.lixo}Apagar plano</button></div>`;
}

/* ---------- escalas e pouso ---------- */
function abrirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const ES = { planoId, escalaId, nome: e.nome, data: e.data || "" };  // como estava ao abrir: salva so o que ele mudar
  abrirFolha({ ES, desenhar: () => cabecalho("Editar a escala", "escalas") + `<form data-form="escala-salvar" autocomplete="off" class="col">
    <label class="campo"><span class="rotulo">Nome</span><input type="text" id="es-nome" value="${esc(ES.nome)}"></label>
    <label class="campo"><span class="rotulo">Estimativa (opcional, não toca) ${ajuda("estimativa")}</span><input type="date" id="es-data" value="${esc(ES.data)}"></label>
    <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button></div></form>` });
}
function salvarEscala() {
  const ES = folhaAtual && folhaAtual.ES;
  if (!ES) return;
  const nome = valor("#es-nome").trim(), data = valor("#es-data"), p = PV.planos.get(ES.planoId);
  fecharFolha();
  if (!p || !p.escalas.some(e => e.id === ES.escalaId)) return brinde("Esta escala não existe mais.");
  if ((!nome || nome === ES.nome) && data === ES.data) return;
  mudarPlano(ES.planoId, x => {
    const e = x.escalas.find(y => y.id === ES.escalaId);
    if (nome && nome !== ES.nome) e.nome = nome;
    if (data !== ES.data) { if (data) e.data = data; else delete e.data; }
  });
}
/* Se falta algo, pergunta. Confirmar muda so o plano: passos e tarefas ficam como estao. */
function seNadaFaltar(falta, pergunta, rotulo, fazer) {
  const texto = textoDoQueFalta(falta);
  if (texto) confirmar(`${texto} ${pergunta}`, rotulo, fazer); else fazer();
}
function concluirEscala(planoId, escalaId) {
  const p = PV.planos.get(planoId), e = p && p.escalas.find(x => x.id === escalaId);
  if (!e) { brinde("Esta escala não existe mais."); return desenhar(); }
  const marcar = feita => mudarPlano(planoId, x => { const y = x.escalas.find(z => z.id === escalaId); if (y) y.feita = feita; });
  if (e.feita) {  // reabrir: os passos dela voltam a chamar
    marcar(false);
    for (const i of passosAbertos(planoId, escalaId)) if (i.depois) { delete i.depois; Banco.item(i); }
    return desenhar();
  }
  return seNadaFaltar(faltaNaEscala(p, escalaId), "Concluir a escala mesmo assim?", "Concluir", () => {
    if (!marcar(true)) return;
    brinde(trechoDaVez(PV.planos.get(planoId)) ? "Escala concluída. O avião avançou." : "Última escala feita. Pista de pouso à vista.");
    abrirVezSePendente([planoId]);
  });
}
function pousarPlano(id) {
  const p = PV.planos.get(id);
  if (!p || p.estado !== "em_voo" || trechoDaVez(p)) return desenhar();
  return seNadaFaltar(faltaNoPlano(p), "Pousar mesmo assim?", "Pousar", () => {
    if (!mudarPlano(id, x => { x.estado = "pousou"; x.diario = (x.diario || []).concat({ t: agora(), texto: "Pouso confirmado." }); })) return;
    const onde = ondeChega(p).filter(o => o.plano.estado === "em_voo"), o = onde[0];
    const faltam = o ? planosQueChegam(o.plano.id, o.escala ? o.escala.id : null).filter(q => q.estado !== "pousou") : [];
    const nome = o && (o.escala ? o.escala.nome : o.plano.destino);
    brinde(!o ? "Pouso confirmado. Parabéns pelo voo." : faltam.length ? `Pousou. “${nome}” ainda espera ${nomesDosPlanos(faltam)}.` : `Pousou. “${nome}” não espera mais nenhum plano.`);
    abrirVezSePendente(onde.map(x => x.plano.id));
  });
}

/* ---------- chegou a vez da escala ---------- */
/* Folha "viva": so tem botoes (nenhum campo), entao se redesenha quando os dados mudam. `reabrir` e
   para onde se volta depois de Virar tarefa ou da Ficha. */
function atualizarFolhaViva() { if (folhaAtual && folhaAtual.viva) redesenharFolha("#nenhum"); }
const reabrirDepois = () => (folhaAtual && folhaAtual.viva ? folhaAtual.reabrir : undefined);
function abrirEdicaoDaqui(id) {
  const reabrir = reabrirDepois();
  abrirEdicao(id);
  if (reabrir && folhaAtual && folhaAtual.E) folhaAtual.aoFechar = reabrir;
}
const passosDaVez = p => (p && p.estado === "em_voo" ? passosAbertos(p.id, idDoTrecho(p)) : []);
function abrirVez(id) {
  botoesMudaram();
  abrirFolha({
    V: { id }, viva: true, reabrir: () => abrirVez(id),
    desenhar() {
      const p = PV.planos.get(id), passos = passosDaVez(p), e = p && trechoDaVez(p);
      if (!passos.length) return cabecalho("Chegou a vez", "vez") + vazio("Nenhum passo para decidir", "Os passos desta parte já foram decididos.") + '<div class="rodape"><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>';
      return cabecalho(`Chegou a vez de “${esc(e ? e.nome : p.destino)}”`, "vez") + `<p class="sub">Plano: ${esc(p.destino)}. Quais passos viram tarefa agora?</p>${fichas(passos)}
        <div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="vez-depois" data-id="${esc(id)}">Agora não</button><button class="bt forte" data-acao="vez-todas">Virar todas, sem data</button></div>`;
    },
  });
}
/* Abre no maximo uma, de preferencia a do plano que esta na tela. As outras ficam em Hoje. */
function abrirVezSePendente(planoIds) {
  const pendentes = planoIds.filter(id => PV.planos.has(id) && vezPendente(PV.planos.get(id)));
  if (pendentes.length) abrirVez(pendentes.includes(T.planoAberto) ? T.planoAberto : pendentes[0]);
}
function adiarPassos(planoId) {
  for (const i of passosDaVez(PV.planos.get(planoId))) if (!i.depois) { i.depois = true; Banco.item(i); }
  if (folhaAtual && folhaAtual.V) fecharFolha(); else desenhar();
  brinde("Os passos continuam no plano e aparecem na revisão semanal. Um passo novo volta a chamar.");
}
function virarTodas() {
  const V = folhaAtual && folhaAtual.V;
  if (!V) return;
  const ids = [];
  for (const i of passosDaVez(PV.planos.get(V.id))) if (!virarTarefa(i, { modo: "sem" })) { Banco.item(i); ids.push(i.id); }
  botoesMudaram();
  fecharFolha();
  if (ids.length) brinde(`${plural(ids.length, "passo virou tarefa", "passos viraram tarefas")}, sem data.`, () => {
    for (const x of ids.map(acharItem)) if (x && x.lista === "proximas" && !x.feitoEm) { voltarAPasso(x); Banco.item(x); }
  });
}
/* Em Hoje: passos esperando uma decisao e rascunhos que seguram o voo. Se so espera voos no ar, nada aparece. */
function blocoDaVez() {
  const linhas = [], rascunhos = new Set();
  for (const p of planosVivos()) {
    const v = vezPendente(p);
    if (v) {
      linhas.push(`<div class="linha-voo"><span><b>${esc(p.destino)}</b>${v.escala ? ` › ${esc(v.nome)}` : ""}<small>${plural(v.passos.length, "passo pode virar tarefa", "passos podem virar tarefa")}</small></span>
        <span class="av-botoes"><button class="bt forte" data-acao="vez-abrir" data-id="${esc(p.id)}">Escolher</button><button class="bt" data-acao="vez-depois" data-id="${esc(p.id)}">Agora não</button></span></div>`);
    }
    const e = trechoDaVez(p);
    for (const q of planosEsperados(p)) if (q.estado === "rascunho" && !rascunhos.has(q.id)) {
      rascunhos.add(q.id);
      linhas.push(`<div class="linha-voo"><span><b>Falta montar “${esc(q.destino)}”</b><small>Ele chega em “${esc(e ? e.nome : p.destino)}”${e ? `, de “${esc(p.destino)}”` : ""}</small></span>
        <span class="av-botoes"><button class="bt forte" data-acao="voo-abrir" data-id="${esc(q.id)}">Continuar</button></span></div>`);
    }
  }
  return linhas.length ? secao("Próxima escala dos voos", "vez", `<div class="fichas">${linhas.join("")}</div>`) : "";
}
/* Da revisao semanal: passos que nada mais lembraria. */
function abrirPassosParados() {
  botoesMudaram();
  abrirFolha({
    viva: true, reabrir: abrirPassosParados,
    desenhar() {
      const grupos = passosParados();
      return cabecalho("Passos parados", "parados") + (grupos.map(g => `<div class="rotulo">${esc(g.plano.destino)}</div>${fichas(g.itens)}`).join("")
        || vazio("Nenhum passo parado", "Todos os passos têm a sua vez.")) + `<p class="sub">Toque no passo para mudar de escala, jogar no lixo ou virar plano.</p>
        <div class="rodape"><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}
function blocoItensSemPlano() {
  const lista = PV.leuEm ? itensSemPlano() : [];  // sem ler o banco inteiro, o plano pode so nao ter chegado
  return lista.length ? secao("Passos sem plano", "semplano", `<p class="sub">O plano destes itens foi apagado em outro aparelho. Abra um item para escolher outro plano ou outra lista.</p>${fichas(lista)}`) : "";
}

/* ---------- listas de planos ---------- */
function cartaoPlano(p) {
  const n = p.escalas.length, feitas = p.escalas.filter(e => e.feita).length;
  return `<button class="plano-cartao" data-acao="abrir-plano" data-id="${esc(p.id)}"><div class="ceu-mini">${miniRota(p)}</div>
    <div class="dados"><div class="destino">${esc(p.destino)}</div>
    <div class="meta" style="display:flex;gap:6px;flex-wrap:wrap"><span class="etq">${feitas}/${plural(n, "escala", "escalas")}</span>${p.data ? `<span class="etq">pouso estimado ${esc(diaMes(p.data))}</span>` : ""}${p.estado === "pousou" ? '<span class="etq ver">pousou</span>' : ""}</div></div></button>`;
}
/* Os planos em voo que chegam em p, em todos os niveis, recuados. `caminho` segura os circulos. */
function linhasRecuadas(p, caminho = [p.id]) {
  return planosQueChegam(p.id).filter(q => q.estado === "em_voo" && !caminho.includes(q.id))
    .map(q => `<div class="recuo" style="--nivel:${Math.min(caminho.length, 4)}">${linhaDoVoo(q)}</div>${linhasRecuadas(q, [...caminho, q.id])}`).join("");
}
function linhaDoRascunho(p) {
  const onde = ondeChega(p).map(o => `“${o.escala ? o.escala.nome : o.plano.destino}”`).join(" e ");
  return `<div class="linha-voo rascunho"><span><b>${esc(p.destino || "Sem destino")}</b><small>${plural(p.escalas.length, "escala", "escalas")}${onde ? `. Chega em ${esc(onde)}` : ""}</small></span>
    <span class="av-botoes"><button class="bt forte" data-acao="voo-abrir" data-id="${esc(p.id)}">Continuar</button><button class="bt perigo" data-acao="rascunho-apagar" data-id="${esc(p.id)}">Apagar</button></span></div>`;
}
const TEXTO_APAGAR_RASCUNHO = "Apagar este rascunho? Os passos dele vão para o Lixo. O item de origem e os planos que chegam nele continuam.";
function listaEmVoo() {
  const porData = (a, b) => b.mudado - a.mudado, todos = planosPrincipais(), finais = todos.filter(p => p.final), principais = todos.filter(p => !p.final);
  const rascunhos = [...PV.planos.values()].filter(p => p.estado === "rascunho").sort(porData);
  const grupo = p => `<div class="grupo-plano">${cartaoPlano(p)}${linhasRecuadas(p)}</div>`;
  /* os destinos finais no topo, uma rota de cada vez (a que foi apagada vale como "Sem rota") */
  const rotaDe = p => rotaDoPlano(p), nomes = [...rotas().map(r => [r.id, r.nome]), [null, "Sem rota"]];
  const dosFinais = nomes.map(([id, nome]) => [nome, finais.filter(p => rotaDe(p) === id)]).filter(([, l]) => l.length)
    .map(([nome, l]) => `<div class="rotulo">${esc(nome)}</div><div class="cartoes">${l.map(grupo).join("")}</div>`).join("");
  return (finais.length ? secao("Destinos finais", "destinofinal", dosFinais) : "")
    + (rascunhos.length ? secao("Rascunhos", "rascunho", `<div class="fichas">${rascunhos.map(linhaDoRascunho).join("")}</div>`) : "")
    + (principais.length ? `<div class="cartoes">${principais.map(grupo).join("")}</div>`
      : finais.length ? "" : vazio("Nenhum voo no ar", "Tem um desejo que pede mais de um passo? Monte o plano de trás para frente."));
}
function telaPlanos() {
  const aberto = PV.planos.get(T.planoAberto);
  if (aberto && aberto.estado !== "rascunho") return telaPlano(aberto);
  const subs = [["voos", "Em voo"], ["hangar", "Hangar"], ["pousados", "Pousados"]];
  const pousados = [...PV.planos.values()].filter(p => p.estado === "pousou").sort((a, b) => b.mudado - a.mudado);
  const corpo = T.planosSub === "hangar" ? secao("Hangar", "hangar", telaHangar()) : T.planosSub === "voos" ? listaEmVoo()
    : pousados.length ? `<div class="cartoes">${pousados.map(cartaoPlano).join("")}</div>` : vazio("Nenhum pouso ainda", "Os planos concluídos ficam guardados aqui.");
  return `<header class="topo"><div><div class="rotulo">Do desejo ao primeiro passo</div><h1>Planos de voo ${ajuda("planos")}</h1></div>
      <div class="acoes-topo"><button class="bt" data-acao="novo-destino-final">${ICO.planos}Novo destino final</button><button class="bt forte" data-acao="novo-plano">${ICO.planos}Novo plano</button>${ajuda("tras")}</div></header>
    <div class="trilho" role="tablist">${subs.map(([s, n]) => `<button class="pilula" role="tab" data-psub="${s}" aria-selected="${T.planosSub === s}">${n}</button>`).join("")}</div>${corpo}`;
}

/* ---------- toques ---------- */
/* ---------- novo destino final ---------- */
function abrirDestinoFinal() {
  const DF = { rota: "" };
  botoesMudaram();
  abrirFolha({
    DF,
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="df-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalho("Novo destino final", "destinofinal")
        + `<label class="campo"><span class="rotulo">O que é chegar lá?</span><input type="text" id="df-destino" data-foco value="${esc(DF.destino || "")}" placeholder="Ex.: loja própria vendendo sozinha"></label>
        <label class="campo"><span class="rotulo">Por que isso importa?</span><input type="text" id="df-porque" value="${esc(DF.porque || "")}" placeholder="O motivo é o combustível"></label>
        <div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(DF.rota)) + rotas().map(r => pil(r.id, r.nome, DF.rota === r.id)).join("")}</div></div>
        <label class="campo"><span class="rotulo">Estimativa de pouso (opcional) ${ajuda("estimativa")}</span><input type="date" id="df-data" value="${esc(DF.data || "")}"></label>
        <div class="rodape"><button class="bt" data-acao="df-perguntas">Responder perguntas</button><button class="bt forte" data-acao="df-criar">Criar</button></div>`;
    },
  });
}
/* O que ele escreveu na folha passa para DF antes de qualquer redesenho. */
function lerDestinoFinal(DF) {
  DF.destino = valor("#df-destino"); DF.porque = valor("#df-porque"); DF.data = valor("#df-data");
  return DF;
}
const ACOES_PLANOS = {
  "novo-destino-final"() { if (!toqueRepetido()) abrirDestinoFinal(); },
  "df-rota"(d) { const DF = folhaAtual && folhaAtual.DF; if (!DF) return; lerDestinoFinal(DF).rota = d.v; redesenharFolha("#nenhum"); },
  "df-criar"() {
    const DF = folhaAtual && folhaAtual.DF; if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    if (!destino) return brinde("Diga qual é o destino.");
    const p = novoPlano(Object.assign({ final: true, estado: "em_voo", destino, porque: DF.porque.trim(), data: DF.data || null }, rotaPorId(DF.rota) ? { rota: DF.rota } : {}));
    Banco.plano(p);
    fecharFolha();
    abrirPlano(p.id);
  },
  "df-perguntas"() {
    const DF = folhaAtual && folhaAtual.DF; if (!DF || toqueRepetido()) return;
    lerDestinoFinal(DF);
    const destino = DF.destino.trim();
    fecharFolha();
    abrirAssistente({ final: true, destino, porque: DF.porque.trim(), rota: rotaPorId(DF.rota) ? DF.rota : "", data: DF.data || null, guardar: !!destino });
  },
  "virar-tarefa"(d) { if (!toqueRepetido()) abrirVirarTarefa(d.id, { voltar: reabrirDepois() }); },
  vt(d) { escolherVirarTarefa({ modo: d.modo }); },
  "escala-feita"(d) { if (!toqueRepetido()) concluirEscala(d.plano, d.id); },
  "escala-editar"(d) { abrirEscala(d.plano, d.id); },
  "escala-apagar"(d) {
    confirmar("Apagar esta escala? Os passos e tarefas dela vão para “Sem escala”, e os planos que chegam nela passam a chegar no destino.", "Apagar",
      () => mudarPlano(d.plano, p => { p.escalas = p.escalas.filter(e => e.id !== d.id); }));
  },
  pousar(d) { if (!toqueRepetido()) pousarPlano(d.id); },
  "outro-plano"(d) { if (!toqueRepetido() && T.planoAberto) abrirOutroPlano(T.planoAberto, d.escala || null, { tela: T.planoAberto }); },
  "vez-abrir"(d) { if (!toqueRepetido()) abrirVez(d.id); },
  "mudar-ordem"() { if (!T.planoAberto) return; T.ordenar = T.ordenar === T.planoAberto ? null : T.planoAberto; botoesMudaram(); desenhar(); },
  "ordem-mover"(d) { moverNaOrdem(d.id, Number(d.dir)); },
  "vez-depois"(d) { if (!toqueRepetido()) { botoesMudaram(); adiarPassos(d.id); } },
  "vez-todas"() { if (!toqueRepetido()) virarTodas(); },
  "passos-parados"() { abrirPassosParados(); },
  "rascunho-apagar"(d) { confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => { apagarPlanoInteiro(d.id); desenhar(); brinde("Rascunho apagado."); }); },
  "voo-abrir"(d) { if (!toqueRepetido()) abrirPlano(d.id); },
  "voo-desligar"(d) { if (!toqueRepetido()) { desligarPlano(d.id, d.de, d.escala || null); botoesMudaram(); } },
  "op-ligar"(d) {
    const OP = folhaAtual && folhaAtual.OP;
    if (!OP || toqueRepetido() || !ligarPlano(d.id, OP.planoId, OP.escalaId)) return;
    botoesMudaram();
    fecharFolha();
    brinde("Plano ligado. Ele agora chega aqui.");
  },
  /* na Ficha: primeiro salva o que ele escreveu */
  async "ficha-virar-tarefa"(d) {
    if (!(await salvarItem(d.id))) return;
    const it = PV.itens.get(d.id);
    if (it && it.lista === "passo") abrirVirarTarefa(d.id);
  },
  async "ficha-virar-plano"(d) { if (await salvarItem(d.id)) virarPlano(d.id); },
  async "ficha-abrir-plano"(d) { if (await salvarItem(d.id)) abrirPlano(d.plano); },
};
const FORMS_PLANOS = {
  "escala-salvar"() { salvarEscala(); return "folha"; },
  "passo-escala"(f) {
    const titulo = f.t.value.trim(), p = PV.planos.get(T.planoAberto);
    if (!titulo || !p) return;
    f.t.value = "";
    Banco.item(novoItem({ titulo, lista: "passo", plano: p.id, escala: f.dataset.escala }));
  },
  "op-criar"() {
    const OP = folhaAtual && folhaAtual.OP, nome = valor("#op-nome").trim();
    if (!OP || toqueRepetido()) return "folha";
    if (!nome) { brinde("Diga o que precisa de um plano próprio."); return "folha"; }
    if (!PV.planos.has(OP.planoId)) { brinde("Este plano não existe mais."); return "folha"; }
    const q = criarVoo(OP.planoId, OP.escalaId, nome);
    abrirAssistente({ planoId: q.id, volta: OP.volta, tela: OP.tela });
    return "folha";
  },
  "vt-data"() {
    const VT = folhaAtual && folhaAtual.VT;
    if (VT) escolherVirarTarefa({ modo: "data", dia: valor("#vt-dia"), hora: valor("#vt-hora"), alarme: VT.alarme });
    return "folha";
  },
};

"use strict";
/* O Hangar: tudo o que esta aberto, por rota e subcategoria. Cada rota mostra os destinos finais (com a
   arvore dos voos que chegam neles), os voos sem destino final e as tarefas soltas, por subcategoria.
   A folha da rota edita nome, peso e subcategorias; so escreve o cfg, nunca um item. */

const PESOS_DA_ROTA = [[1, "Baixo"], [2, "Normal"], [3, "Alto"]];
const LISTAS_DO_HANGAR = ["entrada", "proximas", "aguardando", "umdia"];
const recolhido = k => T.hangarFechado.has(k);

/* Os planos que chegam em p, em todos os niveis (a arvore que o mapa de rumos desenhava). */
function ramoDoVoo(p, caminho) {
  const filhos = escalaId => planosQueChegam(p.id, escalaId).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).map(q => ramoDoVoo(q, [...caminho, q.id])).join("");
  const escalas = p.escalas.map(e => {
    const acoes = acoesDoPlano(p.id, e.id), ab = acoes.filter(a => !a.feitoEm).length, dentro = filhos(e.id);
    return `<li><span class="no">${e.feita ? "✓ " : ""}${esc(e.nome)} <span class="etq">${ab ? plural(ab, "aberto", "abertos") : acoes.length ? "tudo feito" : "sem passos"}</span></span>${dentro ? `<ul>${dentro}</ul>` : ""}</li>`;
  }).join("");
  return `<li><button class="no plano" data-acao="abrir-plano" data-id="${esc(p.id)}">${ICO.planos.replace("<svg", '<svg width="16" height="16"')}${esc(p.destino)}${p.estado === "pousou" ? ' <span class="etq ver">pousou</span>' : ""}</button>
    <ul>${escalas + filhos(null) || '<li><span class="no apagado">sem escalas</span></li>'}</ul></li>`;
}
/* Passos e tarefas abertos do plano e de tudo o que chega nele. */
function abertosDoVoo(p, caminho = [p.id]) {
  return acoesDoPlano(p.id).filter(a => !a.feitoEm).length
    + planosQueChegam(p.id).filter(q => q.estado !== "rascunho" && !caminho.includes(q.id)).reduce((s, q) => s + abertosDoVoo(q, [...caminho, q.id]), 0);
}
const arvoreDe = planos => `<div class="arvore"><ul>${planos.map(p => ramoDoVoo(p, [p.id])).join("")}</ul></div>`;

/* Um no que recolhe: titulo, contagem e o corpo. `extra` fica ao lado (o botao de editar a rota). */
function noDoHangar(k, titulo, n, corpo, classe, extra) {
  const aberto = !recolhido(k);
  return `<section class="no-hangar ${classe}"><header><button class="recolher" data-acao="hangar-recolher" data-k="${esc(k)}" aria-expanded="${aberto}"><span class="seta">${aberto ? "▾" : "▸"}</span><span class="nome">${titulo}</span><span class="etq">${plural(n, "aberto", "abertos")}</span></button>${extra || ""}</header>${aberto ? `<div class="corpo-hangar">${corpo}</div>` : ""}</section>`;
}
function blocoDaRota(r) {
  const id = r ? r.id : "", chave = "r:" + (id || "sem");
  const dela = p => (rotaDoPlano(p) || "") === id;
  const principais = planosPrincipais().filter(dela);
  const finais = principais.filter(p => p.final), semFinal = principais.filter(p => !p.final);
  const soltos = LISTAS_DO_HANGAR.flatMap(abertos).filter(i => !i.plano && (rotaDoItem(i) || "") === id);
  const grupos = [...(r ? r.subs : []).map(s => [s, soltos.filter(i => { const x = subDoItem(i); return x && x.id === s.id; })]), [null, soltos.filter(i => !subDoItem(i))]];
  const secoes = [
    finais.length ? noDoHangar(chave + ":finais", "Destinos finais", finais.reduce((s, p) => s + abertosDoVoo(p), 0), arvoreDe(finais), "nivel2") : "",
    semFinal.length ? noDoHangar(chave + ":voos", "Voos sem destino final", semFinal.reduce((s, p) => s + abertosDoVoo(p), 0), arvoreDe(semFinal), "nivel2") : "",
    ...grupos.filter(([s, l]) => s || l.length).map(([s, l]) => noDoHangar(chave + ":" + (s ? "s:" + s.id : "nsub"), s ? esc(s.nome) : "Sem subcategoria", l.length, l.length ? fichas(l) : '<p class="sub">Nenhuma tarefa solta aqui.</p>', "nivel2")),
  ].join("");
  const n = [...finais, ...semFinal].reduce((s, p) => s + abertosDoVoo(p), 0) + soltos.length;
  const editar = r ? `<button class="bt" data-acao="hangar-rota" data-id="${esc(r.id)}" aria-label="Editar a rota ${esc(r.nome)}">Editar</button>` : "";
  return noDoHangar(chave, r ? esc(r.nome) : "Sem rota", n, secoes || '<p class="sub">Nada aqui ainda.</p>', "nivel1", editar);
}
function telaHangar() {
  return `<div class="rodape"><button class="bt" data-acao="grade-abrir">Grade de slots</button>
    <button class="bt" data-acao="locais-abrir">Locais</button></div>
    <form class="linha2 nova-rota" data-form="hangar-nova-rota"><input type="text" name="n" id="hg-nova" placeholder="Nome da nova rota" aria-label="Nome da nova rota"><button class="bt forte" type="submit">+ Nova rota</button></form>
    <div class="hangar">${rotas().map(blocoDaRota).join("")}${blocoDaRota(null)}</div>`;
}

/* ---------- a grade de slots ---------- */
const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const TIPOS_DE_BLOCO = [["rotina", "Rotina"], ["agenda", "Agenda"], ["tarefas", "Tarefas"]];
/* Uma data qualquer (dos proximos 7 dias) que cai no dia da semana `dow`: e por ela que gradeNormalDoDia acha o dia. */
function dataDoDiaDaSemana(dow) {
  const h = new Date(agora());
  for (let k = 0; k < 7; k++) { const d = new Date(h.getFullYear(), h.getMonth(), h.getDate() + k); if (d.getDay() === dow) return diaISO(d); }
  return diaISO(h);
}
/* Bloco na forma de gravar, e a lista por hora de inicio: e o que se compara para saber se o dia mudou. */
const blocoLimpo = b => ({ inicio: b.inicio, fim: b.fim, nome: b.nome, tipo: b.tipo, contextos: (b.contextos || []).slice() });
const gradeLimpa = lista => lista.map(blocoLimpo).sort((a, b) => minDeHora(a.inicio) - minDeHora(b.inicio));
/* O que vai para o cfg: a lista limpa, e o bloco sem nome ganha o nome do tipo. */
const gradeParaGravar = lista => gradeLimpa(lista).map(b => ({ ...b, nome: b.nome || (TIPOS_DE_BLOCO.find(([v]) => v === b.tipo) || [0, "Bloco"])[1] }));
const copiaPadrao = (G, dia) => new Set([1, 2, 3, 4, 5].filter(d => d !== dia));
const gradeEmEdicao = () => (folhaAtual && folhaAtual.G) || null;

/* A folha edita copias: G.rotina e "normal" ou o id de uma rotina com periodo; G.dias/G.antes sao a Normal, carregada
   dia a dia (a de fabrica e compartilhada); G.rotinas[id] = { nome, de, ate, dias: {0..6}, nova, antes }, com os 7 dias,
   porque a rotina grava inteira; G.ordem e a ordem das pilulas; G.apagar, as marcadas para apagar ao salvar. */
function normalEditada(G, dow) {
  /* a Normal, nunca a rotina que vale na data: gradeDoDia daria a das ferias para a quinta da semana que vem */
  if (!G.dias[dow]) { G.dias[dow] = copia(gradeNormalDoDia(dataDoDiaDaSemana(dow)) || []); G.antes[dow] = JSON.stringify(gradeLimpa(G.dias[dow])); }
  return G.dias[dow];
}
const rotinaEditada = G => (G.rotina !== "normal" && G.rotinas[G.rotina]) || null;
/* Os blocos do dia `dow` na rotina escolhida. */
function blocosDaGradeEditada(G, dow) {
  const R = rotinaEditada(G);
  return R ? R.dias[dow] : normalEditada(G, dow);
}
/* Os dias da rotina escolhida, onde o Copiar escreve. */
const diasEditados = G => (rotinaEditada(G) || G).dias;
/* A rotina com periodo como vai para o cfg["rotina.<id>"]: inteira, os 7 dias. */
const rotinaParaGravar = R => ({ nome: String(R.nome || "").trim(), de: R.de, ate: R.ate,
  dias: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), gradeParaGravar(R.dias[d] || [])])) });
function rotinaEmEdicao(r) {
  const dias = {};
  for (let d = 0; d < 7; d++) { const l = r.dias[String(d)]; dias[d] = Array.isArray(l) ? copia(l.filter(b => b && typeof b === "object")) : []; }
  const R = { nome: r.nome, de: r.de, ate: r.ate, dias, nova: false, antes: "" };
  R.antes = JSON.stringify(rotinaParaGravar(R));
  return R;
}
const nomeDaRotinaEditada = R => String(R.nome || "").trim() || "Sem nome";
const diaEMes = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
function rotuloDaRotina(G, id) {
  const R = G.rotinas[id];
  return esc(nomeDaRotinaEditada(R)) + (periodoValido(R) ? " · " + diaEMes(R.de) + "–" + diaEMes(R.ate) : "") + (G.apagar.has(id) ? " (apagar ao salvar)" : "");
}
/* A fileira Rotina: Normal, cada rotina com o periodo curto e + Nova rotina. */
const fileiraDasRotinas = G => `<div class="campo"><span class="rotulo">Rotina ${ajuda("rotinas")}</span><div class="trilho" role="tablist">
    <button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="normal" aria-selected="${G.rotina === "normal"}">Normal</button>${G.ordem.map(id => `<button type="button" class="pilula" role="tab" data-acao="grade-rotina" data-r="${esc(id)}" aria-selected="${G.rotina === id}">${rotuloDaRotina(G, id)}</button>`).join("")}
    <button type="button" class="pilula" data-acao="grade-rotina-nova">+ Nova rotina</button></div></div>`;
/* Nome, De e Ate da rotina escolhida, o aviso de cruzamento e Apagar; marcada, so o aviso e Manter. */
function camposDaRotina(G, R) {
  if (G.apagar.has(G.rotina)) return `<p class="sub">“${esc(nomeDaRotinaEditada(R))}” será apagada quando você tocar em Salvar.</p>
    <div class="rodape"><button type="button" class="bt" data-acao="grade-rotina-manter">Manter</button></div>`;
  const vivas = G.ordem.filter(id => !G.apagar.has(id)).map(id => Object.assign({ id }, G.rotinas[id]));
  const avisos = cruzamentos(Object.assign({ id: G.rotina }, R), vivas)
    .map(c => `<p class="sub aviso-rotina">Cruza com “${esc(nomeDaRotinaEditada(c.outra))}”: no trecho em comum vale “${esc(nomeDaRotinaEditada(c.vence))}”.</p>`).join("");
  return `<label class="campo"><span class="rotulo">Nome</span><input type="text" id="gr-rot-nome" value="${esc(R.nome)}"></label>
    <div class="linha2"><label class="campo"><span class="rotulo">De</span><input type="date" id="gr-rot-de" value="${esc(R.de)}"></label><label class="campo"><span class="rotulo">Até</span><input type="date" id="gr-rot-ate" value="${esc(R.ate)}"></label></div>
    ${avisos}<div class="rodape"><button type="button" class="bt perigo" data-acao="grade-rotina-apagar">Apagar rotina</button></div>`;
}
/* Passa o que esta escrito nos campos para o estado, antes de qualquer redesenho (que apagaria o digitado). */
function lerGrade() {
  const G = gradeEmEdicao(); if (!G) return null;
  const campo = sel => document.querySelector("#folha " + sel);
  blocosDaGradeEditada(G, G.dia).forEach((b, k) => {
    const i = campo("#gr-i-" + k), f = campo("#gr-f-" + k), n = campo("#gr-n-" + k), t = campo("#gr-t-" + k);
    if (i) b.inicio = i.value;
    if (f) b.fim = f.value;
    if (n) b.nome = n.value.trim();
    if (t && TIPOS_DE_BLOCO.some(([v]) => v === t.value)) b.tipo = t.value;
  });
  const R = rotinaEditada(G);
  if (R) {
    const n = campo("#gr-rot-nome"), de = campo("#gr-rot-de"), ate = campo("#gr-rot-ate");
    if (n) R.nome = n.value.trim();
    if (de) R.de = de.value;
    if (ate) R.ate = ate.value;
  }
  const l = campo("#gr-livre"); if (l) G.livre = l.value;
  return G;
}
/* De ou Ate mudou: le a folha e redesenha, para o aviso de cruzamento acompanhar sem esperar outro toque. */
function mudouPeriodoDaRotina() { if (lerGrade()) redesenharFolha(); }
function abrirGrade() {
  const cru = (PV.cfg || {}).livreSemGrade, atual = cru == null || !Number.isFinite(Number(cru)) ? 2 : Number(cru);
  const dia = new Date(agora()).getDay(), salvas = rotinas(), vale = rotinaDoDia(diaDeAgora(agora()));
  const G = { rotina: vale ? vale.id : "normal", rotinas: {}, ordem: salvas.map(r => r.id), apagar: new Set(),
    dia, dias: {}, antes: {}, copiar: copiaPadrao(null, dia), livre: String(atual), livreAntes: atual };
  for (const r of salvas) G.rotinas[r.id] = rotinaEmEdicao(r);
  abrirFolha({
    G,
    desenhar() {
      const R = rotinaEditada(G);
      const livre = `<label class="campo"><span class="rotulo">Horas livres num dia sem grade ${ajuda("livregrade")}</span><input type="number" id="gr-livre" min="0" max="24" step="0.5" inputmode="decimal" value="${esc(G.livre)}"></label>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
      const topo = cabecalho("Grade de slots", "grade") + `<form data-form="grade-salvar">
        ${fileiraDasRotinas(G)}
        ${R ? camposDaRotina(G, R) : ""}`;
      if (R && G.apagar.has(G.rotina)) return topo + livre;
      const blocos = blocosDaGradeEditada(G, G.dia);
      const linhas = blocos.map((b, k) => `<div class="bloco-grade">
          <div class="linha2"><label class="campo"><span class="rotulo">Início</span><input type="time" id="gr-i-${k}" value="${esc(b.inicio)}"></label><label class="campo"><span class="rotulo">Fim</span><input type="time" id="gr-f-${k}" value="${esc(b.fim)}"></label></div>
          <div class="linha2"><label class="campo"><span class="rotulo">Nome</span><input type="text" id="gr-n-${k}" value="${esc(b.nome)}"></label><label class="campo"><span class="rotulo">Tipo</span><select id="gr-t-${k}">${TIPOS_DE_BLOCO.map(([v, n]) => `<option value="${v}"${v === b.tipo ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
          ${locais().length ? `<div class="trilho">${locais().map(([c, n]) => `<button type="button" class="pilula" data-acao="grade-ctx" data-k="${k}" data-c="${esc(c)}" aria-pressed="${(b.contextos || []).includes(c)}">${esc(n)}</button>`).join("")}</div>` : ""}
          <div class="rodape"><button type="button" class="bt perigo" data-acao="grade-remover" data-k="${k}">Remover</button></div></div>`).join("");
      return topo + `
        <div class="trilho" role="tablist">${DIAS_CURTOS.map((n, d) => `<button type="button" class="pilula" role="tab" data-acao="grade-dia" data-d="${d}" aria-selected="${d === G.dia}">${n}</button>`).join("")}</div>
        <div class="campo">${linhas || '<p class="sub">Sem grade neste dia. Os dias sem grade usam as horas livres abaixo.</p>'}
          <button type="button" class="bt" data-acao="grade-bloco">+ Bloco</button></div>
        <div class="campo"><span class="rotulo">Copiar para os outros dias</span><div class="trilho">${DIAS_CURTOS.map((n, d) => d === G.dia ? "" : `<button type="button" class="pilula" data-acao="grade-copia-dia" data-d="${d}" aria-pressed="${G.copiar.has(d)}">${n}</button>`).join("")}</div>
          <div class="rodape"><button type="button" class="bt" data-acao="grade-copiar">Copiar</button></div></div>
        ${livre}`;
    },
  });
}
/* Dia por dia da Normal, o que muda de fato: so os dias cuja grade ficou diferente da que estava. */
const diasMudados = G => Object.keys(G.dias).map(Number).filter(d => JSON.stringify(gradeLimpa(G.dias[d])) !== G.antes[d]);
/* As rotinas com periodo que o Salvar grava: as novas e as que mudaram, fora as marcadas para apagar. */
const rotinasMudadas = G => G.ordem.filter(id => !G.apagar.has(id) && (G.rotinas[id].nova || JSON.stringify(rotinaParaGravar(G.rotinas[id])) !== G.rotinas[id].antes));
/* As regras dos blocos de um dia (lista ja limpa): o texto do erro, ou "". */
function erroDosBlocos(lista) {
  if (lista.some(b => !/^\d{2}:\d{2}$/.test(b.inicio) || !/^\d{2}:\d{2}$/.test(b.fim))) return "Preencha o início e o fim de cada bloco.";
  if (lista.some(b => !(minDeHora(b.inicio) < minDeHora(b.fim)))) return "O bloco precisa terminar depois de começar.";
  const k = lista.findIndex((b, j) => j && minDeHora(b.inicio) < minDeHora(lista[j - 1].fim));
  return k > 0 ? `Dois blocos se sobrepõem às ${lista[k].inicio}.` : "";
}
const erroDoPeriodo = R => !String(R.nome || "").trim() ? "Escreva o nome da rotina."
  : !DATA_DA_ROTINA.test(String(R.de)) || !DATA_DA_ROTINA.test(String(R.ate)) ? "Escolha o início e o fim do período."
  : R.de > R.ate ? "O período precisa terminar depois de começar." : "";
/* Leva a folha para a rotina e o dia do erro, e avisa. */
function erroNaGrade(G, rotina, dia, erro) {
  if (rotina !== G.rotina || dia !== G.dia) { G.rotina = rotina; G.dia = dia; G.copiar = copiaPadrao(G, dia); redesenharFolha(); }
  brinde(erro);
  return "folha";
}
/* Grava tudo o que mudou, em todas as rotinas, num Banco.cfg so: grade.<dia> so dos dias mudados da Normal, cada
   rotina nova ou mudada inteira, as marcadas como null, e as horas livres. */
function salvarGrade() {
  const G = lerGrade(); if (!G || toqueRepetido()) return "folha";
  const mudados = diasMudados(G), rots = rotinasMudadas(G);
  for (const d of mudados) { const erro = erroDosBlocos(gradeLimpa(G.dias[d])); if (erro) return erroNaGrade(G, "normal", d, erro); }
  for (const id of rots) {
    const R = G.rotinas[id], erro = erroDoPeriodo(R);
    if (erro) return erroNaGrade(G, id, G.dia, erro);
    for (let d = 0; d < 7; d++) { const e = erroDosBlocos(gradeLimpa(R.dias[d])); if (e) return erroNaGrade(G, id, d, e); }
  }
  const parcial = {};
  for (const d of mudados) parcial["grade." + d] = gradeParaGravar(G.dias[d]);
  for (const id of rots) parcial["rotina." + id] = rotinaParaGravar(G.rotinas[id]);
  for (const id of G.apagar) if (!G.rotinas[id].nova) parcial["rotina." + id] = null;
  const horas = Number(String(G.livre).replace(",", "."));
  if (String(G.livre).trim() === "" || !Number.isFinite(horas) || horas < 0 || horas > 24) { brinde("Use um número de horas entre 0 e 24."); return "folha"; }
  if (horas !== G.livreAntes) parcial.livreSemGrade = horas;
  fecharFolha();
  if (Object.keys(parcial).length) { Banco.cfg(parcial); botoesMudaram(); }
  return "folha";
}
const ACOES_GRADE = {
  "grade-abrir"() { if (!toqueRepetido()) abrirGrade(); },
  "locais-abrir"() { if (!toqueRepetido()) abrirLocais(); },
  "locais-remover"(d) {
    const l = locaisCompletos().find(x => x.id === d.id); if (!l || toqueRepetido()) return;
    const L = lerLocais(), n = tarefasAbertasNoLocal(l.id);
    const quantas = n === 0 ? "Nenhuma tarefa aberta estava nele." : `${n} ${n === 1 ? "tarefa aberta estava nele e passa" : "tarefas abertas estavam nele e passam"} a valer como “Qualquer lugar”.`;
    confirmar(`Remover o local “${l.nome}”? ${quantas}`, "Remover",
      () => { Banco.cfg({ ["local." + l.id]: null }); botoesMudaram(); abrirLocais(L); }, () => abrirLocais(L));
  },
  "locais-novo"() {
    if (toqueRepetido()) return;
    const nome = valor("#hl-novo").trim();
    if (!nome) return brinde("Escreva o nome do local.");
    const mudados = nomesDosLocaisMudados(); if (!mudados) return;
    Banco.cfg(Object.assign(mudados, localNovoParaGravar(nome)));
    botoesMudaram(); abrirLocais();
  },
  "grade-dia"(d) { const G = lerGrade(); if (!G) return; G.dia = Number(d.d); G.copiar = copiaPadrao(G, G.dia); redesenharFolha(); },
  /* trocar de rotina fica no mesmo dia da semana */
  "grade-rotina"(d) {
    const G = lerGrade(); if (!G || (d.r !== "normal" && !G.rotinas[d.r])) return;
    G.rotina = d.r; G.copiar = copiaPadrao(G, G.dia); redesenharFolha();
  },
  /* + Nova rotina, Apagar rotina e Manter mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-rotina-nova"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const id = novoId(), dias = {};
    for (let d = 0; d < 7; d++) dias[d] = gradeLimpa(normalEditada(G, d));  // copia do que a Normal tem na folha agora
    G.rotinas[id] = { nome: "", de: "", ate: "", dias, nova: true, antes: "" };
    G.ordem.push(id); G.rotina = id; G.copiar = copiaPadrao(G, G.dia);
    redesenharFolha("#gr-rot-nome");
    botoesMudaram();
  },
  "grade-rotina-apagar"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.add(G.rotina);
    redesenharFolha();
    botoesMudaram();
  },
  "grade-rotina-manter"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G || !rotinaEditada(G)) return;
    G.apagar.delete(G.rotina);
    redesenharFolha();
    botoesMudaram();
  },
  /* + Bloco e Remover mudam as linhas de lugar: o segundo toque de um toque duplo nao conta */
  "grade-bloco"() {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    const b = blocosDaGradeEditada(G, G.dia), fimDoUltimo = b.length ? b.map(x => minDeHora(x.fim)).reduce((a, c) => Math.max(a, Number.isFinite(c) ? c : 0), 0) : 9 * 60;
    const hh = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"), ini = Math.min(fimDoUltimo, 23 * 60);
    b.push({ inicio: hh(ini), fim: hh(Math.min(ini + 60, 24 * 60 - 1)), nome: "Tarefas", tipo: "tarefas", contextos: [] });
    redesenharFolha();
    botoesMudaram();
  },
  "grade-remover"(d) {
    if (toqueRepetido()) return;
    const G = lerGrade(); if (!G) return;
    blocosDaGradeEditada(G, G.dia).splice(Number(d.k), 1);
    redesenharFolha();
    botoesMudaram();
  },
  "grade-ctx"(d) {
    const G = lerGrade(), b = G && blocosDaGradeEditada(G, G.dia)[Number(d.k)]; if (!b) return;
    b.contextos = b.contextos.includes(d.c) ? b.contextos.filter(c => c !== d.c) : [...b.contextos, d.c];
    redesenharFolha();
  },
  "grade-copia-dia"(d) { const G = lerGrade(); if (!G) return; const n = Number(d.d); if (G.copiar.has(n)) G.copiar.delete(n); else G.copiar.add(n); redesenharFolha(); },
  "grade-copiar"() {
    const G = lerGrade(); if (!G) return;
    const para = [...G.copiar].filter(d => d !== G.dia).sort();
    if (!para.length) return brinde("Escolha os dias que vão receber esta grade.");
    const origem = gradeLimpa(blocosDaGradeEditada(G, G.dia));
    for (const d of para) { blocosDaGradeEditada(G, d); diasEditados(G)[d] = copia(origem); }
    brinde("Copiado para " + para.map(d => DIAS_CURTOS[d]).join(", ") + ". Toque em Salvar para guardar.");
    redesenharFolha();
  },
};

/* ---------- o congestionamento ---------- */
/* A folha se refaz depois de cada saida: o item sai da lista, a conta muda e, se fechou, a pista esta livre. */
function refazerCongestionamento() {
  botoesMudaram();
  if (!congestionamento(agora())) { fecharFolha(); brinde("Pista livre."); return; }
  desenhar(); redesenharFolha();
}
function abrirCongestionamento() {
  const K = { id: null, modo: null };
  abrirFolha({
    K,
    desenhar() {
      const c = congestionamento(agora());
      if (!c) return cabecalho("Congestionamento", "congestionamento") + vazio("Pista livre", "Os prazos voltaram a caber no tempo livre.");
      const painel = i => {
        if (K.id !== i.id) return "";
        if (K.modo === "adiar") return `<div class="linha2"><input type="date" id="cg-data" value="${esc(diaDoPrazo(i))}" aria-label="Novo prazo"><button type="button" class="bt forte" data-acao="congest-adiar" data-id="${esc(i.id)}">Salvar</button></div>`;
        if (K.modo === "delegar") return `<div class="linha2"><input type="text" id="cg-quem" placeholder="De quem?" aria-label="De quem?" data-foco><button type="button" class="bt forte" data-acao="congest-delegar" data-id="${esc(i.id)}">Delegar</button></div>`;
        if (K.modo === "desistir") return `<div class="linha2"><button type="button" class="bt" data-acao="congest-um-dia" data-id="${esc(i.id)}">Um dia</button><button type="button" class="bt perigo" data-acao="congest-lixo" data-id="${esc(i.id)}">Lixo</button></div>`;
        return "";
      };
      const botao = (i, modo, nome) => `<button type="button" class="bt${K.id === i.id && K.modo === modo ? " forte" : ""}" data-acao="congest-painel" data-id="${esc(i.id)}" data-modo="${modo}" aria-pressed="${K.id === i.id && K.modo === modo}">${nome}</button>`;
      return cabecalho("Congestionamento", "congestionamento") + `<p class="sub">${esc(textoDoCongestionamento(c))}</p>
        <div class="fichas">${c.itens.map(i => `<div class="cong-item"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${i.minutos ? fmtHoras(i.minutos) : "sem estimativa"} · prazo ${esc(nomeDoDia(diaDoPrazo(i)))}</span>
          <span class="trilho">${botao(i, "adiar", "Adiar o prazo")}${botao(i, "delegar", "Delegar")}${botao(i, "desistir", "Desistir")}</span>${painel(i)}</div>`).join("")}</div>`;
    },
  });
}
/* A folha e velha: a tarefa pode ter sido concluida ou apagada em outro aparelho. Devolve a tarefa, se
   ainda estiver aberta; senao avisa, refaz a folha e devolve null. */
function itemAbertoDaFolha(id) {
  const it = acharItem(id);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) return it;
  refazerCongestionamento();
  brinde(it && it.feitoEm ? "Essa tarefa já foi concluída." : "Essa tarefa não existe mais.");
  return null;
}
/* Escreve uma copia nova do item, so com o que mudou. */
function mexerNoItemDaFolha(id, mudou) {
  if (toqueRepetido()) return false;
  const it = itemAbertoDaFolha(id); if (!it) return false;
  Banco.item(Object.assign(copia(it), mudou));
  return true;
}
const ACOES_CONGESTIONAMENTO = {
  congestionamento() { if (!toqueRepetido()) abrirCongestionamento(); },
  "congest-painel"(d) {
    const K = folhaAtual && folhaAtual.K; if (!K) return;
    if (K.id === d.id && K.modo === d.modo) K.id = K.modo = null; else { K.id = d.id; K.modo = d.modo; }
    redesenharFolha();
  },
  "congest-adiar"(d) {
    const dia = valor("#cg-data");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return brinde("Escolha a nova data do prazo.");
    const it = acharItem(d.id), hora = it && String(it.prazo || "").length > 10 ? String(it.prazo).slice(10) : "";
    if (mexerNoItemDaFolha(d.id, { prazo: dia + hora })) refazerCongestionamento();
  },
  "congest-delegar"(d) {
    const quem = valor("#cg-quem").trim();
    if (!quem) return brinde("Escreva de quem você espera.");
    if (mexerNoItemDaFolha(d.id, { lista: "aguardando", quem })) refazerCongestionamento();
  },
  "congest-um-dia"(d) { if (mexerNoItemDaFolha(d.id, { lista: "umdia" })) refazerCongestionamento(); },
  "congest-lixo"(d) { if (!toqueRepetido() && itemAbertoDaFolha(d.id)) { mandarParaOLixo(d.id); refazerCongestionamento(); } },
};

/* ---------- a folha da rota ---------- */
function abrirRotaDoHangar(id) {
  const r0 = rotaPorId(id);
  if (!r0) return;
  abrirFolha({
    R: { id },
    desenhar() {
      const r = rotaPorId(id) || r0;
      return cabecalho("Rota", "rotahangar") + `<form data-form="hangar-rota-salvar">
        <label class="campo"><span class="rotulo">Nome</span><input type="text" id="hr-nome" value="${esc(r.nome)}"></label>
        <label class="campo"><span class="rotulo">Peso ${ajuda("peso")}</span><select id="hr-peso">${PESOS_DA_ROTA.map(([v, n]) => `<option value="${v}"${v === r.peso ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <div class="campo"><span class="rotulo">Subcategorias ${ajuda("sub")}</span>${r.subs.length ? r.subs.map(s => `<div class="linha2"><input type="text" id="hr-sub-${esc(s.id)}" value="${esc(s.nome)}" aria-label="Nome da subcategoria"><button type="button" class="bt perigo" data-acao="hangar-sub-apagar" data-id="${esc(r.id)}" data-sub="${esc(s.id)}">Apagar</button></div>`).join("") : '<p class="sub">Nenhuma ainda.</p>'}
          <div class="linha2"><input type="text" id="hr-nova-sub" placeholder="Nova subcategoria" aria-label="Nome da nova subcategoria"><button type="button" class="bt" data-acao="hangar-sub-nova" data-id="${esc(r.id)}">Criar</button></div></div>
        <div class="rodape"><button type="button" class="bt perigo" data-acao="hangar-rota-apagar" data-id="${esc(r.id)}">Apagar rota</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
/* A rota inteira, com a fabrica por baixo: o cfg guarda o objeto todo de uma chave so. */
const rotaParaGravar = (r, mudou) => Object.assign({ nome: r.nome, peso: r.peso, ordem: r.ordem, subs: r.subs }, mudou);
function salvarRotaDoHangar() {
  const f = folhaAtual, r = f && f.R && rotaPorId(f.R.id);
  if (!r || toqueRepetido()) return "folha";
  const nome = valor("#hr-nome").trim(), peso = Number(valor("#hr-peso")), mudou = {};
  if (!nome) { brinde("Dê um nome à rota."); return "folha"; }
  if (nome !== r.nome) mudou.nome = nome;
  if (peso >= 1 && peso <= 3 && peso !== r.peso) mudou.peso = peso;
  let subsMudou = false;
  const subs = r.subs.map(s => { const n = valor("#hr-sub-" + s.id).trim(); if (n && n !== s.nome) { subsMudou = true; return { id: s.id, nome: n }; } return s; });
  if (subsMudou) mudou.subs = subs;
  fecharFolha();
  if (Object.keys(mudou).length) { Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, mudou) }); botoesMudaram(); }
  return "folha";
}

/* ---------- a folha dos locais ---------- */
const localParaGravar = (l, nome) => ({ nome, ordem: l.ordem });
/* L guarda o que a folha mostrou ao abrir (antes: id -> nome) e o que foi digitado e ainda nao salvo (digitado, novo):
   Salvar compara com o que estava na tela, nao com o que o banco tem agora (outro aparelho pode ter mexido). */
function abrirLocais(L) {
  L = L || { antes: {}, digitado: {}, novo: "" };
  for (const l of locaisCompletos()) if (!(l.id in L.antes)) L.antes[l.id] = l.nome;
  abrirFolha({
    L,
    desenhar() {
      const ls = locaisCompletos();
      return cabecalho("Locais", "locais") + `<form data-form="locais-salvar">
        <div class="campo"><span class="rotulo">Onde dá para fazer</span>${ls.length ? ls.map(l => `<div class="linha2"><input type="text" id="hl-${esc(l.id)}" value="${esc(l.id in L.digitado ? L.digitado[l.id] : l.nome)}" aria-label="Nome do local"><button type="button" class="bt perigo" data-acao="locais-remover" data-id="${esc(l.id)}">Remover</button></div>`).join("") : '<p class="sub">Nenhum local. Toda tarefa vale como “Qualquer lugar”.</p>'}
          <div class="linha2"><input type="text" id="hl-novo" placeholder="Novo local" aria-label="Novo local" value="${esc(L.novo)}"><button type="button" class="bt" data-acao="locais-novo">+ Adicionar</button></div></div>
        <div class="rodape"><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
/* Passa o digitado para o estado da folha, antes de qualquer redesenho. */
function lerLocais() {
  const L = folhaAtual && folhaAtual.L; if (!L) return null;
  for (const l of locaisCompletos()) { const el = document.querySelector("#folha #hl-" + l.id); if (el) L.digitado[l.id] = el.value; }
  const n = document.querySelector("#folha #hl-novo"); if (n) L.novo = n.value;
  return L;
}
/* Os nomes que mudaram na folha em relacao ao que ela mostrou ao abrir, como { "local.<id>": { nome, ordem } }.
   Linha que a folha nunca mostrou nao conta. Sai null se algum nome ficou vazio (ja avisou). */
function nomesDosLocaisMudados() {
  const L = (folhaAtual && folhaAtual.L) || { antes: {} }, out = {};
  for (const l of locaisCompletos()) {
    if (!(l.id in L.antes)) continue;
    const el = document.querySelector("#folha #hl-" + l.id); if (!el) continue;
    const n = el.value.trim();
    if (!n) { brinde("Escreva o nome do local."); return null; }
    if (n !== L.antes[l.id]) out["local." + l.id] = localParaGravar(l, n);
  }
  return out;
}
/* O local novo, depois do ultimo; chave e valor para o mesmo Banco.cfg dos nomes mudados. */
const localNovoParaGravar = nome => ({ ["local." + novoId()]: { nome, ordem: Math.max(0, ...locaisCompletos().map(l => l.ordem)) + 1 } });
const tarefasAbertasNoLocal = id => [...PV.itens.values()].filter(i => lugaresDe(i).includes(id) && !i.feitoEm && ATIVAS.includes(i.lista)).length;

const ACOES_HANGAR = {
  ...ACOES_GRADE,
  ...ACOES_CONGESTIONAMENTO,
  "hangar-recolher"(d) { if (T.hangarFechado.has(d.k)) T.hangarFechado.delete(d.k); else T.hangarFechado.add(d.k); desenhar(); },
  "hangar-rota"(d) { if (!toqueRepetido()) abrirRotaDoHangar(d.id); },
  "hangar-rota-apagar"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    confirmar(`Apagar a rota “${r.nome}”? As tarefas dela vão para “Sem rota”.`, "Apagar rota",
      () => { Banco.cfg({ ["rota." + r.id]: null }); botoesMudaram(); desenhar(); }, () => abrirRotaDoHangar(r.id));
  },
  "hangar-sub-nova"(d) {
    const r = rotaPorId(d.id); if (!r || toqueRepetido()) return;
    const nome = valor("#hr-nova-sub").trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    if (!r.subs.some(s => semAcento(s.nome) === semAcento(nome))) Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: [...r.subs, { id: novoId(), nome }] }) });
    botoesMudaram(); abrirRotaDoHangar(r.id);
  },
  "hangar-sub-apagar"(d) {
    const r = rotaPorId(d.id), s = r && r.subs.find(x => x.id === d.sub); if (!s || toqueRepetido()) return;
    confirmar(`Apagar a subcategoria “${s.nome}”? Os itens dela vão para “Sem subcategoria”.`, "Apagar",
      () => { Banco.cfg({ ["rota." + r.id]: rotaParaGravar(r, { subs: r.subs.filter(x => x.id !== s.id) }) }); botoesMudaram(); abrirRotaDoHangar(r.id); }, () => abrirRotaDoHangar(r.id));
  },
};
const FORMS_HANGAR = {
  "grade-salvar": salvarGrade,
  "locais-salvar"() {
    if (toqueRepetido()) return "folha";
    const mudados = nomesDosLocaisMudados(); if (!mudados) return "folha";
    const novo = valor("#hl-novo").trim();  // Enter ou "Ir" no teclado salva o formulario inteiro: o que esta no campo nao se perde
    if (novo) Object.assign(mudados, localNovoParaGravar(novo));
    fecharFolha();
    if (Object.keys(mudados).length) { Banco.cfg(mudados); botoesMudaram(); }
    return "folha";
  },
  "hangar-rota-salvar": salvarRotaDoHangar,
  "hangar-nova-rota"(f) {
    const nome = f.n.value.trim();
    if (toqueRepetido()) return;
    if (!nome) return brinde("Escreva o nome da rota.");
    f.n.value = "";
    Banco.cfg({ ["rota." + novoId()]: { nome, peso: 2, ordem: Math.max(0, ...rotas().map(r => r.ordem)) + 1, subs: [] } });
    botoesMudaram();
  },
};

"use strict";
/* As folhas: paineis que sobem na tela para capturar, editar, triar e planejar.
   Cada folha tem um estado proprio e se redesenha sozinha. */

let folhaAtual = null; // { desenhar(): html, antesDeFechar?() (os campos ainda estao na tela), aoFechar?() }
const Cap = { mcp: null, ditado: null, fotos: null, amostra: null };

function abrirFolha(f) {
  if (folhaAtual && folhaAtual !== f && folhaAtual.antesDeFechar) folhaAtual.antesDeFechar();  // outra folha por cima
  folhaAtual = f;
  let veu = document.getElementById("veu");
  if (!veu) { veu = document.createElement("div"); veu.id = "veu"; veu.innerHTML = '<div id="folha" role="dialog" aria-modal="true"></div>'; document.body.appendChild(veu); }
  redesenharFolha();
  document.getElementById("mais").setAttribute("aria-expanded", "true");
}
function redesenharFolha(focarEm) {
  const el = document.getElementById("folha");
  if (!el || !folhaAtual) return;
  el.innerHTML = folhaAtual.desenhar();
  preencherFotos(el);
  if (folhaAtual.E && folhaAtual.E.ordenandoPassos && typeof ligarArrastar === "function") ligarArrastar();
  const alvo = focarEm ? el.querySelector(focarEm) : el.querySelector("[data-foco]");
  if (alvo) { alvo.focus({ preventScroll: true }); if (alvo.value && alvo.setSelectionRange) { try { alvo.setSelectionRange(alvo.value.length, alvo.value.length); } catch (e) { /* tipo sem selecao */ } } }
}
function fecharFolha() {
  if (folhaAtual && folhaAtual.antesDeFechar) folhaAtual.antesDeFechar();
  const f = folhaAtual; folhaAtual = null;
  const veu = document.getElementById("veu"); if (veu) veu.remove();
  document.getElementById("mais").setAttribute("aria-expanded", "false");
  if (Cap.ditado && Cap.ditado.active()) Cap.ditado.stop().catch(() => {});
  if (f && f.aoFechar) f.aoFechar();
  desenhar();
  abrirTempoPendente();
}
const cabecalho = (titulo, chave) => `<header><div style="display:flex;gap:8px;align-items:center;min-width:0"><h2>${titulo}</h2>${chave ? ajuda(chave) : ""}</div><button class="fechar" data-acao="fechar-folha" aria-label="Fechar">×</button></header>`;
const valor = sel => { const el = document.querySelector("#folha " + sel); return el ? el.value : ""; };
const marcado = sel => { const el = document.querySelector("#folha " + sel); return !!(el && el.checked); };
/* tocar na foto abre o visor (visor.js) com todas as fotos do mesmo bloco */
const fotoQueAbre = (id, k) => `<button type="button" class="ver-foto" data-acao="ver-foto" data-k="${k}" aria-label="Ver a foto grande">${imgFoto(id, "")}</button>`;
const blocoFotos = (ids, acaoRemover) => `<div class="fotos" id="f-fotos" data-rem="${acaoRemover}">${ids.map((id, k) => `<div class="foto">${fotoQueAbre(id, k)}${acaoRemover === "nada" ? "" : `<button type="button" data-acao="${acaoRemover}" data-k="${k}" aria-label="Tirar esta foto">×</button>`}</div>`).join("")}</div>`;
const botoesDeMidia = () => `${Cap.ditado ? `<button type="button" class="mic" id="mic" data-acao="ditar" title="Ditar" aria-label="Ditar">${ICO.mic}</button>` : ""}${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" title="Anexar foto ou print" aria-label="Anexar foto ou print">${ICO.foto}</button>` : ""}`;

/* ---------- fotos ---------- */
/* O envio pode demorar minutos, entao nada espera por ele. Cada folha tem a propria lista de fotos
   (C.fotos ou E.fotos). Se ela foi salva antes de o envio acabar, a foto entra direto no item salvo. */
const fotosEmEnvio = new WeakMap(), itemDasFotos = new WeakMap();
/* A lista de fotos da folha do Passo aponta para o passo dela: a foto entra la mesmo se a folha fechou antes de o envio acabar. */
const passoDasFotos = new WeakMap();
const temFoto = ids => ids.length > 0 || (fotosEmEnvio.get(ids) || 0) > 0;
/* Devolve o que dizer a ele. Se o envio falhar, o erro vai para quem chamou. */
async function enviarFoto(ids, arquivo) {
  fotosEmEnvio.set(ids, (fotosEmEnvio.get(ids) || 0) + 1);
  try {
    const { id } = await Cap.fotos.upload(arquivo);
    const alvoPasso = passoDasFotos.get(ids);
    if (alvoPasso) return fotoQueChegouNoPasso(ids, alvoPasso, id);
    if (!itemDasFotos.has(ids)) { ids.push(id); return "Foto anexada."; }
    const it = acharItem(itemDasFotos.get(ids));
    if (!it) return "A foto subiu, mas o item dela não está mais aqui.";
    it.fotos = (it.fotos || []).concat(id);
    Banco.item(it);
    return `Foto anexada a “${it.titulo}”.`;
  } finally { fotosEmEnvio.set(ids, fotosEmEnvio.get(ids) - 1); }
}

/* ---------- o "+": capturar ---------- */
const C = { tipo: "entrada", texto: "", fotos: [], quando: "", alarme: "lembrete", naAgenda: true, enviando: false, rota: "", sub: "", novaSub: false, vira: "anotacao" };
const TIPOS = [["entrada", "Entrada", ICO.entrada], ["tarefa", "Tarefa", ICO.acoes], ["hoje", "Para hoje", ICO.hoje], ["lembrete", "Lembrete", ICO.sino],
  ["timer", "Timer", ICO.relogio], ["plano", "Plano de voo", ICO.planos], ["despejo", "Despejo mental", ICO.despejo], ["torre", "O que faço?", ICO.torre]];
function guardarDigitado() { const t = document.querySelector("#folha #c-texto"); if (t) C.texto = t.value; const q = document.querySelector("#folha #c-quando"); if (q) C.quando = q.value; }
const folhaCaptura = {
  desenhar() {
    const t = C.tipo;
    const tipos = `<div class="tipos" role="group" aria-label="O que você quer criar">${TIPOS.map(([k, n, ico]) => `<button type="button" data-tipo="${k}" aria-pressed="${t === k}">${ico}<span>${n}</span></button>`).join("")}</div>`;
    let corpo;
    if (t === "timer") corpo = `<div class="rotulo">Quanto tempo de foco? ${ajuda("timer")}</div><div class="tipos">${[2, 10, 25, 50].map(m => `<button type="button" data-acao="timer-iniciar" data-min="${m}"><span class="mono" style="font-size:1.3rem">${m}</span><span>min</span></button>`).join("")}</div>
      <label class="campo"><span class="rotulo">Em quê? (opcional)</span><input type="text" id="c-texto" value="${esc(C.texto)}" placeholder="Nome da tarefa"></label>`;
    else if (t === "lembrete") corpo = `<label class="campo"><span class="rotulo">Lembrar de… ${ajuda("lembrete")}</span><input type="text" id="c-texto" data-foco value="${esc(C.texto)}" placeholder="O que não pode esquecer"></label>
      <label class="campo"><span class="rotulo">Quando</span><input type="datetime-local" id="c-quando" value="${esc(C.quando)}"></label>
      ${caixaTipo("c", C.alarme)}
      ${Cap.mcp ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="c-agenda" ${C.naAgenda ? "checked" : ""} style="width:20px;height:20px"> Pôr na Google Agenda, para o celular tocar na hora</label>` : ""}
      ${blocoFotos(C.fotos, "tirar-foto-captura")}
      <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar"${C.enviando ? " disabled" : ""}>${C.enviando ? "Guardando…" : "Criar lembrete"}</button></div>
      ${Cap.fotos ? '<p class="sub">No PC, Ctrl+V cola um print.</p>' : ""}`;
    else {
      const dica = { entrada: "O que está na sua cabeça? Escreva ou dite, sem organizar.", tarefa: "Qual é a ação? Um passo concreto.", hoje: "O que você vai fazer hoje?", despejo: "Uma coisa por linha." }[t];
      corpo = `<div class="rotulo">${{ entrada: "Caixa de entrada", tarefa: "Próxima ação", hoje: "Entra na lista de hoje", despejo: "Despejo mental" }[t]} ${ajuda(t === "despejo" ? "despejo" : t === "entrada" ? "entrada" : t === "hoje" ? "hoje" : "proximas")}</div>
        <textarea id="c-texto" data-foco placeholder="${dica}" ${t === "despejo" ? 'style="min-height:190px"' : ""}>${esc(C.texto)}</textarea><div id="c-parcial" class="apagado" style="min-height:1.2em;font-size:.9rem"></div>
        ${t === "despejo" ? `<div class="campo"><span class="rotulo">Cada linha vira ${ajuda("cadalinha")}</span><div class="trilho" role="group" aria-label="Cada linha vira">${
          [["anotacao", "Anotação"], ["entrada", "Item da Caixa de entrada"]].map(([v, n]) => `<button type="button" class="pilula" data-acao="despejo-vira" data-v="${v}" aria-pressed="${C.vira === v}">${n}</button>`).join("")}</div></div>
        ${C.vira === "anotacao" ? `<div class="campo"><span class="rotulo">Onde guardar ${ajuda("ondeguardar")}</span>${camposDeDestino("c", C, { soPasta: true })}</div>` : ""}` : ""}
        ${blocoFotos(C.fotos, "tirar-foto-captura")}
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${botoesDeMidia()}</span><button class="bt forte" data-acao="capturar">${t === "despejo" ? "Guardar tudo" : "Guardar"}</button></div>
        <p class="sub">No PC, Ctrl+Enter guarda${Cap.fotos ? " e Ctrl+V cola um print" : ""}.</p>`;
    }
    return cabecalho("Novo") + tipos + corpo;
  },
};
function abrirCaptura(tipo) {
  C.tipo = tipo || "entrada"; C.texto = ""; C.fotos = []; C.quando = ""; C.alarme = "lembrete"; C.enviando = false;
  C.rota = ""; C.sub = ""; C.novaSub = false; C.vira = "anotacao";
  abrirFolha(folhaCaptura);
}
async function capturar() {
  guardarDigitado();
  const texto = C.texto.trim(), t = C.tipo;
  if (t === "despejo") {
    const linhas = texto.split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (!linhas.length && !temFoto(C.fotos)) return brinde("Escreva ou dite alguma coisa primeiro.");
    if (!linhas.length) linhas.push("Foto");  // so o print: um item, como nos outros tipos
    /* as fotos vao para o PRIMEIRO item; a que ainda esta subindo cai nele tambem (itemDasFotos) */
    const anotacao = C.vira !== "entrada";
    const rota = anotacao && rotaPorId(C.rota) ? C.rota : "", sub = rota && subDaRota(rota, C.sub) ? C.sub : "";
    const itens = linhas.map((l, k) => {
      const it = novoItem(anotacao ? { titulo: l, criado: agora() + k, rota: rota || null, sub: sub || null } : { titulo: l, criado: agora() + k });
      if (k === 0) it.fotos = C.fotos.slice();
      return anotacao ? paraAnotacao(it) : it;
    });
    itens.forEach(it => Banco.item(it));
    itemDasFotos.set(C.fotos, itens[0].id);
    fecharFolha();
    return brinde(anotacao ? `${itens.length} ${itens.length === 1 ? "anotação guardada" : "anotações guardadas"} em ${nomeDaPasta(rota, sub)}.`
      : `${itens.length} ${itens.length === 1 ? "item guardado" : "itens guardados"} na caixa de entrada.`);
  }
  if (!texto && !temFoto(C.fotos)) return brinde("Escreva alguma coisa primeiro.");
  const [titulo, ...resto] = texto.split("\n");
  const it = novoItem({ titulo: titulo.trim() || "Foto", nota: resto.join("\n").trim(), fotos: C.fotos.slice() });
  if (t === "tarefa" || t === "hoje") { it.lista = "proximas"; if (t === "hoje") it.hoje = diaISO(); }
  if (t === "lembrete") {
    if (!C.quando) return brinde("Escolha o dia e a hora do lembrete.");
    it.lista = "proximas"; it.quando = C.quando; it.alarme = C.alarme;
    if (Cap.mcp && marcado("#c-agenda")) {
      C.enviando = true; redesenharFolha();
      try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); }
      C.enviando = false;
    }
  }
  Banco.item(it);
  itemDasFotos.set(C.fotos, it.id);
  fecharFolha();
  brinde({ entrada: "Guardado na caixa de entrada.", tarefa: "Próxima ação criada.", hoje: "Entrou na lista de hoje.", lembrete: it.agenda ? "Lembrete criado e posto na Google Agenda." : "Lembrete criado." }[t], () => Banco.apagarItem(it.id));
}

/* ---------- rota, subcategoria, milhas e prazo (Ficha e triagem) ---------- */
const milhasValidas = m => (MILHAS.includes(Number(m)) ? Number(m) : null);
const estadoDoDestino = p => (p === "c" ? C : folhaAtual ? (p === "e" ? folhaAtual.E : folhaAtual.Tr) : null);
/* Prazo como esta nos campos: "" sem data, "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM". undefined = a folha nao tem o campo.
   Hora sem data nao guarda nada. */
function lerPrazo(p) {
  const el = document.querySelector(`#folha #${p}-prazo`);
  if (!el) return undefined;
  if (!el.value) return "";
  const h = valor(`#${p}-prazo-hora`);
  return h ? el.value + "T" + h : el.value;
}
function avisoDoCampo(quando, lugares) { return quando ? avisoDaGrade(quando, lugares || []) : ""; }
/* As pilulas de lugar da ficha e da triagem: acendem e apagam, quantas quiser. */
function pilulasDeLugar(marcados, acao, id) {
  return `<div class="trilho lugares"${id ? ` id="${id}"` : ""} role="group" aria-label="Onde dá para fazer">${locais().map(([c, n]) => `<button type="button" class="pilula" data-acao="${acao}" data-c="${esc(c)}" aria-pressed="${marcados.includes(c)}">${esc(n)}</button>`).join("")}</div>`;
}
/* Os quatro campos de destino. `est` guarda o que esta escolhido (E na Ficha, Tr na triagem). */
function camposDeDestino(p, est, { semPrazo, soPasta } = {}) {
  return `<div class="destino" id="${p}-destino">${camposDeDestinoMiolo(p, est, semPrazo, soPasta)}</div>`;
}
function camposDeDestinoMiolo(p, est, semPrazo, soPasta) {
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-p="${p}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const rota = rotaPorId(est.rota);
  const subs = rota ? rota.subs : [], subAtual = subs.find(s => s.id === est.sub);
  const prazo = String(est.prazo || "");
  return `<div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${
      pil("dest-rota", "", "Sem rota", !rota) + rotas().map(r => pil("dest-rota", r.id, r.nome, !!rota && rota.id === r.id)).join("")}</div></div>
    ${rota ? `<label class="campo"><span class="rotulo">Subcategoria ${ajuda("sub")}</span><select id="${p}-sub"><option value="">—</option>${
      subs.map(s => `<option value="${esc(s.id)}"${subAtual && subAtual.id === s.id ? " selected" : ""}>${esc(s.nome)}</option>`).join("")}<option value="__nova">+ nova</option></select></label>
      ${est.novaSub ? `<div class="linha2"><input type="text" id="${p}-sub-nome" placeholder="Nome da subcategoria" aria-label="Nome da nova subcategoria" data-foco><button type="button" class="bt" data-acao="dest-sub-nova" data-p="${p}">Criar</button></div>` : ""}` : ""}
    ${soPasta ? "" : `<div class="campo"><span class="rotulo">Milhas ${ajuda("milhas")}</span><div class="trilho" role="group" aria-label="Milhas">${
      MILHAS.map(m => pil("dest-milhas", m, String(m), est.milhas === m)).join("")}</div></div>`}
    ${semPrazo || soPasta ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Prazo ${ajuda("prazo")}</span><input type="date" id="${p}-prazo" value="${esc(prazo.slice(0, 10))}"></label>
      <label class="campo"><span class="rotulo">Hora (opcional)</span><input type="time" id="${p}-prazo-hora" value="${esc(prazo.slice(11, 16))}"></label></div>`}`;
}
/* Redesenha so o bloco: refazer a folha toda apagaria o que ele ja digitou nos outros campos. */
function redesenharDestino(p) {
  const est = estadoDoDestino(p), el = document.getElementById(p + "-destino");
  if (!est || !folhaAtual) return;
  if (!el || !el.querySelector) return redesenharFolha();
  const semPrazo = p === "e" && est.lista === "passo";
  el.innerHTML = camposDeDestinoMiolo(p, est, semPrazo, p === "c" || (p === "e" && est.lista === "referencia") || (p === "t" && est.passo === "referencia"));
  if (p === "t" && est.passo === "importante") { el.innerHTML = camposDoImportante(est); return; }
  const foco = el.querySelector("[data-foco]"); if (foco) foco.focus({ preventScroll: true });
}
/* O que estava nos campos de prazo passa para o estado antes de redesenhar o bloco. */
function guardarPrazoDaTela(p, est) { const v = lerPrazo(p); if (v !== undefined) est.prazo = v; }
function mudouSubDoDestino(el) {
  const p = el.id[0], est = estadoDoDestino(p); if (!est) return;
  if (el.value === "__nova") { est.novaSub = true; guardarPrazoDaTela(p, est); botoesMudaram(); return redesenharDestino(p); }
  est.sub = el.value; est.novaSub = false;
}
const ACOES_DESTINO = {
  "dest-rota"(d) {
    const est = estadoDoDestino(d.p); if (!est) return;
    guardarPrazoDaTela(d.p, est);
    if (est.rota !== d.v) { est.rota = d.v; est.sub = ""; }
    est.novaSub = false; botoesMudaram(); redesenharDestino(d.p);
  },
  "dest-milhas"(d) {
    const est = estadoDoDestino(d.p); if (!est) return;
    guardarPrazoDaTela(d.p, est);
    const fixa = d.p === "t" && est.passo === "importante";  // la a milha e sempre uma: tocar de novo a mantem
    est.milhas = est.milhas === Number(d.v) && !fixa ? null : milhasValidas(d.v);
    redesenharDestino(d.p);
  },
  /* Escolher um bloco de hoje poe a estrela (a caixa "Fazer hoje"); E.hoje continua sendo o que havia ao abrir.
     Um bloco de outro dia desmarca a estrela e poe o dia em "Fazer no dia": os dois mostram a mesma coisa.
     Se a escolha volta para hoje ou para Qualquer hora, o dia que o bloco pos no campo sai de la. */
  "ficha-bloco"(d) {
    const E = folhaAtual && folhaAtual.E; if (!E) return;
    E.bloco = d.v || ""; E.blocoEm = E.bloco ? E.blocoDia : "";
    const futuro = !!E.bloco && E.blocoEm > diaISO(), c = document.querySelector("#folha #e-hoje");
    if (!futuro) desfazerDiaDoBloco(E);
    if (E.bloco) {
      E.hojeNaTela = !futuro;
      if (c) c.checked = !futuro;
      if (futuro) poeDiaNaTela(E, E.blocoEm, E.blocoEm);
    }
    redesenharCampoDoBloco();
  },
  /* A fileira de dia do campo Bloco: so muda quais blocos aparecem, nunca grava. `v`: hoje, amanha, outro ou uma data. */
  "ficha-bloco-dia"(d) { escolherDiaDoBloco(d.v); },
  "dest-sub-nova"(d) {
    const est = estadoDoDestino(d.p), rota = est && rotaPorId(est.rota); if (!rota || toqueRepetido()) return;
    const nome = valor(`#${d.p}-sub-nome`).trim();
    if (!nome) return brinde("Escreva o nome da subcategoria.");
    const subs = rota.subs.slice(), ja = subs.find(s => semAcento(s.nome) === semAcento(nome)), id = ja ? ja.id : novoId();
    if (!ja) { subs.push({ id, nome }); Banco.cfg({ ["rota." + rota.id]: { nome: rota.nome, peso: rota.peso, ordem: rota.ordem, subs } }); }
    guardarPrazoDaTela(d.p, est);
    est.sub = id; est.novaSub = false; botoesMudaram(); redesenharDestino(d.p);
  },
  /* a rota na folha "Editar plano" */
  "plano-rota"(d) {
    const PE = folhaAtual && folhaAtual.PE; if (!PE) return;
    lerEdicaoDoPlano(PE).rota = d.v || "";
    redesenharFolha("#nenhum");
  },
};
/* Na triagem: so o que ele escolheu entra no item; nada escolhido deixa o item como estava. */
function destinoDaTriagem(it, Tr) {
  if (Tr.rota && rotaPorId(Tr.rota)) { it.rota = Tr.rota; if (Tr.sub && subDaRota(Tr.rota, Tr.sub)) it.sub = Tr.sub; }
  if (Tr.milhas) it.milhas = Tr.milhas;
  if (Tr.prazo) it.prazo = Tr.prazo;
}
/* A dica do lembrete: onde a hora cai na grade do dia. */
function marcarLugar(estado, chave, c, bt) {
  estado[chave] = alternarLugar(estado[chave], c);
  if (bt && bt.parentElement) for (const b of bt.parentElement.querySelectorAll("[data-c]")) b.setAttribute("aria-pressed", String(estado[chave].includes(b.dataset.c)));
  atualizarAvisoDaGrade();
}
function atualizarAvisoDaGrade() {
  const E = folhaAtual && folhaAtual.E, Tr = folhaAtual && folhaAtual.Tr, p = E ? "e" : Tr ? "t" : "";
  const el = p && document.getElementById(p + "-grade"); if (!el) return;
  const dia = p === "t" ? valor("#t-dia") : "", hora = p === "t" ? valor("#t-hora") : "";  // a triagem tem Dia e Hora separados
  const quando = p === "e" ? valor("#e-quando") : dia && hora ? dia + "T" + hora : "";
  const txt = avisoDoCampo(quando, p === "e" ? E.ctxs : Tr.ctxs);
  el.textContent = txt; el.hidden = !txt;
}

/* ---------- editar um item ---------- */
function abrirEdicao(id) {
  const it = PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
  if (!it) return;
  /* lista, datas, plano e tipo como estavam ao abrir: salvar so muda o que ele mudou (outro aparelho
     pode ter adiado, feito o passo virar tarefa, mudado de escala...) */
  const doPlano = PV.planos.get(it.plano);
  const E = { fotos: (it.fotos || []).slice(), fotosAoAbrir: (it.fotos || []).slice(), lista: it.lista, plano: it.plano || null, escala: doPlano ? escalaValida(doPlano, it.escala) : null,
    quando: quandoNoCampo(it.quando), dia: it.dia || "", hoje: !!(it.hoje && it.hoje <= diaISO()), sapo: !!it.sapo, alarme: alarmeInicial(it),
    rota: it.rota || "", sub: it.sub || "", milhas: milhasValidas(it.milhas), prazo: String(it.prazo || "").slice(0, 16) };
  /* a estrela (E.hoje) so aparece em quem e de hoje; um hoje no futuro fica como esta */
  E.alarmeAoAbrir = E.alarme;
  E.ctxs = it.lista === "referencia" || !locais().length ? null : lugaresVivos(it);  // os lugares marcados; null = a ficha nao tem o campo
  E.ctxsAoAbrir = E.ctxs && E.ctxs.slice();
  const blocoValido = it.bloco && it.bloco.dia >= diaISO() && it.bloco.id;  // de hoje em diante; "" = Qualquer hora
  E.bloco = E.blocoAoAbrir = blocoValido ? it.bloco.id : "";
  E.blocoEm = E.blocoEmAoAbrir = blocoValido ? it.bloco.dia : "";
  E.blocoDia = E.blocoEm || diaISO();  // o dia que o campo mostra; trocar nao grava nada
  E.blocoOutro = E.blocoDia !== diaISO() && E.blocoDia !== diaMais(agora(), 1);
  E.abertaEm = diaISO(); E.diaDoBloco = "";  // o dia em que a ficha abriu manda no salvar, mesmo depois da meia-noite
  E.hojeNaTela = E.hoje; E.diaNaTela = E.dia;  // o que a tela mostra; sobrevive a redesenhar a folha
  E.iaAoAbrir = iaDe(it) ? { agente: it.ia.agente || "", link: it.ia.link || "", pedido: it.ia.pedido || "" } : null;
  Object.assign(E, { rotaAoAbrir: E.rota, subAoAbrir: E.sub, milhasAoAbrir: E.milhas, prazoAoAbrir: E.prazo });
  /* Repetir (recorrencia.js): so em tarefa de Proximas ou Aguardando; numa ocorrencia, mostra a regra da serie.
     O conteudo como estava ao abrir: mudar algum destes numa ocorrencia pergunta "Só esta" ou "Esta e as próximas". */
  const serieAberta = serieDoItem(it);
  E.rep = ["proximas", "aguardando"].includes(it.lista) ? repDaRegra(serieAberta && serieAberta.regra) : null;  // null = a ficha nao tem o campo
  E.repAoAbrir = E.rep && copia(E.rep);
  Object.assign(E, { tituloAoAbrir: it.titulo, notaAoAbrir: String(it.nota || "").trim(), minutosAoAbrir: it.minutos || null, quemAoAbrir: String(it.quem || "").trim() });
  const passo = it.lista === "passo", guardado = it.lista === "origem", anot = it.lista === "referencia";  // escondidos das listas: nada aqui tem data nem toca
  abrirFolha({
    E, id,
    H: { aberto: false, estado: "nada", linhas: [] },  // o Historico, recolhido (telas-registro.js)
    desenhar() {
      const chk = (idc, rot, on, chave) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="${idc}" ${on ? "checked" : ""} style="width:20px;height:20px"> ${rot} ${chave ? ajuda(chave) : ""}</label>`;
      return cabecalho("Ficha") + `
        <label class="campo"><span class="rotulo">O quê</span><input type="text" id="e-titulo" value="${esc(it.titulo)}"></label>
        <label class="campo"><span class="rotulo">Detalhes</span><textarea id="e-nota" placeholder="Detalhes, links, telefone…">${esc(it.nota || "")}</textarea></label>
        ${blocoLinks(it)}${blocoFotos(E.fotos, "tirar-foto-edicao")}
        <label class="campo"><span class="rotulo">Lista</span><select id="e-lista">${listasDaFicha(it).map(([k, n]) => `<option value="${esc(k)}"${it.lista === k ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        ${E.ctxs ? `<div class="campo"><span class="rotulo">Onde ${ajuda("contexto")}</span>${pilulasDeLugar(E.ctxs, "ficha-ctx", "e-ctx")}</div>` : ""}
        ${anot ? `<p class="sub">Anotação: não toca, não entra em Hoje e não conta em nada. ${ajuda("anotacao")}</p>` : passo ? `<p class="sub">Passo do plano: fica fora das listas até virar tarefa. ${ajuda("passos")}</p>` : guardado ? `<p class="sub">Guardado no plano: as datas não tocam enquanto ele estiver aqui. Escolha outra lista para devolver. ${ajuda("deondeveio")}</p>` : ""}
        <div class="linha2">${passo || anot ? "" : chk("e-hoje", "Fazer hoje", E.hojeNaTela, "hoje") + chk("e-sapo", "Sapo do dia", !!it.sapo, "sapo")}</div>
        ${passo || guardado || anot ? "" : `<div id="e-bloco">${campoDoBloco(it, E)}</div>`}
        ${passo || guardado || anot ? "" : `<div id="e-subs">${campoDeSubtarefas(it, "", false, !!E.ordenandoPassos)}</div>`}
        ${camposDeDestino("e", E, { semPrazo: passo, soPasta: anot })}
        ${anot ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Minutos ${ajuda("minutos")}</span><input type="number" id="e-min" min="1" max="600" inputmode="numeric" value="${it.minutos || ""}"></label>
          <label class="campo"><span class="rotulo">Esperando de quem</span><input type="text" id="e-quem" value="${esc(it.quem || "")}"></label></div>`}
        ${passo || anot ? "" : `<label class="campo"><span class="rotulo">Fazer no dia (não toca) ${ajuda("dia")}</span><input type="date" id="e-dia" value="${esc(E.diaNaTela)}"></label>
        <label class="campo"><span class="rotulo">Lembrete: dia e hora (toca) ${ajuda("lembrete")}</span><input type="datetime-local" id="e-quando" value="${esc(E.quando)}"></label>
        <p class="sub" id="e-grade"${avisoDoCampo(E.quando, E.ctxs) ? "" : " hidden"}>${esc(avisoDoCampo(E.quando, E.ctxs))}</p>
        ${caixaTipo("e", E.alarme, !E.quando)}`}
        ${E.rep ? `<div id="e-repetir">${campoRepetir(E)}</div>` : ""}
        ${anot ? "" : linkSeguro(it.agenda) ? `<p class="sub">Já está na <a href="${esc(it.agenda)}" target="_blank" rel="noopener">Google Agenda</a>.</p>` : Cap.mcp ? chk("e-agenda", "Pôr na Google Agenda ao salvar", false, "agenda") : ""}
        ${guardado || anot ? "" : `<div class="linha2"><label class="campo"><span class="rotulo">Plano de voo</span><select id="e-plano">${opcoesDePlano(it)}</select></label>
          <label class="campo"><span class="rotulo">Escala</span><select id="e-escala">${opcoesDeEscala(PV.planos.get(it.plano), it.escala)}</select></label></div>`}
        ${passo || guardado || anot ? "" : iaSecaoDaFicha(it)}
        <div class="av-botoes">${passo && !it.feitoEm ? `<button class="bt ceu" data-acao="ficha-virar-tarefa" data-id="${esc(it.id)}">${ICO.acoes}Virar tarefa</button>` : ""}${anot ? `<button class="bt ceu" data-acao="anot-virar-tarefa" data-id="${esc(it.id)}">${ICO.acoes}Virar tarefa</button>` : ""}${
          planoQueNasceuDe(it.id) ? `<button class="bt" data-acao="ficha-abrir-plano" data-id="${esc(it.id)}" data-plano="${esc(planoQueNasceuDe(it.id).id)}">${ICO.planos}Abrir o plano de voo</button>`
          : anot ? "" : podeVirarPlano(it) ? `<button class="bt" data-acao="ficha-virar-plano" data-id="${esc(it.id)}">${ICO.planos}${rascunhoDoItem(it.id) ? "Continuar o plano de voo" : "Virar plano de voo"}</button>` : ""}</div>
        <div id="e-serie-pergunta" class="serie-pergunta" hidden></div>
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" aria-label="Anexar foto">${ICO.foto}</button>` : ""}<button class="bt perigo" data-acao="item-lixo" data-id="${it.id}">${ICO.lixo}${it.lista === "lixo" ? "Apagar de vez" : "Lixo"}</button></span>
          <span style="display:flex;gap:6px">${guardado || anot ? "" : `<button class="bt" data-acao="concluir" data-id="${it.id}" data-para="${it.feitoEm ? "aberta" : "feita"}" data-fecha="1">${it.feitoEm ? "Reabrir" : "Concluir"}</button>`}<button class="bt forte" data-acao="salvar-item" data-id="${it.id}">Salvar</button></span></div>
        <div id="e-hist">${blocoHistorico(it, this && this.H)}</div>`;
    },
  });
}
/* Os passos da tarefa na Ficha. Valem na hora (nao esperam o Salvar): salvarItem nunca escreve `subtarefas`.
   comFazer: a lista do Dividir (Agora), com "Fazer este" e sem editar. ordenando: setas e arrastar no lugar do "x". */
function campoDeSubtarefas(it, rascunho = "", comFazer = false, ordenando = false) {
  const subs = subtarefasDe(it), id = esc(it.id), ordem = ordenando && !comFazer && subs.length >= 2;
  const etq = p => rotulosDoPasso(p).map(r => `<span class="etq">${esc(r)}</span>`).join("");
  const seta = (p, dir, rotulo, ico, ponta) => `<button type="button" class="bt leve" data-acao="sub-mover" data-id="${id}" data-sub="${esc(p.id)}" data-dir="${dir}" aria-label="${rotulo} “${esc(p.texto)}”" title="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  const linhas = subs.map((p, k) => {
    const feito = p.feito != null, riscado = feito ? ' style="text-decoration:line-through;opacity:.6"' : "";
    const corpo = comFazer ? `<span class="passo-corpo"><span${riscado}>${esc(p.texto)}</span>${etq(p)}</span>`
      : `<button type="button" class="passo-texto" data-acao="passo-abrir" data-id="${id}" data-sub="${esc(p.id)}" aria-label="Abrir o passo “${esc(p.texto)}”"><span${riscado}>${esc(p.texto)}</span>${etq(p)}</button>`;
    return `<div class="passo-linha"${ordem ? ` data-arrasta="${esc(p.id)}"` : ""}><button type="button" class="pilula" data-acao="sub-marcar" data-id="${id}" data-sub="${esc(p.id)}" data-feito="${feito ? "" : "1"}" aria-pressed="${feito}" aria-label="${feito ? "Desmarcar" : "Marcar como feito"}">${feito ? "✓" : "○"}</button>
    ${corpo}
 ${comFazer && !feito ? `<button type="button" class="bt" data-acao="agora-passo" data-id="${id}" data-sub="${esc(p.id)}">Fazer este</button>` : ""}
    ${ordem ? `<span class="setas">${seta(p, -1, "Subir", "↑", k === 0)}${seta(p, 1, "Descer", "↓", k === subs.length - 1)}</span>`
      : `<button type="button" class="mic" data-acao="sub-tirar" data-id="${id}" data-sub="${esc(p.id)}" aria-label="Tirar este passo">×</button>`}</div>`;
  }).join("");
  const conta = contagemDeSubtarefas(it);
  const botaoOrdem = !comFazer && subs.length >= 2 ? `<span class="passos-ordem"><button type="button" class="bt leve" data-acao="passos-ordem" data-id="${id}" aria-pressed="${!!ordenando}">${ordenando ? "Pronto" : "Mudar ordem"}</button>${ajuda("ordempassos")}</span>` : "";
  return `<div class="campo"><span class="rotulo">Passos${conta ? " " + conta : ""} ${ajuda("subtarefas")}</span>${botaoOrdem}${ordem ? `<div class="passos-lista" data-solta="passos:${id}">${linhas}</div>` : linhas}
    <div class="linha2"><input type="text" id="e-sub-novo" placeholder="Um passo desta tarefa" aria-label="Novo passo" value="${esc(rascunho)}"><button type="button" class="bt" data-acao="sub-add" data-id="${id}">+ passo</button></div></div>`;
}
/* Redesenha so o bloco dos passos: o titulo e a nota que ele esta digitando ficam como estao. */
function redesenharSubtarefas(id) {
  if (!folhaAtual || folhaAtual.id !== id) return;
  const el = document.getElementById("e-subs"), it = acharItem(id);
  if (!el || !it) return;
  el.innerHTML = campoDeSubtarefas(it, valor("#e-sub-novo"), !!folhaAtual.fazerPasso, !!(folhaAtual.E && folhaAtual.E.ordenandoPassos));
  if (typeof ligarArrastar === "function") ligarArrastar();  // as linhas novas, no "Mudar ordem"
}
/* Le o item vivo, aplica a regra pura, grava uma copia nova e redesenha os passos. `fn(it)` devolve
   { subtarefas, feitoEm? } como as funcoes de subtarefas.js, ou null quando nada muda (nao grava). */
function mexerNasSubtarefas(id, fn) {
  const vivo = acharItem(id); if (!vivo) return null;
  const r = fn(vivo);
  if (!r) { redesenharSubtarefas(id); return null; }
  const novo = copia(vivo);
  novo.subtarefas = r.subtarefas;
  if ("feitoEm" in r) novo.feitoEm = r.feitoEm;
  Banco.item(novo);
  redesenharSubtarefas(id);
  botoesMudaram();
  return r;
}
/* ---------- a folha do Passo: texto, detalhes (com links), fotos ---------- */
const passoAberto = () => (folhaAtual && folhaAtual.PS ? folhaAtual : null);
const passoDe = (it, subId) => subtarefasDe(it).find(p => p.id === subId) || null;
function blocoLinksDoPasso(p) {
  const links = linksDoTexto(detalhesDoPasso(p));
  if (!links.length) return "";
  return `<div class="links">${links.map(u => `<a class="bt" href="${esc(u)}" target="_blank" rel="noopener">Abrir ${esc(u.replace(/^https?:\/\//i, "").split(/[/?#]/)[0].replace(/^www\./, "").slice(0, 40))}</a>`).join("")}</div>`;
}
/* O que o passo guarda, para ler enquanto faz (cronometro). Vazio quando nao guarda nada. */
function blocoDetalhesDoPasso(p) {
  if (!p || !passoTemDetalhes(p)) return "";
  const nota = detalhesDoPasso(p).trim(), fotos = fotosDoPasso(p);
  return `<div class="passo-detalhes">${nota ? `<p class="passo-nota">${esc(nota)}</p>` : ""}${blocoLinksDoPasso(p)}${fotos.length ? blocoFotos(fotos, "nada") : ""}</div>`;
}
/* So para ler (o timer correndo): o texto do passo, os detalhes com links e as fotos. Nada se grava aqui. */
function abrirVerPasso(itemId, subId) {
  const it = acharItem(itemId), p = it && passoDe(it, subId);
  if (!p) return brinde("Este passo não existe mais.");
  botoesMudaram();
  abrirFolha({
    VP: { item: itemId, sub: subId },
    desenhar() {
      const vivo = acharItem(itemId), q = vivo && passoDe(vivo, subId);
      return cabecalho("Passo", "verpasso") + (q ? `<p><b>${esc(q.texto)}</b></p>${blocoDetalhesDoPasso(q)}` : `<p class="sub">Este passo não está mais aqui.</p>`)
        + `<div class="rodape"><button type="button" class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
    },
  });
}
/* `voltar` roda quando a folha fecha (a Ficha volta). */
function abrirPasso(itemId, subId, voltar) {
  const it = acharItem(itemId), p = it && passoDe(it, subId);
  if (!p) { if (voltar) voltar(); return brinde("Este passo não existe mais."); }
  const PS = { item: itemId, sub: subId, fotos: fotosDoPasso(p).slice(), texto: p.texto, nota: detalhesDoPasso(p), confirmar: false };
  passoDasFotos.set(PS.fotos, { item: itemId, sub: subId });
  botoesMudaram();
  abrirFolha({
    PS, aoFechar: voltar || null,
    desenhar() {
      const vivo = acharItem(itemId), q = vivo && passoDe(vivo, subId);
      if (!q) return cabecalho("Passo", "passo") + `<p class="sub">Este passo não está mais aqui.</p><div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
      const feito = q.feito != null;
      if (PS.confirmar) return cabecalho("Passo", "passo") + `<p><b>${esc(PS.texto)}</b></p><p class="sub">Apagar este passo? Os detalhes e as fotos dele vão junto.</p>
        <div class="rodape"><button type="button" class="bt" data-acao="passo-apagar-nao">Cancelar</button><button type="button" class="bt perigo" data-acao="passo-apagar">Apagar passo</button></div>`;
      return cabecalho("Passo", "passo") + `
        <label class="campo"><span class="rotulo">Texto do passo</span><input type="text" id="p-texto" value="${esc(PS.texto)}"></label>
        <label class="campo"><span class="rotulo">Detalhes</span><textarea id="p-nota" placeholder="Detalhes, links, o que precisar na hora de fazer…">${esc(PS.nota)}</textarea></label>
        ${blocoLinksDoPasso(q)}
        <div class="campo"><span class="rotulo">Fotos</span>${blocoFotos(PS.fotos, "tirar-foto-passo")}</div>
        <div class="rodape" style="justify-content:space-between"><span style="display:flex;gap:6px">${Cap.fotos ? `<button type="button" class="mic" data-acao="escolher-foto" aria-label="Anexar foto" title="Anexar foto ou print">${ICO.foto}</button>` : ""}<button type="button" class="bt perigo" data-acao="passo-apagar">${ICO.lixo}Apagar passo</button></span>
          <span style="display:flex;gap:6px"><button type="button" class="bt" data-acao="passo-feito" data-feito="${feito ? "" : "1"}">${feito ? "Desfazer" : "Feito"}</button><button type="button" class="bt forte" data-acao="passo-salvar">Salvar</button></span></div>`;
    },
  });
}
/* O que ele escreveu na folha do Passo (ou null se os campos nao estao na tela). */
function lerPasso() {
  if (!temCampo("#p-texto")) return null;
  return { texto: valor("#p-texto").trim(), nota: valor("#p-nota").trim() };
}
/* A foto terminou de subir: entra no passo vivo (a folha pode ja ter fechado) e a lista da folha acompanha. */
function fotoQueChegouNoPasso(ids, alvo, fotoId) {
  const it = acharItem(alvo.item), p = it && passoDe(it, alvo.sub);
  if (!p) return "A foto subiu, mas o passo dela não está mais aqui.";
  const novo = copia(it);
  novo.subtarefas = fotosDaSubtarefa(it, alvo.sub, fotosDoPasso(p).concat(fotoId));
  Banco.item(novo);
  ids.splice(0, ids.length, ...fotosDoPasso(passoDe(novo, alvo.sub)));
  redesenharSubtarefas(alvo.item);  // a etiqueta "1 foto" da Ficha, se ela estiver aberta
  return `Foto anexada ao passo “${p.texto}”.`;
}
/* Volta para a Ficha depois do Passo, com o que ele digitava no "+ passo" e a folha que abriu a Ficha. */
function voltarParaFicha(id, abriu, rascunho) {
  botoesMudaram();  // o segundo toque de um duplo toque cairia na Ficha que acabou de reabrir
  abrirEdicao(id);
  if (!folhaAtual || !folhaAtual.E) return;
  if (abriu) folhaAtual.aoFechar = abriu;
  const c = rascunho && document.querySelector("#folha #e-sub-novo"); if (c) c.value = rascunho;
}
/* Mudou algo na folha em relacao ao passo vivo? */
const passoMudou = (p, lido) => p.texto !== lido.texto || detalhesDoPasso(p).trim() !== lido.nota;
/* Soltou um passo arrastado (arrastar.js): antesDeId = o passo logo abaixo de onde caiu, ou null para o fim. */
function soltarPasso(zona, subId, antesDeId) {
  const itemId = zona.slice("passos:".length);
  if (toqueRepetido()) return;
  mexerNasSubtarefas(itemId, it => {
    const resto = subtarefasDe(it).filter(p => p.id !== subId), j = antesDeId == null ? resto.length : resto.findIndex(p => p.id === antesDeId);
    if (!passoDe(it, subId) || j < 0) return null;
    const nova = moverSubtarefaPara(it, subId, j);
    return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
  });
}
const ACOES_SUBTAREFAS = {
  "sub-add"(d) {
    if (toqueRepetido()) return;
    const texto = valor("#e-sub-novo").trim(); if (!texto) return;
    mexerNasSubtarefas(d.id, it => ({ subtarefas: subtarefasDe(it).concat([novaSubtarefa(texto)]) }));
    const c = document.querySelector("#folha #e-sub-novo"); if (c) { c.value = ""; if (c.focus) c.focus({ preventScroll: true }); }
  },
  "sub-marcar"(d) {
    if (toqueRepetido()) return;
    const feito = !!d.feito, r = mexerNasSubtarefas(d.id, it => marcarSubtarefa(it, d.sub, feito, agora()));
    if (!r || !r.concluiu) return;
    brinde("Todos os passos feitos — tarefa concluída", () => {  // le o item de novo: outro aparelho pode ter mexido
      mexerNasSubtarefas(d.id, it => marcarSubtarefa(it, d.sub, false, agora()));
    });
  },
  "sub-tirar"(d) {
    if (toqueRepetido()) return;
    const vivo = acharItem(d.id), p = vivo && passoDe(vivo, d.sub), k = vivo ? subtarefasDe(vivo).findIndex(x => x.id === d.sub) : -1;
    mexerNasSubtarefas(d.id, it => ({ subtarefas: tirarSubtarefa(it, d.sub) }));
    if (p && passoTemDetalhes(p)) brinde("Passo tirado, com os detalhes dele.", () => {  // devolve no mesmo lugar, se ainda nao voltou
      mexerNasSubtarefas(d.id, it => {
        if (passoDe(it, p.id)) return null;
        const l = subtarefasDe(it).map(copia); l.splice(Math.min(k, l.length), 0, copia(p));
        return { subtarefas: l };
      });
    });
  },
  "sub-mover"(d) {
    if (toqueRepetido()) return;
    mexerNasSubtarefas(d.id, it => {
      const nova = moverSubtarefa(it, d.sub, Number(d.dir));
      return nova.map(p => p.id).join() === subtarefasDe(it).map(p => p.id).join() ? null : { subtarefas: nova };
    });
  },
  "passos-ordem"(d) {
    const f = folhaAtual; if (!f || !f.E || f.id !== d.id) return;
    f.E.ordenandoPassos = !f.E.ordenandoPassos;
    botoesMudaram();
    redesenharSubtarefas(d.id);
  },
  /* Tocar no passo: primeiro salva o que ele escreveu na Ficha (como o "Virar plano"), depois abre o Passo. Ao fechar o Passo, a Ficha volta. */
  async "passo-abrir"(d) {
    const f = folhaAtual; if (!f || !f.E || f.id !== d.id || toqueRepetido()) return;
    const rascunho = valor("#e-sub-novo"), abriu = f.aoFechar || null;
    botoesMudaram();
    f.aoFechar = null;  // salvar fecha a Ficha; quem a abriu so volta quando o Passo fechar
    const pendente = tempoPendente; tempoPendente = null;  // o Tempo! que salvar abriria ficaria por baixo do Passo
    if (!(await salvarItem(d.id))) { f.aoFechar = abriu; tempoPendente = tempoPendente || pendente; return; }
    tempoPendente = pendente || tempoPendente;  // espera de novo: abre quando as folhas fecharem
    const it = acharItem(d.id);
    if (!it || !passoDe(it, d.sub)) { voltarParaFicha(d.id, abriu, rascunho); brinde("Este passo não existe mais."); return; }
    abrirPasso(d.id, d.sub, () => voltarParaFicha(d.id, abriu, rascunho));
  },
  "passo-salvar"() {
    const f = passoAberto(), lido = f && lerPasso(); if (!f || !lido || toqueRepetido()) return;
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    const sumiu = !passoDe(acharItem(f.PS.item) || {}, f.PS.sub);  // outro aparelho apagou o passo
    botoesMudaram();
    mexerNasSubtarefas(f.PS.item, it => { const p = passoDe(it, f.PS.sub); return p && passoMudou(p, lido) ? { subtarefas: editarSubtarefa(it, f.PS.sub, lido) } : null; });
    fecharFolha();
    if (sumiu) brinde("Este passo não existe mais.");
  },
  /* Feito/Desfazer: grava o que ele escreveu junto, e a regra de hoje (o ultimo passo conclui a tarefa, com Desfazer) */
  "passo-feito"(d) {
    const f = passoAberto(), lido = f && lerPasso(); if (!f || !lido || toqueRepetido()) return;
    if (!lido.texto) return brinde("O passo precisa de um texto.");
    const { item, sub } = f.PS, feito = !!d.feito;
    const sumiu = !passoDe(acharItem(item) || {}, sub);
    botoesMudaram();
    const r = mexerNasSubtarefas(item, it => {
      const p = passoDe(it, sub); if (!p) return null;
      const base = Object.assign({}, it, { subtarefas: editarSubtarefa(it, sub, lido) });
      if ((p.feito != null) === feito) return passoMudou(p, lido) ? { subtarefas: base.subtarefas } : null;
      return marcarSubtarefa(base, sub, feito, agora());
    });
    fecharFolha();
    if (sumiu) return brinde("Este passo não existe mais.");
    if (r && r.concluiu) brinde("Todos os passos feitos — tarefa concluída", () => {
      mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, false, agora()));
    });
  },
  /* Apagar: com detalhes ou fotos, pede confirmacao na propria folha (o que ele digitou fica guardado) */
  "passo-apagar"() {
    const f = passoAberto(); if (!f || toqueRepetido()) return;
    const { item, sub } = f.PS, it = acharItem(item), p = it && passoDe(it, sub);
    const lido = lerPasso();
    if (p && !f.PS.confirmar && (passoTemDetalhes(p) || temFoto(f.PS.fotos) || (lido && lido.nota))) {  // conta tambem o que ele digitou e nao salvou
      if (lido) { f.PS.texto = lido.texto || f.PS.texto; f.PS.nota = lido.nota; }
      f.PS.confirmar = true; botoesMudaram(); return redesenharFolha();
    }
    mexerNasSubtarefas(item, i => (passoDe(i, sub) ? { subtarefas: tirarSubtarefa(i, sub) } : null));
    fecharFolha();
  },
  "passo-apagar-nao"() {
    const f = passoAberto(); if (!f) return;
    f.PS.confirmar = false; botoesMudaram(); redesenharFolha();
  },
  /* tirar uma foto do passo: grava na hora, no passo vivo */
  "tirar-foto-passo"(d) {
    const f = passoAberto(); if (!f || toqueRepetido()) return;  // o duplo toque tiraria a foto que andou para o lugar
    const id = f.PS.fotos[Number(d.k)]; if (!id) return;
    botoesMudaram();
    mexerNasSubtarefas(f.PS.item, it => { const p = passoDe(it, f.PS.sub); return p ? { subtarefas: fotosDaSubtarefa(it, f.PS.sub, fotosDoPasso(p).filter(x => x !== id)) } : null; });
    const vivo = acharItem(f.PS.item), p = vivo && passoDe(vivo, f.PS.sub);
    f.PS.fotos.splice(0, f.PS.fotos.length, ...(p ? fotosDoPasso(p) : f.PS.fotos.filter(x => x !== id)));
    if (typeof redesenharFotos === "function") redesenharFotos();
  },
};
/* O bloco na Ficha: com horario hoje, so diz em que bloco o horario cai; sem horario, uma fileira de dia (Hoje,
   Amanha, Outro dia) e as pilulas dos blocos daquele dia escolhem. O dia mostrado e E.blocoDia; o bloco escolhido, E.bloco
   (do dia E.blocoEm). Trocar o dia mostrado nao tira a escolha. */
function campoDoBloco(it, E, soPilulas) {
  if (!ATIVAS.includes(it.lista) || it.lista === "referencia") return "";
  if (it.quando) {
    const dia = diaISO(), bs = blocosDoDia(dia), id = bs && blocoDoItem(it, dia), b = id && bs.find(x => x.id === id);
    return b ? `<p class="sub">No bloco do horário: ${esc(b.nome)} ${ajuda("bloco")}</p>` : "";
  }
  const hoje = diaISO(), amanha = diaMais(agora(), 1), dia = E.blocoDia || "", bs = dia ? blocosDoDia(dia) : null;
  const diaPil = (v, rot, on) => `<button type="button" class="pilula" data-acao="ficha-bloco-dia" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  const pil = (v, rot) => `<button type="button" class="pilula" data-acao="ficha-bloco" data-v="${esc(v)}" aria-pressed="${v ? E.bloco === v && E.blocoEm === dia : !E.bloco}">${esc(rot)}</button>`;
  const outro = E.blocoOutro ? `<input type="date" id="e-bloco-dia" min="${hoje}" value="${esc(dia)}" aria-label="Outro dia">` : "";
  const corpo = !dia ? "" : bs ? bs.map(b => pil(b.id, `${b.inicio} ${b.nome}`)).join("") : "";
  const dias = `<div class="trilho" role="group" aria-label="Dia do bloco">${diaPil("hoje", "Hoje", !E.blocoOutro && dia === hoje) + diaPil("amanha", "Amanhã", !E.blocoOutro && dia === amanha) + diaPil("outro", "Outro dia", !!E.blocoOutro)}</div>`;
  const blocos = `<div class="trilho" role="group" aria-label="Bloco">${pil("", "Qualquer hora") + corpo}</div>${dia && !bs ? `<p class="sub">Nesse dia não há blocos na grade.</p>` : ""}`;
  return soPilulas ? { dias, blocos } : `<div class="campo"><span class="rotulo">Bloco ${ajuda("bloco")}</span>
    <div id="e-bloco-dias">${dias}</div>${outro}<div id="e-bloco-blocos">${blocos}</div></div>`;
}
/* `soPilulas`: refaz so a fileira de dia e os blocos; o campo de data que disparou o evento fica como esta. */
const redesenharCampoDoBloco = soPilulas => {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  const it = acharItem(folhaAtual.id) || {}, el = document.getElementById("e-bloco");
  if (soPilulas && E.blocoOutro) {
    const p = campoDoBloco(it, E, true), a = document.getElementById("e-bloco-dias"), b = document.getElementById("e-bloco-blocos");
    if (p && a && b) { a.innerHTML = p.dias; b.innerHTML = p.blocos; }
    return;
  }
  if (el && el.querySelector) el.innerHTML = campoDoBloco(it, E);
};
/* O dia que um bloco de outro dia pos no campo "Fazer no dia" (E.diaDoBloco) so sai se o campo ainda o mostra. */
const diaDaTela = E => { const c = document.querySelector("#folha #e-dia"); return c ? c.value : E.diaNaTela; };
function poeDiaNaTela(E, dia, doBloco) {
  const c = document.querySelector("#folha #e-dia");
  E.diaNaTela = dia; if (c) c.value = dia; E.diaDoBloco = doBloco || "";
}
function desfazerDiaDoBloco(E) {
  if (E.diaDoBloco && diaDaTela(E) === E.diaDoBloco) poeDiaNaTela(E, E.dia, "");
  E.diaDoBloco = "";
}
/* Marcou ou desmarcou "Fazer hoje" (change da caixa). Marcar com bloco de outro dia: o Bloco volta para Hoje, sem bloco. */
function mudouFazerHoje(marcou) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  E.hojeNaTela = !!marcou;
  if (marcou && E.bloco && E.blocoEm > diaISO()) {
    E.bloco = E.blocoEm = ""; E.blocoDia = diaISO(); E.blocoOutro = false;
    desfazerDiaDoBloco(E);
    redesenharCampoDoBloco();
  }
}
/* Mexeu em "Fazer no dia" a mao: com bloco de outro dia escolhido, o Bloco vai para essa data (mesmo id, se existir la) ou para Qualquer hora. */
function mudouFazerNoDia(valorDoCampo) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  E.diaNaTela = valorDoCampo; E.diaDoBloco = "";
  const futuro = !!valorDoCampo && valorDoCampo > diaISO();
  if (futuro) {  // um dia que ainda nao chegou nao convive com "Fazer hoje": a tarefa e daquele dia (09/12/2026)
    const c = document.querySelector("#folha #e-hoje"); if (c) c.checked = false;
    E.hojeNaTela = false;
  }
  if (!E.bloco || !(E.blocoEm > diaISO() || futuro)) return;
  const bs = valorDoCampo > diaISO() ? blocosDoDia(valorDoCampo) : null;
  if (bs && bs.some(b => b.id === E.bloco)) E.blocoEm = valorDoCampo;
  else E.bloco = E.blocoEm = "";
  if (valorDoCampo >= diaISO()) { E.blocoDia = valorDoCampo; E.blocoOutro = valorDoCampo !== diaISO() && valorDoCampo !== diaMais(agora(), 1); }
  redesenharCampoDoBloco();
}
/* `v`: hoje, amanha, outro (abre o campo de data, sem blocos ate ter uma data) ou a data escolhida. Nunca grava. */
function escolherDiaDoBloco(v, deCampo) {
  const E = folhaAtual && folhaAtual.E; if (!E) return;
  const hoje = diaISO(), amanha = diaMais(agora(), 1);
  if (v === "outro") { E.blocoOutro = true; if (E.blocoDia === hoje || E.blocoDia === amanha) E.blocoDia = ""; }
  else {
    const dia = v === "hoje" ? hoje : v === "amanha" ? amanha : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && v >= hoje ? v : "";
    E.blocoDia = dia; E.blocoOutro = v === "outro" || (v !== "hoje" && v !== "amanha" && dia !== hoje && dia !== amanha);
    if (v !== "hoje" && v !== "amanha" && !dia) E.blocoOutro = true;
  }
  redesenharCampoDoBloco(deCampo);
}
/* As listas que a Ficha oferece: as ativas, mais a lista escondida em que o item esta. Uma tarefa do
   plano pode voltar a ser passo, menos o item que deu origem a ele (sumiria da tela do plano). */
function listasDaFicha(it) {
  const listas = [["entrada", "Caixa de entrada"], ["proximas", "Próximas ações"], ["aguardando", "Aguardando"], ["umdia", "Um dia, talvez"], ["referencia", "Anotações"]];
  const p = PV.planos.get(it.plano);
  if (it.lista === "passo" || (p && p.origem !== it.id && ATIVAS.includes(it.lista))) listas.push(["passo", "Passo do plano"]);
  else if (it.lista === "origem") listas.push(["origem", "Guardado no plano"]);
  else if (!ATIVAS.includes(it.lista)) listas.push([it.lista, it.lista === "feito" ? "Concluídos" : "Lixo"]);
  return listas;
}
/* Os planos em voo e o plano atual do item, em qualquer situacao (ate um que ainda nao chegou aqui):
   sem ele na lista, salvar desligaria o item do plano. */
function opcoesDePlano(it) {
  const atual = it.plano && PV.planos.get(it.plano), planos = planosVivos();
  if (atual && !planos.includes(atual)) planos.unshift(atual);
  return `<option value="">Nenhum</option>${it.plano && !atual ? `<option value="${esc(it.plano)}" selected>Plano não encontrado</option>` : ""}${
    planos.map(x => `<option value="${esc(x.id)}"${it.plano === x.id ? " selected" : ""}>${esc(x.destino.slice(0, 40))}</option>`).join("")}`;
}
const opcoesDeEscala = (p, atual) => '<option value="">—</option>' + (p ? p.escalas.map(x => `<option value="${esc(x.id)}"${atual === x.id ? " selected" : ""}>${esc(x.nome.slice(0, 40))}</option>`).join("") : "");
function mostrarEscalas(planoId) {
  const s = document.querySelector("#e-escala");
  if (s) s.innerHTML = opcoesDeEscala(PV.planos.get(planoId));
}
/* Concluir e jogar no lixo, com Desfazer. O Desfazer busca a tarefa de novo: entre um toque e outro
   ela pode ter mudado em outro aparelho, e a copia antiga desfaria essa mudanca. */
const acharItem = id => PV.itens.get(id) || PV.arquivo.find(i => i.id === id);
/* `para` = "feita" ou "aberta": o que o botao dizia quando a ficha abriu. Se a tarefa ja ficou assim
   em outro aparelho, nao muda nada (senao, "Concluir" numa ficha velha reabriria a tarefa). */
function alternarConclusao(id, para) {
  const it = acharItem(id); if (!it) return null;
  if (para && (para === "feita") === !!it.feitoEm) { brinde(it.feitoEm ? "Já estava concluída." : "Já estava aberta."); return it; }
  it.feitoEm = it.feitoEm ? null : agora();
  Banco.item(it);
  if (it.feitoEm) brinde("Concluída.", () => { const x = acharItem(id) || it; x.feitoEm = null; Banco.item(x); });
  return it;
}
/* Numa folha que se redesenha (a vez da escala), o passo de baixo sobe para o lugar do concluido. */
function tocouEmConcluir({ id, para, fecha }) {
  const viva = folhaAtual && folhaAtual.viva;
  if ((viva && toqueRepetido()) || !alternarConclusao(id, para)) return;
  if (fecha) return fecharFolha();
  if (viva) botoesMudaram();
  desenhar();
  atualizarFolhaViva();
}
function mandarParaOLixo(id) {
  const it = acharItem(id); if (!it) return;
  const antes = it.lista;
  it.lista = "lixo"; Banco.item(it);
  brinde("Foi para o lixo.", () => { const x = acharItem(id) || it; x.lista = antes; Banco.item(x); });
}
/* Estrela: tira de hoje ou poe em hoje. Um dia marcado que ainda nao chegou nunca se perde. */
function alternarHoje(id) {
  const it = acharItem(id); if (!it) return;
  if (!marcadaParaHoje(it)) { it.hoje = diaISO(); Banco.item(it); return; }
  const antes = { hoje: it.hoje, dia: it.dia, sapo: it.sapo, bloco: it.bloco }, perdeODia = it.dia && it.dia <= diaISO();
  Object.assign(it, { hoje: null, sapo: false }, perdeODia ? { dia: null } : {});
  if (it.bloco && it.bloco.dia === diaISO()) it.bloco = null;  // sem estrela, sem bloco de hoje
  Banco.item(it);
  if (perdeODia) brinde("Saiu de hoje, e o dia marcado foi tirado.", () => {
    const x = acharItem(id);
    if (x && !x.hoje && !x.dia) { Object.assign(x, antes); Banco.item(x); }
  });
}
function porEmHoje(it) { if (!marcadaParaHoje(it)) it.hoje = diaISO(); }
function alternarSapo(id) {
  const it = acharItem(id); if (!it) return;
  for (const o of PV.itens.values()) if (o.sapo && o.id !== it.id) { o.sapo = false; Banco.item(o); }
  it.sapo = !it.sapo;
  if (it.sapo) porEmHoje(it);
  Banco.item(it);
}
/* Uma vez por dia: o que foi concluido ate ontem vai para o arquivo. O passo concluido fica no plano. */
function guardarConcluidas() {
  const corte = inicioDoDia();
  for (const i of [...PV.itens.values()]) if (i.feitoEm && i.feitoEm < corte && ATIVAS.includes(i.lista) && i.lista !== "referencia") {
    Object.assign(i, { lista: "feito", hoje: null, dia: null, sapo: false });
    Banco.item(i);
  }
}
/* Ha este campo na folha aberta? */
const temCampo = sel => !!document.querySelector("#folha " + sel);
/* Devolve true se salvou (e fechou a Ficha). `forcar.lista` vale no lugar do campo Lista. `forcar.serie`: a resposta
   a "Mudar só esta ou esta e as próximas?" ("esta" ou "proximas"); sem ela, a ocorrencia que mudou de conteudo pergunta
   e nada se grava (devolve false). */
async function salvarItem(id, forcar = {}) {
  const it = acharItem(id);
  if (!it || !folhaAtual || !folhaAtual.E) return false;
  const E = folhaAtual.E, antes = { lista: it.lista, plano: it.plano || null, escala: it.escala || null };
  /* a repeticao e lida antes de mexer no item: uma recusa ou a pergunta nao deixam nada pela metade */
  const rep = lerRepetir(E);
  if (rep && rep.erro) { brinde(rep.erro); return false; }
  const serie = serieDoItem(it), repMudou = !!rep && !mesmaRegra(rep.regra, regraDoRep(E.repAoAbrir));
  const conteudo = serie ? conteudoMudadoNaFicha(it, E) : [];
  if (serie && !repMudou && conteudo.length && !forcar.serie) { E.forcarNaPergunta = { lista: forcar.lista }; perguntarSerie(id); return false; }
  const lista = forcar.lista || valor("#e-lista"), hoje = marcado("#e-hoje"), sapo = marcado("#e-sapo"), quando = valor("#e-quando"), dia0 = valor("#e-dia");
  let aviso = "";
  Object.assign(it, { titulo: valor("#e-titulo").trim() || it.titulo, nota: valor("#e-nota").trim() });
  /* so o que estava na tela: a Ficha da anotacao nao tem estes. Se os lugares nao mudaram, nao toca: o id de um local apagado fica */
  if (E.ctxs && !mesmosLugares(E.ctxs, E.ctxsAoAbrir)) porLugares(it, E.ctxs);
  if (temCampo("#e-min")) it.minutos = Number(valor("#e-min")) || null;
  if (temCampo("#e-quem")) it.quem = valor("#e-quem").trim();
  iaGravarDaFicha(it, E.iaAoAbrir);
  const atuais = it.fotos || [], pos = E.fotos.filter(f => !E.fotosAoAbrir.includes(f) && !atuais.includes(f));
  it.fotos = atuais.filter(f => E.fotos.includes(f) || !E.fotosAoAbrir.includes(f)).concat(pos);  // so o que ele pos ou tirou
  if (lista !== E.lista) it.lista = lista;
  if (E.lista !== "passo" && E.lista !== "referencia") {  // a Ficha do passo e a da anotacao nao tem datas
    if (sapo !== E.sapo) it.sapo = sapo;
    const base = E.abertaEm || diaISO();  // o dia em que a ficha abriu: salvar depois da meia-noite nao troca o bloco
    const bFut = !!E.bloco && E.blocoEm > base, bFutura = bFut && !quando;  // com horario, o horario manda: nada de dia nem estrela do bloco
    let dia = dia0;
    if (quando && E.diaDoBloco && dia === E.diaDoBloco) dia = E.dia;  // o dia que o bloco pos no campo nao vale sem o bloco
    if (hoje !== E.hoje) it.hoje = hoje ? diaISO() : null;  // "Fazer hoje" vale o dia de salvar; so o bloco escolhido guarda o dia em que a ficha abriu
    if (dia !== E.dia) it.dia = dia || null;
    /* um hoje futuro (posto por um bloco de outro dia) e a face escondida do "Fazer no dia": acompanha o campo, ou some */
    const blocoMudou = E.bloco !== E.blocoAoAbrir || E.blocoEm !== E.blocoEmAoAbrir;
    if (!(bFutura && blocoMudou) && it.hoje && it.hoje > base && (dia !== E.dia || (!E.bloco && E.blocoAoAbrir))) {
      it.hoje = dia && dia > base ? dia : null;
      if (it.bloco && it.bloco.dia !== (it.hoje || it.dia)) it.bloco = null;
    }
    if (it.sapo && !it.hoje) it.hoje = diaISO();
    if (bFut) {  // bloco de outro dia: manda sobre a estrela e o dia (como o "Amanhã cedo")
      if (bFutura && blocoMudou) Object.assign(it, { bloco: { dia: E.blocoEm, id: E.bloco }, hoje: E.blocoEm, dia: E.blocoEm });
    } else {
      const bloco = hoje ? E.bloco : "";  // sem a estrela nao ha bloco; so grava se mudou em relacao ao que havia ao abrir
      if (bloco !== E.blocoAoAbrir || (bloco && E.blocoEm !== E.blocoEmAoAbrir)) it.bloco = bloco ? { dia: base, id: bloco } : null;
    }
    if (quando.slice(0, 16) !== E.quando) it.quando = quando || null;
    if (it.quando && it.bloco) it.bloco = null;  // o horario manda (5.5); guardado junto, o bloco velho voltaria quando o horario saisse
    if (E.alarme !== E.alarmeAoAbrir) it.alarme = E.alarme;
    const prazo = lerPrazo("e");  // so o que ele mexeu; urgente/importante antigos ficam como estao
    if (prazo !== undefined && prazo !== E.prazoAoAbrir) it.prazo = prazo || null;
  }
  if (E.rota !== E.rotaAoAbrir) it.rota = E.rota || null;
  if (E.sub !== E.subAoAbrir) it.sub = E.sub || null;
  if (E.milhas !== E.milhasAoAbrir) it.milhas = E.milhas;
  if (E.lista !== "origem" && E.lista !== "referencia") {  // o item guardado nao troca de plano: quem manda nele e o plano que nasceu dele
    const plano = valor("#e-plano") || null, escala = valor("#e-escala") || null, p = PV.planos.get(plano);
    if (plano !== E.plano || escala !== E.escala) Object.assign(it, { plano, escala: p ? escalaValida(p, escala) : null });
  }
  if (antes.lista === "origem" && it.lista !== "origem") delete it.antes;  // ele devolveu para uma lista
  if (it.lista === "passo" && !it.plano) { it.lista = "proximas"; aviso = "Sem plano, o passo virou próxima ação."; }
  if (it.lista === "passo") {  // passo nunca tem data, nem a que estava numa Ficha velha
    if (antes.lista !== "passo") aviso = "Voltou a ser passo do plano, sem datas.";
    voltarAPasso(it);
  }
  if (it.lista !== antes.lista || it.plano !== antes.plano || it.escala !== antes.escala) delete it.depois;
  if (it.sapo) for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); }
  if (it.quando && !it.agenda && Cap.mcp && marcado("#e-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { aviso = mensagemDaAgenda(e); } }
  if (it.lista === "referencia") paraAnotacao(it);  // virou anotacao (ou ja era): nada de data, plano ou lembrete
  const vivo = acharItem(id);  // durante a espera da rede, um passo pode ter ganho foto: os passos nunca saem desta copia velha
  if (vivo && vivo !== it) { if (vivo.subtarefas) it.subtarefas = vivo.subtarefas; else delete it.subtarefas; }
  const depois = repeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta: forcar.serie });
  Banco.item(it); PV.arquivo = PV.arquivo.filter(i => i.id !== it.id || !ATIVAS.includes(it.lista));
  if (depois) depois();
  itemDasFotos.set(E.fotos, it.id);
  fecharFolha();
  if (aviso) brinde(aviso);
  return true;
}

/* ---------- Repetir: o campo da Ficha e a pergunta ao mudar uma ocorrencia (as regras moram em recorrencia.js) ---------- */
/* O que o campo mostra: { tipo: "" | "dia" | "semana" | "mes", dias, diaDoMes }. */
function repDaRegra(regra) {
  const r = regraValida(regra);
  return { tipo: r ? r.tipo : "", dias: r && r.dias ? r.dias.slice() : [], diaDoMes: (r && r.diaDoMes) || null };
}
const regraDoRep = R => (R && R.tipo ? regraValida({ tipo: R.tipo, dias: R.dias, diaDoMes: R.diaDoMes }) : null);
function campoRepetir(E) {
  const R = E.rep, pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${v}" aria-pressed="${on}">${rot}</button>`;
  return `<div class="campo"><span class="rotulo">Repetir ${ajuda("repetir")}</span>
    <div class="trilho" role="group" aria-label="Repetir">${[["", "Não"], ["dia", "Todo dia"], ["semana", "Toda semana"], ["mes", "Todo mês"]].map(([v, n]) => pil("ficha-repetir", v, n, R.tipo === v)).join("")}</div>
    ${R.tipo === "semana" ? `<div class="trilho" role="group" aria-label="Dias da semana">${DIAS_DA_REPETICAO.map((n, d) => pil("ficha-repetir-dia", d, n, R.dias.includes(d))).join("")}</div>` : ""}
    ${R.tipo === "mes" ? `<label class="no-dia"><span>No dia</span><input type="number" id="e-rep-dia" min="1" max="31" inputmode="numeric" value="${esc(R.diaDoMes || "")}" aria-label="Dia do mês"></label>` : ""}</div>`;
}
/* Redesenha so o campo: refazer a folha toda apagaria o que ele ja digitou nos outros. */
function redesenharRepetir() {
  const E = folhaAtual && folhaAtual.E, el = document.getElementById("e-repetir");
  if (!E || !E.rep) return;
  if (!el || !el.querySelector) return redesenharFolha();
  el.innerHTML = campoRepetir(E);
}
/* O dia do mes digitado passa para o estado antes de redesenhar ou salvar. */
function guardarDiaDoMes(E) { if (temCampo("#e-rep-dia")) E.rep.diaDoMes = Number(valor("#e-rep-dia")) || null; }
/* De onde o campo comeca (o dia da semana e o dia do mes): numa ocorrencia, o dia planejado dela; senao, a
   data-ancora do que esta na tela (lembrete, dia, prazo, hoje). */
function ancoraDaFicha() {
  const it = (folhaAtual && acharItem(folhaAtual.id)) || {};
  if (serieDoItem(it) && ehDataISO(it.serie.data)) return it.serie.data;
  const prazo = lerPrazo("e");
  return ancoraDe({ quando: temCampo("#e-quando") ? valor("#e-quando") : it.quando, dia: temCampo("#e-dia") ? valor("#e-dia") : it.dia, prazo: prazo === undefined ? it.prazo : prazo });
}
/* A regra escolhida na tela: { regra } (null = Não) ou { erro }. undefined = a ficha nao tem o campo. */
function lerRepetir(E) {
  if (!E.rep) return undefined;
  if (E.rep.tipo === "mes") guardarDiaDoMes(E);
  if (!E.rep.tipo) return { regra: null };
  const regra = regraDoRep(E.rep);
  return regra ? { regra } : { regra: null, erro: E.rep.tipo === "semana" ? "Escolha pelo menos um dia da semana." : "Escolha o dia do mês, de 1 a 31." };
}
/* Os campos do modelo que ele mudou na tela (os que perguntam). Datas, lista e alarme nunca perguntam. */
function conteudoMudadoNaFicha(it, E) {
  const m = [];
  if ((valor("#e-titulo").trim() || it.titulo) !== E.tituloAoAbrir) m.push("titulo");
  if (valor("#e-nota").trim() !== E.notaAoAbrir) m.push("nota");
  if (E.rota !== E.rotaAoAbrir) m.push("rota");
  if (E.sub !== E.subAoAbrir) m.push("sub");
  if (E.milhas !== E.milhasAoAbrir) m.push("milhas");
  if (temCampo("#e-min") && (Number(valor("#e-min")) || null) !== E.minutosAoAbrir) m.push("minutos");
  if (E.ctxs && !mesmosLugares(E.ctxs, E.ctxsAoAbrir)) m.push("lugares");
  if (temCampo("#e-quem") && valor("#e-quem").trim() !== E.quemAoAbrir) m.push("quem");
  return m;
}
/* A pergunta aparece dentro da propria Ficha, logo acima do Salvar: o que ele digitou continua nos campos. */
function perguntarSerie(id) {
  const el = document.getElementById("e-serie-pergunta");
  botoesMudaram();
  if (!el) return;
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-salvar" data-id="${esc(id)}" data-v="${v}">${ICO.check}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  el.innerHTML = `<p><b>Mudar só esta ou esta e as próximas?</b> ${ajuda("repetir")}</p><div class="escolhas">${
    op("esta", "Só esta", "As outras repetições ficam como estão.")}${op("proximas", "Esta e as próximas", "Vale também para as que vêm depois desta e para as que ainda vão nascer.")}</div>`;
  el.hidden = false;
  if (el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
}
/* O que a Ficha muda na repeticao, antes de gravar o item. Devolve o que fazer depois de grava-lo (ou null). */
function repeticaoAoSalvar(it, { rep, repMudou, serie, conteudo, resposta }) {
  if (serie && repMudou) return mudarRegraDaOcorrencia(it, serie, rep.regra, conteudo);
  if (!serie && repMudou && rep.regra && ["proximas", "aguardando"].includes(it.lista)) return criarSerieDoItem(it, rep.regra);
  if (serie && resposta === "proximas" && conteudo.length) return () => aplicarNasProximas(it, conteudo);
  return null;
}
const ACOES_RECORRENCIA = {
  /* Não, Todo dia, Toda semana ou Todo mês: a semana comeca no dia da semana da ancora, o mes no dia dela */
  "ficha-repetir"(d) {
    const E = folhaAtual && folhaAtual.E; if (!E || !E.rep) return;
    guardarDiaDoMes(E);
    E.rep.tipo = ["dia", "semana", "mes"].includes(d.v) ? d.v : "";
    if (E.rep.tipo === "semana" && !E.rep.dias.length) E.rep.dias = [diaDaSemana(ancoraDaFicha())];
    if (E.rep.tipo === "mes" && !E.rep.diaDoMes) E.rep.diaDoMes = Number(ancoraDaFicha().slice(8, 10));
    botoesMudaram();
    redesenharRepetir();
  },
  /* acende ou apaga um dia da semana; ficar sem nenhum so e recusado ao salvar */
  "ficha-repetir-dia"(d) {
    const E = folhaAtual && folhaAtual.E, n = Number(d.v); if (!E || !E.rep || !(n >= 0 && n <= 6)) return;
    E.rep.dias = E.rep.dias.includes(n) ? E.rep.dias.filter(x => x !== n) : E.rep.dias.concat(n).sort((a, b) => a - b);
    redesenharRepetir();
  },
  /* a resposta a "Mudar só esta ou esta e as próximas?"; a lista que quem salvou pediu (o Virar tarefa) continua valendo */
  "serie-salvar"(d) {
    if (toqueRepetido()) return;
    const antes = (folhaAtual && folhaAtual.E && folhaAtual.E.forcarNaPergunta) || {};
    salvarItem(d.id, Object.assign({}, antes.lista ? { lista: antes.lista } : {}, { serie: d.v === "proximas" ? "proximas" : "esta" }));
  },
  /* o Lixo da Ficha e as saidas de "Excluir uma ação que se repete" */
  "item-lixo"(d) { tocouNoLixoDaFicha(d.id); },
  "serie-excluir"(d) { excluirDaSerie(d.id, d.v); },
};

/* ---------- Excluir uma acao que se repete ---------- */
/* O Lixo da Ficha: na lixeira, apaga de vez; numa ocorrencia (aberta ou concluida), pergunta o que excluir;
   o resto vai direto para o lixo, como sempre. */
function tocouNoLixoDaFicha(id) {
  const it = acharItem(id); if (!it) return;
  if (it.lista === "lixo") { Banco.apagarItem(it.id); fecharFolha(); return brinde("Apagado de vez."); }
  if (serieDoItem(it)) return abrirExcluirSerie(id, folhaAtual && folhaAtual.id === id ? folhaAtual.aoFechar : null);
  mandarParaOLixo(it.id); fecharFolha();
}
/* Cancelar (ou fechar) volta para a Ficha da tarefa. `voltar`: o que a Ficha abriria ao fechar (a folha de onde ela
   veio); continua valendo para ela, e vale direto quando uma das saidas e escolhida. */
function abrirExcluirSerie(id, voltar) {
  botoesMudaram();  // a folha aparece onde estava o Lixo: o segundo toque do mesmo dedo nao escolhe nada
  const op = (v, titulo, sub) => `<button type="button" class="escolha" data-acao="serie-excluir" data-id="${esc(id)}" data-v="${v}">${ICO.lixo}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  abrirFolha({
    XS: { id, voltar: voltar || null },
    aoFechar() { botoesMudaram(); abrirEdicao(id); if (voltar && folhaAtual && folhaAtual.E && folhaAtual.id === id) folhaAtual.aoFechar = voltar; },
    desenhar() {
      const it = acharItem(id), s = it && serieDoItem(it);
      return cabecalho("Excluir uma ação que se repete", "repetir") + `<p style="overflow-wrap:anywhere"><b>${esc(it ? it.titulo : "")}</b>${s ? ` <span class="etq">${esc(textoDaRegra(s.regra))}</span>` : ""}</p>
        <div class="escolhas">${op("esta", "Só esta", "As outras continuam.")}${op("proximas", "Esta e as próximas", "A repetição para antes desta; as anteriores continuam.")}${
          op("todas", "Todas", "A repetição acaba. As já concluídas ficam em Concluídos.")}</div>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button></div>`;
    },
  });
}
/* Só esta: so ela vai para o lixo. Esta e as próximas: ela e as abertas depois dela (pelo dia planejado, nunca o
   adiado), e a serie acaba no dia anterior. Todas: as abertas vao para o lixo e a serie e apagada; as concluidas
   ficam. O Desfazer devolve todas as que sairam e a serie como estava. */
function excluirDaSerie(id, modo) {
  if (toqueRepetido() || !["esta", "proximas", "todas"].includes(modo)) return;
  const it = acharItem(id);
  if (!it) return fecharFolha();
  const s = serieDoItem(it), sid = s && it.serie.id, chave = "serie." + sid, antes = s && copia(s), sairam = [];
  const avanco = "gerada." + sid, avancoAntes = sid && PV.cfg[avanco] !== undefined ? PV.cfg[avanco] : null;
  const sair = o => { sairam.push([o, o.lista]); o.lista = "lixo"; Banco.item(o); };
  if (!s || modo === "esta") sair(it);
  else if (modo === "proximas") {
    const ate = somarDias(it.serie.data, -1);
    sair(it);
    sairam.push(...lixoDepoisDe(sid, it.serie.data, it.id));
    Banco.cfg({ [chave]: Object.assign(copia(s), { ate: s.ate && s.ate < ate ? s.ate : ate }) });
  } else {
    for (const o of ocorrenciasAbertas(sid)) sair(o);
    Banco.cfg({ [chave]: null, [avanco]: null });  // a serie e o avanco da geracao dela
  }
  botoesMudaram();
  const f = folhaAtual; if (f && f.XS) f.aoFechar = f.XS.voltar;  // escolheu: volta para onde a Ficha veio, nao para a Ficha
  fecharFolha();
  brinde("Foi para o lixo.", () => {
    for (const [o, lista] of sairam) { const x = acharItem(o.id) || o; x.lista = lista; Banco.item(x); }
    if (s && modo === "proximas") Banco.cfg({ [chave]: antes });
    if (s && modo === "todas") Banco.cfg({ [chave]: antes, [avanco]: avancoAntes });
  });
}

/* ---------- triagem da caixa de entrada ---------- */
/* Dois passos. Passo 1 ("raiz"): so a escolha. Passo 2 (`Tr.passo` = hoje, proximas, aguardando, agendar, referencia):
   o essencial daquela escolha, com Voltar, Mais detalhes (abre a Ficha) e Confirmar. */
const PASSOS_DA_TRIAGEM = ["hoje", "importante", "proximas", "aguardando", "ia", "agendar", "referencia"];
const DIAS_DO_IMPORTANTE = 3;  // "importante, sem data certa": o prazo sugerido e hoje + 3 dias, editavel
/* Os campos do passo "importante": Fazer ate, Milhas (ja em 500) e, fora daqui, o Onde. So o miolo muda ao tocar numa milha. */
function camposDoImportante(Tr) {
  const prazo = String(Tr.prazo || "").slice(0, 10);
  return `<label class="campo"><span class="rotulo">Fazer até ${ajuda("importante")}</span><input type="date" id="t-prazo" value="${esc(prazo)}"></label>
    <div class="campo"><span class="rotulo">Milhas ${ajuda("milhas")}</span><div class="trilho" role="group" aria-label="Milhas">${
      MILHAS.map(m => `<button type="button" class="pilula" data-acao="dest-milhas" data-p="t" data-v="${m}" aria-pressed="${Tr.milhas === m}">${m}</button>`).join("")}</div></div>`;
}
/* Os blocos de hoje que ainda nao acabaram; vazio quando hoje nao tem grade. */
function blocosQueFaltam() {
  const bs = blocosDoDia(diaISO()), m = minDeAgora(agora());
  return bs ? bs.filter(b => minDeHora(b.fim) > m) : [];
}
const ACOES_TRIAGEM = {
  /* acende ou apaga um lugar sem redesenhar */
  "tri-ctx"(d, bt) { const Tr = folhaAtual && folhaAtual.Tr; if (Tr) marcarLugar(Tr, "ctxs", d.c, bt); },
  "ficha-ctx"(d, bt) { const E = folhaAtual && folhaAtual.E; if (E && E.ctxs) marcarLugar(E, "ctxs", d.c, bt); },
  /* marca na tela sem redesenhar: o titulo que ele esta digitando fica como esta */
  "tri-bloco"(d, bt) {
    const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
    Tr.bloco = d.v || "";
    if (bt && bt.parentElement) for (const b of bt.parentElement.querySelectorAll("[data-v]")) b.setAttribute("aria-pressed", String(b.dataset.v === Tr.bloco));
  },
  /* um atalho de agente ja usado: poe o nome no campo sem redesenhar (o pedido que ele escreveu fica) */
  "tri-agente"(d) {
    const el = document.querySelector("#folha #t-agente"); if (el) el.value = d.v || "";
  },
  "tri-sapo"(d, bt) {
    const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
    Tr.sapo = !Tr.sapo;
    if (bt) bt.setAttribute("aria-pressed", String(Tr.sapo));
  },
};
/* `feitos`: quantos ja foram decididos (a triagem que volta depois da Ficha continua a conta). */
function abrirTriagem(idInicial, feitos = 0) {
  const Tr = { feitos, passo: "raiz", ctxs: [], rota: "", sub: "", novaSub: false, milhas: null, prazo: "", bloco: "", sapo: false, atual: idInicial || null };
  const proximo = () => { const fila = abertos("entrada").reverse(); return (Tr.atual && fila.find(i => i.id === Tr.atual)) || fila[0] || null; };
  const esc2 = (ico, titulo, sub, acao, extra) => `<button class="escolha" data-acao="tri" data-o="${acao}"${extra || ""}>${ico}<span><b>${titulo}</b><small>${sub}</small></span></button>`;
  const rodape = ok => `<div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="tri" data-o="voltar">Voltar</button>
    <span style="display:flex;gap:6px;align-items:center">${ajuda("maisdetalhes")}<button class="bt" data-acao="tri" data-o="mais">Mais detalhes</button><button class="bt forte" data-acao="tri" data-o="${ok}">Confirmar</button></span></div>`;
  const pil = (acao, v, rot, on) => `<button type="button" class="pilula" data-acao="${acao}" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  const onde = () => (locais().length ? `<div class="campo"><span class="rotulo">Onde ${ajuda("contexto")}</span>${pilulasDeLugar(Tr.ctxs, "tri-ctx")}</div>` : "");
  abrirFolha({
    Tr,
    desenhar() {
      const it = proximo(), resta = abertos("entrada").length;
      if (!it) return cabecalho("Triagem") + `<div class="vazio"><b>Pista livre</b>${Tr.feitos ? `Você decidiu ${plural(Tr.feitos, "item", "itens")}. ` : ""}A caixa de entrada está vazia.</div><div class="rodape"><button class="bt forte" data-acao="fechar-folha">Fechar</button></div>`;
      Tr.atual = it.id;
      const topo = cabecalho("Triagem", "triagem") + `<div class="rotulo mono">falta${resta === 1 ? "" : "m"} ${resta}</div>
        <input type="text" id="t-titulo" value="${esc(it.titulo)}" aria-label="Texto do item">${it.nota ? `<p class="sub">${esc(it.nota)}</p>` : ""}${blocoLinks(it)}${blocoFotos(it.fotos || [], "nada")}`;
      if (Tr.passo === "dois") return topo + `<div class="rotulo">Faça agora. O relógio está contando.</div><div class="relogio" id="t-relogio">2:00</div>
        <div class="rodape"><button class="bt" data-acao="tri" data-o="nao-deu">Não deu: vira próxima ação</button><button class="bt forte" data-acao="tri" data-o="feito-ja">Feito</button></div>`;
      if (Tr.passo === "hoje") {
        const bs = blocosQueFaltam();
        return topo + `<div class="rotulo">Para hoje</div>
          ${bs.length ? `<div class="campo"><span class="rotulo">Bloco de hoje ${ajuda("bloco")}</span><div class="trilho" role="group" aria-label="Bloco de hoje">${
            pil("tri-bloco", "", "Qualquer hora", !Tr.bloco) + bs.map(b => pil("tri-bloco", b.id, `${b.inicio} ${b.nome}`, Tr.bloco === b.id)).join("")}</div></div>` : ""}
          <div class="trilho" role="group" aria-label="Sapo do dia"><button type="button" class="pilula" data-acao="tri-sapo" aria-pressed="${Tr.sapo}">Sapo do dia</button>${ajuda("sapo")}</div>
          ${onde()}${rodape("hoje-ok")}`;
      }
      if (Tr.passo === "importante") return topo + `<div class="rotulo">Importante, sem data certa</div><div class="destino" id="t-destino">${camposDoImportante(Tr)}</div>${onde()}${rodape("importante-ok")}`;
      if (Tr.passo === "proximas") return topo + `<div class="rotulo">Sem pressa</div>${onde()}${camposDeDestino("t", Tr)}${rodape("proximas-ok")}`;
      if (Tr.passo === "ia") {
        const usados = iaAgentesUsados();
        return topo + `<div class="rotulo">Agente de IA ${ajuda("ia")}</div>
          <label class="campo"><span class="rotulo">Agente</span><input type="text" id="t-agente" data-foco placeholder="Claude, ChatGPT…"></label>
          ${usados.length ? `<div class="trilho" role="group" aria-label="Agentes já usados">${usados.map(a => `<button type="button" class="pilula" data-acao="tri-agente" data-v="${esc(a)}">${esc(a)}</button>`).join("")}</div>` : ""}
          <label class="campo"><span class="rotulo">O pedido</span><textarea id="t-pedido" rows="5">${esc(iaPedidoPadrao(it))}</textarea></label>
          <label class="campo"><span class="rotulo">Prazo (opcional) ${ajuda("prazo")}</span><input type="date" id="t-prazo" value="${esc(String(Tr.prazo || "").slice(0, 10))}"></label>
          <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="t-mandei" style="width:20px;height:20px"> Já mandei ${ajuda("iajamandei")}</label>
          ${rodape("ia-ok")}`;
      }
      if (Tr.passo === "aguardando") return topo + `<label class="campo"><span class="rotulo">Esperando de quem?</span><input type="text" id="t-quem" data-foco placeholder="Nome da pessoa ou empresa"></label>${rodape("aguardando-ok")}`;
      if (Tr.passo === "agendar") return topo + `<div class="linha2"><label class="campo"><span class="rotulo">Dia ${ajuda("lembrete")}</span><input type="date" id="t-dia" min="${diaISO()}" data-foco></label>
        <label class="campo"><span class="rotulo">Hora</span><input type="time" id="t-hora"></label></div>
        <p class="sub" id="t-grade" hidden></p>
        ${caixaTipo("t", Tr.alarme)}
        ${Cap.mcp ? '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="t-agenda" checked style="width:20px;height:20px"> Pôr na Google Agenda</label>' : ""}
        ${rodape("agendar-ok")}`;
      if (Tr.passo === "referencia") return topo + `<div class="campo"><span class="rotulo">Pasta ${ajuda("ondeguardar")}</span>${camposDeDestino("t", Tr, { soPasta: true })}</div>
        <p class="sub">Sem escolha, a anotação fica em Sem pasta.</p>${rodape("referencia-ok")}`;
      return topo + `<div class="rotulo">Isto pede uma ação?</div><div class="escolhas">
        ${esc2(ICO.raio, "Faço em 2 minutos", "Então faça já, sem anotar", "dois")}
        ${esc2(ICO.hoje, "É comigo, e é para hoje", "Vai para a lista de hoje", "hoje")}
        ${esc2(ICO.estrela, "É comigo, importante, sem data certa", "Fazer o quanto antes", "importante")}
        ${esc2(ICO.acoes, "É comigo, sem pressa", "Vira próxima ação", "proximas")}
        ${esc2(ICO.pessoa, "Depende de outra pessoa", "Fica em Aguardando", "aguardando")}
        ${esc2(ICO.nuvem, "Um agente de IA pode fazer", "Você manda e acompanha", "ia")}
        ${esc2(ICO.agenda, "Tem dia e hora", "Vira compromisso", "agendar")}
        ${esc2(ICO.planos, "É um desejo com vários passos", "Vira plano de voo", "plano")}</div>
        <div class="rotulo">Não pede ação</div><div class="linha2"><button class="bt" data-acao="tri" data-o="umdia">Um dia, talvez</button><button class="bt" data-acao="tri" data-o="referencia">Anotação</button></div>
        <div class="rodape" style="justify-content:space-between"><button class="bt perigo" data-acao="tri" data-o="lixo">${ICO.lixo}Jogar fora</button><button class="bt leve" data-acao="tri" data-o="pular">Pular</button></div>`;
    },
  });
  botoesMudaram();  // a folha acabou de aparecer: um segundo toque do mesmo dedo cai aqui
}
/* Grava no item o que a escolha do passo 2 pede. `parcial` (Mais detalhes) aceita o que estiver pela metade.
   Devolve false, sem gravar, quando falta o que a escolha exige. */
async function gravarEscolhaDaTriagem(it, Tr, passo, parcial) {
  if (passo === "hoje") {
    const dia = diaISO(), bs = blocosDoDia(dia);
    it.lista = "proximas"; it.hoje = dia;
    if (Tr.bloco && !it.quando && bs && bs.some(b => b.id === Tr.bloco)) it.bloco = { dia, id: Tr.bloco };  // o horario, se houver, manda no bloco
    if (Tr.sapo) { it.sapo = true; for (const o of PV.itens.values()) if (o.id !== it.id && o.sapo && !o.feitoEm) { o.sapo = false; Banco.item(o); } }
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
  } else if (passo === "importante") {
    if (!parcial && !Tr.prazo) { brinde("Escolha a data do Fazer até."); return false; }
    it.lista = "proximas"; it.milhas = Tr.milhas || 500;
    if (Tr.prazo) it.prazo = Tr.prazo;
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
  } else if (passo === "proximas") {
    it.lista = "proximas";
    if (contextosVivos(Tr.ctxs).length) porLugares(it, contextosVivos(Tr.ctxs));
    destinoDaTriagem(it, Tr);
  } else if (passo === "ia") {
    const agente = valor("#t-agente").trim(), mandado = marcado("#t-mandei");
    if (!parcial && mandado && !agente) { brinde("Diga qual agente recebeu o pedido."); return false; }
    const pedido = valor("#t-pedido");
    iaMarcar(it, { agente, pedido: pedido.trim() === String(Tr.pedidoPadrao || "").trim() ? "" : pedido, mandado }, agora());  // intacto, acompanha o titulo editado
    if (Tr.prazo) it.prazo = Tr.prazo;
  } else if (passo === "aguardando") {
    it.lista = "aguardando"; it.quem = valor("#t-quem").trim();
  } else if (passo === "agendar") {
    const dia = valor("#t-dia"), hora = valor("#t-hora");
    if (!parcial && (!dia || !hora)) { brinde("Escolha o dia e a hora."); return false; }
    it.lista = "proximas";
    if (dia && hora) it.quando = dia + "T" + hora;
    else if (dia) it.dia = dia;  // nunca um `quando` so com o dia: sem hora, e um dia marcado
    if (it.quando && Tr.alarme !== Tr.alarmeAoAbrir) it.alarme = Tr.alarme;
    /* "Mais detalhes" nao cria o evento: a hora e o titulo ainda podem mudar na Ficha; e evento ja criado nao se cria de novo */
    if (!parcial && it.quando && !it.agenda && Cap.mcp && marcado("#t-agenda")) { try { it.agenda = await criarNaAgenda(it); } catch (e) { brinde(mensagemDaAgenda(e)); } }
  } else if (passo === "referencia") {
    destinoDaTriagem(it, Tr);
    paraAnotacao(it);
  } else return false;
  return true;
}
/* Enquanto grava (a Google Agenda pode demorar), a triagem ignora novos toques. */
function gravarComTrava(it, Tr, passo, parcial) {
  Tr.gravando = true;
  const soltar = () => { Tr.gravando = false; };
  const p = gravarEscolhaDaTriagem(it, Tr, passo, parcial);
  p.then(soltar, soltar);  // a mesma promessa: quem espera por ela continua no mesmo passo de antes
  return p;
}
const GRAVAM_NA_TRIAGEM = ["umdia", "lixo", "feito-ja", "nao-deu", "hoje-ok", "importante-ok", "proximas-ok", "aguardando-ok", "ia-ok", "agendar-ok", "referencia-ok", "mais"];
async function triar(o) {
  const Tr = folhaAtual && folhaAtual.Tr; if (!Tr) return;
  if (Tr.gravando) return;  // esperando a Google Agenda: um segundo Confirmar criaria outro evento
  if (GRAVAM_NA_TRIAGEM.includes(o) && toqueRepetido()) return;  // o segundo toque do mesmo dedo cai no botao que acabou de chegar
  const zerar = () => { Tr.passo = "raiz"; Tr.ctxs = []; Tr.rota = Tr.sub = Tr.prazo = ""; Tr.milhas = null; Tr.novaSub = false; Tr.bloco = ""; Tr.sapo = false; };  // nada do item de antes vai para o proximo
  const it = PV.itens.get(Tr.atual);
  /* sumiu ou ja foi decidido em outro aparelho com a folha aberta: nada do que esta escolhido aqui vale para ele nem para o proximo */
  if (!it || it.lista !== "entrada") {
    zerar(); Tr.atual = null; botoesMudaram();
    if (o !== "voltar" && o !== "pular") brinde("Este item já foi decidido em outro aparelho.");
    return redesenharFolha();
  }
  Tr.pedidoPadrao = iaPedidoPadrao(it);  // o que o pedido da tela trazia, do titulo de antes da edicao
  const titulo = valor("#t-titulo").trim(); if (titulo) it.titulo = titulo;
  const avancar = () => { Tr.feitos++; zerar(); Tr.atual = null; botoesMudaram(); redesenharFolha(); };
  const prazoNaTela = lerPrazo("t"); if (prazoNaTela !== undefined) Tr.prazo = prazoNaTela;
  if (o === "voltar") { zerar(); botoesMudaram(); return redesenharFolha(); }
  if (o === "pular") { const fila = abertos("entrada").reverse(), k = fila.findIndex(i => i.id === it.id); Tr.atual = (fila[k + 1] || fila[0] || {}).id || null; zerar(); botoesMudaram(); return redesenharFolha(); }
  if (o === "dois") { zerar(); Tr.passo = "dois"; botoesMudaram(); iniciarTimer(2, it.titulo, it.id); return redesenharFolha(); }
  if (o === "feito-ja") { pararTimer(); it.lista = "proximas"; it.feitoEm = agora(); destinoDaTriagem(it, Tr); Banco.item(it); return avancar(); }
  if (o === "nao-deu") { pararTimer(); it.lista = "proximas"; destinoDaTriagem(it, Tr); Banco.item(it); return avancar(); }
  if (PASSOS_DA_TRIAGEM.includes(o)) {  // passo 2: so o essencial desta escolha
    zerar(); Tr.passo = o;
    if (o === "agendar") Tr.alarme = Tr.alarmeAoAbrir = alarmeInicial(it);
    if (o === "importante") { Tr.milhas = 500; Tr.prazo = diaMais(agora(), DIAS_DO_IMPORTANTE); }
    botoesMudaram();
    return redesenharFolha();
  }
  if (o.endsWith("-ok") && PASSOS_DA_TRIAGEM.includes(o.slice(0, -3))) {
    if (!(await gravarComTrava(it, Tr, o.slice(0, -3), false))) return;
    Banco.item(it); return avancar();
  }
  if (o === "mais") {  // grava o que ja foi escolhido, abre a Ficha e, ao fechar, a triagem volta no proximo item
    const feitos = Tr.feitos + 1;
    if (!(await gravarComTrava(it, Tr, Tr.passo, true))) return;
    Banco.item(it);
    botoesMudaram();
    abrirEdicao(it.id);
    if (folhaAtual && folhaAtual.E) folhaAtual.aoFechar = () => abrirTriagem(null, feitos);
    return;
  }
  if (o === "plano") { destinoDaTriagem(it, Tr); Banco.item(it); return virarPlano(it.id); }  // ele so sai da entrada quando o plano decolar
  if (o !== "umdia" && o !== "lixo") return;
  it.lista = o;
  Banco.item(it); avancar();
}

/* ---------- timer ---------- */
let somCtx = null;
function iniciarTimer(min, titulo, item, sub) {
  tempoPendente = null;  // um "Terminou?" antigo que esperava uma folha nao pode aparecer por cima do timer novo
  try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); if (somCtx.state === "suspended") somCtx.resume(); } catch (e) { somCtx = null; }
  Banco.cfg({ timer: { fim: agora() + min * 60000, minutos: min, titulo: titulo || "", item: item || null, sub: sub || null } });
}
function pararTimer() { if (PV.cfg.timer) Banco.cfg({ timer: null }); }
function apitar() {
  if (!somCtx) return;
  try { [0, 0.35, 0.7].forEach(t => { const o = somCtx.createOscillator(), g = somCtx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(somCtx.destination);
    g.gain.setValueAtTime(0.0001, somCtx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, somCtx.currentTime + t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, somCtx.currentTime + t + 0.28);
    o.start(somCtx.currentTime + t); o.stop(somCtx.currentTime + t + 0.3); }); } catch (e) { /* sem som */ }
}
function atualizarCronometro() {
  const t = PV.cfg.timer; if (!t || !t.fim) return;
  const resta = Math.max(0, t.fim - agora()), txt = `${Math.floor(resta / 60000)}:${dois(Math.floor(resta / 1000) % 60)}`;
  for (const id of ["cronometro-t", "t-relogio"]) { const el = document.getElementById(id); if (el) el.textContent = txt; }
  if (resta <= 0) {
    apitar(); const titulo = t.titulo; pararTimer();
    avisarNoSistema(titulo ? "Tempo! " + titulo : "Tempo do timer acabou.");
    const it = t.item && acharItem(t.item), aberta = !!it && !it.feitoEm && ATIVAS.includes(it.lista);
    if (aberta && !folhaAtual) return abrirTempo(t);  // o timer carregava uma tarefa: pergunta se terminou
    if (aberta) tempoPendente = t;  // ele esta numa folha: nao a derrubo, o Tempo! abre quando ela fechar
    brinde(titulo ? `Tempo! “${String(titulo).slice(0, 40)}”` : "Tempo!");
  }
}
/* O Tempo! que esperou por uma folha aberta. So abre se a tarefa ainda estiver aberta e nada mais estiver na frente. */
let tempoPendente = null;
function abrirTempoPendente() {
  const t = tempoPendente; if (!t || folhaAtual) return;
  tempoPendente = null;
  const it = acharItem(t.item);
  if (it && !it.feitoEm && ATIVAS.includes(it.lista)) abrirTempo(t);
}

/* ---------- filtros das Proximas ---------- */
const GRUPOS_DE_FILTRO = { lista: ["fLista", ["proximas", "aguardando", "umdia"]], hora: ["fHora", ["com", "sem"]], data: ["fData", ["com", "sem"]], rota: ["fRota", null], ctx: ["ctx", null], quem: ["quem", ["eu", "ia"]] };
/* Valor desconhecido (ou de rota/local que nao existe mais) volta a Tudo. */
function mudarFiltro(grupo, v) {
  const g = GRUPOS_DE_FILTRO[grupo]; if (!g) return;
  v = String(v == null ? "" : v);
  const ok = !v || (g[1] ? g[1].includes(v) : grupo === "rota" ? v === "sem" || !!rotaPorId(v) : localVivo(v));
  T[g[0]] = ok ? v : "";
  filtrosMudaram();
}
function limparFiltros() { T.fLista = T.fHora = T.fData = T.fRota = T.ctx = T.quem = ""; filtrosMudaram(); }
function filtrosMudaram() {
  botoesMudaram();
  if (folhaAtual && folhaAtual.filtros) redesenharFolha();
  desenhar();
}
function abrirFiltros() {
  const grupo = (nome, g, atual, opcoes) => `<div class="rotulo">${nome}</div><div class="trilho lugares" role="group" aria-label="${nome}">${opcoes.map(([v, t]) => `<button class="pilula" data-acao="filtro" data-g="${g}" data-v="${esc(v)}" aria-pressed="${atual === v}">${esc(t)}</button>`).join("")}</div>`;
  abrirFolha({
    filtros: true,
    desenhar() {
      const lugares = locais().length ? grupo("Lugar", "ctx", ctxVivo(T.ctx), [["", "Qualquer"], ...locais()]) : "";
      const lista = T.sub === "todas" ? grupo("Lista", "lista", T.fLista, [["", "Todas"], ...LISTAS_DE_TODAS]) : "";
      return cabecalho("Filtrar", "filtros") + lista +
        grupo("Horário", "hora", T.fHora, [["", "Tudo"], ["com", "Com horário"], ["sem", "Sem horário"]]) +
        grupo("Data", "data", T.fData, [["", "Tudo"], ["com", "Com data"], ["sem", "Sem data"]]) +
        grupo("Categoria", "rota", rotaDoFiltro(T.fRota), [["", "Todas"], ...rotas().map(r => [r.id, r.nome]), ["sem", "Sem categoria"]]) +
        lugares +
        grupo("Quem faz", "quem", T.quem, [["", "Tudo"], ["eu", "Só eu"], ["ia", "Com IA"]]) +
        `<div class="rodape"><button class="bt" data-acao="filtro-limpar">Limpar</button><button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}

/* ---------- torre: o que faco agora ---------- */
/* A folha rola sozinha: depois de trocar o conteudo do topo, volta para cima. */
const folhaNoTopo = () => { const f = document.getElementById("folha"); if (f) f.scrollTop = 0; };
function abrirTorre() {
  const S = { min: 0, ctx: "", quem: T.quem, id: "", n: 5 };
  const TEMPOS = [[5, "5 min"], [15, "15 min"], [30, "30 min"], [60, "1 hora"], [0, "Sem limite"]];
  const semQuem = () => {
    const venceNaEntrada = abertos("entrada").filter(i => venceHoje(i, agora())), local = ctxVivo(S.ctx);
    return ordenarParaATorre([...abertos("proximas"), ...venceNaEntrada].filter(i => (!S.min || !i.minutos || i.minutos <= S.min) && cabeNoLocal(i, local)), agora());
  };
  const candidatos = () => filtroQuem(semQuem(), S.quem);
  const milhasDaFila = i => (MILHAS.includes(i.milhas) && i.milhas !== 500 ? `<span class="etq">${i.milhas} milhas</span>` : "");
  abrirFolha({
    S,
    desenhar() {
      const local = ctxVivo(S.ctx);
      const onde = `<div class="rotulo">Onde você está?</div><div class="trilho"><button class="pilula" data-acao="torre-local" data-c="" aria-pressed="${!local}">Qualquer lugar</button>${locais().map(([c, n]) => `<button class="pilula" data-acao="torre-local" data-c="${esc(c)}" aria-pressed="${local === c}">${esc(n)}</button>`).join("")}</div>`;
      const tempos = `<div class="rotulo">Quanto tempo você tem?</div><div class="trilho">${TEMPOS.map(([m, n]) => `<button class="pilula" data-acao="torre-min" data-min="${m}" aria-pressed="${S.min === m}">${n}</button>`).join("")}</div>`;
      const topo = cabecalho("Torre de controle", "torre") + onde + tempos + fileiraQuem(semQuem(), S.quem);
      const lista = candidatos(), it = lista.find(i => i.id === S.id) || lista[0];
      if (!it) {
        const nomeTempo = (TEMPOS.find(([m]) => m === S.min) || [0, ""])[1], nomeLocal = local ? nomeCtx(local) : "";
        const filtrado = !!(local || S.min || S.quem), semProximas = !abertos("proximas").length;
        const msg = `Nada para fazer${S.quem === "ia" ? " com IA" : S.quem === "eu" ? " sozinho" : ""}${nomeLocal ? " " + esc(nomeLocal.charAt(0).toLowerCase() + nomeLocal.slice(1)) : ""}${S.min ? " em " + esc(nomeTempo) : ""}.` + (filtrado ? (S.quem ? " Tente Tudo, Qualquer lugar ou mais tempo." : " Tente Qualquer lugar ou mais tempo.") : "") + (semProximas ? " Faça a triagem da caixa de entrada." : "");
        return topo + vazio("Nenhuma missão", msg);
      }
      const fila = lista.filter(i => i !== it), vistas = fila.slice(0, S.n);
      const linha = i => `<button type="button" class="fila-torre" data-acao="torre-fila" data-id="${esc(i.id)}"><span class="titulo">${esc(i.titulo) || "(sem título)"}</span><span class="meta">${etiquetas(i)}${milhasDaFila(i)}</span></button>`;
      const naFila = vistas.length ? `<div class="rotulo">Na fila</div><div class="fichas">${vistas.map(linha).join("")}</div>` +
        (fila.length > vistas.length ? `<button class="bt leve" data-acao="torre-mais">Ver mais</button>` : "") : "";
      return topo + `<div class="rotulo">Sua missão agora</div>${ficha(it, "simples")}
        <div class="rodape" style="justify-content:flex-end"><button class="bt forte" data-acao="torre-ir" data-id="${esc(it.id)}">${ICO.relogio}Começar com timer</button></div>` + naFila;
    },
  });
}

/* ---------- montar o dia 1-3-5 ---------- */
function abrirDia135() {
  const tam = i => (i.minutos >= 60 || (!i.minutos && i.importante && i.urgente) ? "g" : i.minutos && i.minutos <= 15 ? "p" : "m");
  abrirFolha({
    desenhar() {
      /* o mesmo conjunto da torre: as proximas e o que vence hoje na caixa de entrada */
      const prox = [...abertos("proximas"), ...abertos("entrada").filter(i => venceHoje(i, agora()))], hoje = prox.filter(ehDeHoje), n = t => hoje.filter(i => tam(i) === t).length;
      const dia = diaISO(), blocos = gradeDoDia(dia) || [], livre = livreNoDia(dia, agora());
      const minDe = hhmm => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + (m || 0); };
      const livreTotal = livre.geral + Object.values(livre.porContexto).reduce((s, v) => s + v, 0);
      const tarefasMin = hoje.reduce((s, i) => s + (i.minutos || 30), 0);
      const gradeHtml = (blocos.length ? `<div class="rotulo">Seu dia ${ajuda("grade")}</div><div class="fichas">${blocos.map(b => `<div class="mono" style="font-size:.85rem">${esc(b.inicio)}–${esc(b.fim)} · ${esc(b.nome)} · ${fmtHoras(minDe(b.fim) - minDe(b.inicio))}</div>`).join("")}</div>` : "") +
        `<p class="sub">Tarefas de hoje: ${fmtHoras(tarefasMin)} · Livre nos blocos de tarefas: ${fmtHoras(livreTotal)} <button class="bt leve" data-acao="grade-abrir">Editar a grade</button></p>` +
        (tarefasMin > livreTotal ? `<div class="aviso">Passa do tempo livre: o que sobrar não cabe nos blocos de hoje.</div>` : "");
      const grupo = (t, nome, teto) => { const l = prox.filter(i => tam(i) === t); return `<div class="rotulo">${nome} · <span class="mono">${n(t)}/${teto}</span></div><div class="fichas">${l.map(i => `<div class="ficha${i.sapo ? " sapo" : ""}"><button class="caixa" data-acao="dia-alternar" data-id="${i.id}" aria-label="Pôr ou tirar de hoje" aria-pressed="${marcadaParaHoje(i)}" style="color:${marcadaParaHoje(i) ? "var(--magenta)" : "var(--tinta-2)"}">${ICO.estrela}</button><button class="corpo" data-acao="dia-alternar" data-id="${i.id}"><span class="titulo">${esc(i.titulo)}</span><span class="meta">${etiquetas(i)}</span></button><span class="lado"><button data-acao="dia-sapo" data-id="${i.id}" aria-pressed="${!!i.sapo}" title="Sapo do dia" style="width:58px;font:600 .7rem var(--mono)">SAPO</button></span></div>`).join("") || '<span class="apagado" style="font-size:.9rem">Nenhuma deste tamanho.</span>'}</div>`; };
      return cabecalho("Montar o dia", "dia135") + `<p class="sub">Toque na estrela para escolher. O tamanho vem dos minutos estimados de cada ação.</p>
        ${gradeHtml}
        ${grupo("g", "1 grande (1 hora ou mais)", 1)}${grupo("m", "3 médias", 3)}${grupo("p", "5 pequenas (até 15 min)", 5)}
        <div class="rodape">${ajuda("sapo")}<button class="bt forte" data-acao="fechar-folha">Pronto</button></div>`;
    },
  });
}

/* ---------- revisao semanal ---------- */
/* Milhas feitas na ultima semana, por rota, de tudo o que foi concluido (as listas e o arquivo). Sem rota vem por ultimo. */
function milhasDaSemanaPorRota(agoraMs) {
  const corte = agoraMs - 7 * 864e5, vistos = new Set(), soma = new Map();
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (!i.feitoEm || i.feitoEm < corte || i.lista === "lixo") continue;
    const rota = rotaDoItem(i);
    soma.set(rota, (soma.get(rota) || 0) + milhasDe(i));
  }
  return [...rotas().map(r => ({ nome: r.nome, milhas: soma.get(r.id) || 0 })), ...(soma.get(null) ? [{ nome: "Sem rota", milhas: soma.get(null) }] : [])];
}
function abrirRevisao() {
  const S = {};
  abrirFolha({
    S,
    desenhar() {
      const semAcao = planosVivos().filter(semAndamento).length, parados = passosParados().reduce((n, g) => n + g.itens.length, 0);
      const passo = (n, titulo, sub, botao) => `<div class="escolha" style="grid-template-columns:34px minmax(0,1fr) auto"><span class="mono" style="font-size:1.2rem;color:var(--ceu)">${n}</span><span><b>${titulo}</b><small>${sub}</small></span>${botao}</div>`;
      const ir = (rota, sub, rot, acao) => `<button class="bt" ${acao ? `data-acao="${acao}"` : `data-ir="${rota}" data-sub="${sub || ""}" data-fecha="1"`}>${rot}</button>`;
      const semana = milhasDaSemanaPorRota(agora()), maior = Math.max(1, ...semana.map(x => x.milhas));
      const finaisParados = planosVivos().filter(p => p.final && semAndamento(p)).length, cong = congestionamento(agora());
      const equilibrio = `<div class="escolha" style="grid-template-columns:34px minmax(0,1fr)"><span class="mono" style="font-size:1.2rem;color:var(--ceu)">7</span><span><b>Equilíbrio das rotas ${ajuda("equilibrio")}</b><small>Milhas feitas nos últimos 7 dias</small>
        <div class="equilibrio">${semana.map(x => `<div class="eq-linha"><span>${esc(x.nome)}</span><div class="barra" style="width:${Math.round(x.milhas / maior * 100)}%"></div><b class="mono">${x.milhas}</b></div>`).join("")}</div>
        <small>Destinos finais sem voo andando: ${finaisParados}</small></span></div>`;
      return cabecalho("Revisão semanal", "revisao") + `<div class="escolhas">
        ${passo(1, "Esvaziar a caixa de entrada", plural(abertos("entrada").length, "item esperando", "itens esperando"), ir("", "", "Triar", "triar"))}
        ${passo(2, "Repassar as próximas ações", `${plural(abertos("proximas").length, "ação", "ações")}: alguma já foi feita ou perdeu o sentido?`, ir("acoes", "proximas", "Ver"))}
        ${passo(3, "Cobrar o que está aguardando", plural(abertos("aguardando").length, "pendência com outra pessoa", "pendências com outras pessoas") + (iaGrupos(agora()).revisar.length ? ` · ${plural(iaGrupos(agora()).revisar.length, "trabalho de agente para revisar", "trabalhos de agente para revisar")}` : ""), ir("acoes", "aguardando", "Ver"))}
        ${passo(4, "Olhar cada plano em voo", semAcao ? `${plural(semAcao, "plano está", "planos estão")} sem andamento: avião parado no ar` : "Todos os planos têm uma tarefa ou outro plano a caminho", ir("planos", "", "Ver"))}
        ${passo(5, "Decidir os passos parados", parados ? `${plural(parados, "passo parado: ficou", "passos parados: ficaram")} para depois, numa escala já concluída ou sem escala` : "Nenhum passo parado", ir("", "", "Ver", "passos-parados"))}
        ${passo(6, "Passear pelo Um dia", `${plural(abertos("umdia").length, "ideia guardada", "ideias guardadas")}: alguma amadureceu?`, ir("acoes", "umdia", "Ver"))}
        ${equilibrio}
        ${passo(8, "Congestionamento à frente", esc(cong ? textoDoCongestionamento(cong) : "Nada acumulando nos próximos 14 dias"), ir("", "", "Ver", "congestionamento"))}</div>
        <div class="rodape"><button class="bt forte" data-acao="revisao-ok">Revisão concluída</button></div>`;
    },
  });
  /* o arquivo (feitas e lixo) nao fica na memoria: busca e refaz a folha, se ela ainda for esta */
  Promise.resolve(Banco.buscarArquivo()).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); }).catch(() => {});
}

/* ---------- pequenas folhas ---------- */
/* voltar: o que abrir se ele desistir */
function confirmar(texto, rotulo, fn, voltar) {
  botoesMudaram();
  abrirFolha({ fn, aoFechar: voltar, desenhar: () => cabecalho("Confirmar") + `<p>${esc(texto)}</p><div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="confirmar-ok">${esc(rotulo)}</button></div>` });
}
function tocouEmConfirmar() { if (!toqueRepetido()) confirmarSim(); }
function confirmarSim() {
  const f = folhaAtual;
  if (!f || !f.fn) return;
  f.aoFechar = null;
  fecharFolha();
  f.fn();
}
function abrirTempestade(p) {
  abrirFolha({ desenhar: () => cabecalho("Anotar um risco", "tempestades") + `
    <label class="campo"><span class="rotulo">O que pode atrapalhar?</span><input type="text" id="s-nome" data-foco></label>
    <label class="campo"><span class="rotulo">Antes de qual escala?</span><select id="s-escala">${p.escalas.map(e => `<option value="${e.id}">${esc(e.nome.slice(0, 50))}</option>`).join("") || '<option value="">(plano sem escalas)</option>'}</select></label>
    <label class="campo"><span class="rotulo">O desvio: se acontecer, eu…</span><input type="text" id="s-b"></label>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="tempestade-salvar">Anotar</button></div>` });
}
/* A rota do plano em pilulas, como no assistente. O rumo antigo fica guardado e so aparece como dica,
   quando o plano nao tem rota e o rumo nao casa com nenhuma. Salvar grava so o que mudou na folha. */
function abrirEdicaoDoPlano(p) {
  const rota = rotaPorId(p.rota) ? p.rota : (p.rota !== "" && rotaDoRumo(p.rumo)) || "";
  const semRota = p.rota == null || (p.rota !== "" && !rotaPorId(p.rota));
  const ao = { destino: p.destino, porque: p.porque || "", data: p.data || "" };
  const PE = { id: p.id, rota, rotaAoAbrir: rota, dica: semRota && p.rumo && !rotaDoRumo(p.rumo) ? p.rumo : "", ao, campos: Object.assign({}, ao) };
  abrirFolha({
    PE,
    desenhar() {
      const pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="plano-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
      return cabecalho("Editar plano") + `
    <label class="campo"><span class="rotulo">Destino</span><input type="text" id="p-destino" value="${esc(PE.campos.destino)}"></label>
    <label class="campo"><span class="rotulo">Por que importa</span><input type="text" id="p-porque" value="${esc(PE.campos.porque)}"></label>
    <label class="campo"><span class="rotulo">Estimativa de pouso (opcional) ${ajuda("estimativa")}</span><input type="date" id="p-data" value="${esc(PE.campos.data)}"></label>
    <div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rotaPorId(PE.rota)) + rotas().map(r => pil(r.id, r.nome, PE.rota === r.id)).join("")}</div>
      ${PE.dica && !rotaPorId(PE.rota) ? `<p class="sub">Rumo antigo: “${esc(PE.dica)}”</p>` : ""}</div>
    <div class="rodape"><button class="bt" data-acao="fechar-folha">Cancelar</button><button class="bt forte" data-acao="plano-salvar">Salvar</button></div>`;
    },
  });
}
/* O que ele escreveu passa para PE antes de qualquer redesenho. */
function lerEdicaoDoPlano(PE) {
  PE.campos = { destino: valor("#p-destino"), porque: valor("#p-porque"), data: valor("#p-data") };
  return PE;
}
function salvarEdicaoDoPlano() {
  const PE = folhaAtual && folhaAtual.PE; if (!PE) return;
  const { destino, porque, data } = lerEdicaoDoPlano(PE).campos, mudou = {};
  if (destino.trim() && destino.trim() !== PE.ao.destino) mudou.destino = destino.trim();
  if (porque.trim() !== PE.ao.porque) mudou.porque = porque.trim();
  if (data !== PE.ao.data) mudou.data = data || null;
  if (PE.rota !== PE.rotaAoAbrir) mudou.rota = PE.rota;  // "" = ele escolheu Sem rota; o rumo nunca e gravado aqui
  fecharFolha();
  if (Object.keys(mudou).length) mudarPlano(PE.id, x => Object.assign(x, mudou));
}

"use strict";
/* O assistente: monta um plano de tras para frente, e um plano dentro do outro.

   Ele edita um plano de verdade, em estado "rascunho", para nada se perder:
   - W.p e uma COPIA de trabalho; W.base e como ela estava na ultima gravacao (null = o rascunho ainda
     nao existe). So grava se algo mudou: a cada botao, ao fechar ou cobrir a folha, quando a pagina sai
     da frente e numa pausa da digitacao;
   - o texto digitado e nao adicionado fica em rasc.textos e volta para o campo;
   - abrir e fechar sem mexer em nada nao cria rascunho;
   - se o plano decolar ou for apagado em outro aparelho, a folha fecha SEM gravar (conferirAssistente).
   Um botao muda de lugar a cada passo: por isso o segundo toque de um toque duplo nao conta. */

let PAUSA_PARA_GUARDAR = 800, relogioDoAssistente = 0;

/* O conteudo do plano, sem a hora e com os campos em ordem (o banco devolve os campos em outra ordem). */
const emOrdem = v => (Array.isArray(v) ? v.map(emOrdem) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, emOrdem(v[k])])) : v);
const retratoDoPlano = p => JSON.stringify(emOrdem(Object.assign({}, p, { mudado: 0 })));
/* Uma copia do rascunho com todos os campos do assistente. */
function comoRascunho(plano) {
  const p = copia(plano), rasc = p.rasc || {};
  p.chega = chegadas(p);
  completarRota(p);  // os botoes mostram o que vai ser gravado (o banco faz o mesmo), tambem ao reler o rascunho
  p.rasc = Object.assign({ passo: 1, primeira: "", hoje: true }, rasc, { textos: Object.assign({ escala: "", risco: "", desvio: "", passos: {} }, rasc.textos) });
  return p;
}
const assistenteAberto = () => (folhaAtual && folhaAtual.W) || null;
const rascunhoDoItem = itemId => [...PV.planos.values()].find(p => p.estado === "rascunho" && p.origem === itemId) || null;
/* O assistente de cima, se ainda for um rascunho (em outro aparelho, ele pode ter decolado ou sido apagado). */
const assistenteDeCima = W => W.volta.map(id => PV.planos.get(id)).filter(p => p && p.estado === "rascunho").pop() || null;

/* ---------- guardar ---------- */
function lerCamposDoAssistente(W) {
  const { p, aberta } = W, t = p.rasc.textos;
  const ler = (id, gravar) => { const el = document.querySelector("#folha #" + id); if (el) gravar(el.value, el); };
  ler("w-destino", v => { p.destino = v; });
  ler("w-porque", v => { p.porque = v; });
  ler("w-data", v => { p.data = v || null; });
  ler("w-escala", v => { t.escala = v; });
  ler("w-temp-n", v => { t.risco = v; });
  ler("w-temp-b", v => { t.desvio = v; });
  ler("w-primeira", v => { p.rasc.primeira = v; });
  ler("w-hoje", (v, el) => { p.rasc.hoje = !!el.checked; });
  const e = p.escalas.find(x => x.id === aberta);
  if (!e) return;
  ler("w-nome", v => { if (v.trim()) e.nome = v.trim(); });
  ler("w-est", v => { if (v) e.data = v; else delete e.data; });
  ler("w-passo", v => { if (v) t.passos[e.id] = v; else delete t.passos[e.id]; });
}
/* criar: cria o rascunho mesmo sem nada ter mudado (ele tocou em "Tracar a rota"). Devolve se gravou. */
/* Sem destino escrito, o que ele mudou e guardado com o ultimo destino (na tela, o campo continua vazio). */
const versaoParaGuardar = W => (W.p.destino.trim() || W.base === null ? W.p : Object.assign({}, W.p, { destino: JSON.parse(W.base).destino }));
function guardarAssistente({ criar = false } = {}) {
  clearTimeout(relogioDoAssistente);
  const W = assistenteAberto();
  if (!W || W.saiu) return false;
  lerCamposDoAssistente(W);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao), novo = W.base === null;
  if (!versao.destino.trim() || agoraEsta === (novo ? (criar ? null : W.inicial) : W.base)) return false;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
  return true;
}
function digitouNoAssistente() {
  if (!assistenteAberto()) return;
  clearTimeout(relogioDoAssistente);
  relogioDoAssistente = setTimeout(guardarAssistente, PAUSA_PARA_GUARDAR);
}
/* Chegou dado novo. O rascunho de outro aparelho so entra se aqui nada mudou desde a ultima gravacao. */
function conferirAssistente() {
  const W = assistenteAberto();
  if (!W || W.saiu || W.base === null) return;
  const daqui = PV.planos.get(W.p.id);
  if (!daqui || daqui.estado !== "rascunho") {
    W.saiu = true;
    fecharFolha();
    return brinde(daqui ? "Este plano decolou em outro aparelho." : "Este rascunho foi apagado em outro aparelho.");
  }
  const novo = comoRascunho(daqui), retrato = retratoDoPlano(novo);
  if (retrato === W.base) return;
  lerCamposDoAssistente(W);
  if (retratoDoPlano(W.p) !== W.base) return;  // ele esta escrevendo: vale o que ele fizer aqui
  W.p = novo;
  W.base = retrato;
  const foco = document.activeElement;
  redesenharFolha(foco && foco.id ? "#" + foco.id : "#nenhum");
}

/* ---------- abrir ---------- */
/* planoId: continua um rascunho. deItem: o item que vira plano (se ja ha rascunho dele, continua).
   chega: onde o plano novo chega. volta: ids dos assistentes de cima. tela: o plano em cuja tela se abriu.
   guardar: cria o rascunho ja (o destino foi digitado por ele, no "+").
   final: um destino final (sem escalas, sem tempestades); porque, rota e data vem da folha "Novo destino final". */
function abrirAssistente({ planoId, destino = "", deItem = null, chega = [], volta = [], tela = null, guardar = false, final = false, porque = "", rota = "", data = null } = {}) {
  const existente = planoId ? PV.planos.get(planoId) : deItem ? rascunhoDoItem(deItem) : null;
  if (planoId && (!existente || existente.estado !== "rascunho")) {
    if (folhaAtual) fecharFolha();
    if (!existente) return brinde("Este rascunho não existe mais.");
    T.planoAberto = planoId;
    return navegarParaPlano();
  }
  const pai = chega.length && PV.planos.get(chega[0].plano);
  /* o plano que chega leva a rota do pai, ate o "" de Sem rota (como criarVoo) */
  const p = comoRascunho(existente || novoPlano(Object.assign({ estado: "rascunho", destino, chega, rumo: pai ? pai.rumo || "" : "" }, pai && pai.rota != null ? { rota: pai.rota } : {},
    deItem ? { origem: deItem } : {}, final ? { final: true } : {}, porque ? { porque } : {}, rota ? { rota } : {}, data ? { data } : {})));
  const inicial = retratoDoPlano(p), W = { p, base: existente ? inicial : null, inicial, volta, tela, aberta: "", saiu: false, pensando: false };
  botoesMudaram();
  abrirFolha({
    W,
    antesDeFechar() { guardarAssistente(); },
    aoFechar() { if (!W.saiu && W.base !== null) brinde("Rascunho guardado."); },
    desenhar: () => desenharAssistente(W),
  });
  if (guardar) gravarAssistente(W, true);
}

/* ---------- item -> plano ---------- */
const podeVirarPlano = it => !!it && !it.feitoEm && (ATIVAS.includes(it.lista) || it.lista === "passo");
const planoQueNasceuDe = itemId => [...PV.planos.values()].find(p => p.estado === "em_voo" && p.origem === itemId) || null;
/* O item so muda quando o plano decola. Se ele ja e de um plano, o novo chega na escala dele. */
function virarPlano(itemId) {
  const it = acharItem(itemId);
  if (!podeVirarPlano(it)) { brinde("Este item já mudou em outro lugar."); return desenhar(); }
  const pai = PV.planos.get(it.plano);
  abrirAssistente({ destino: it.titulo, deItem: it.id, tela: T.rota === "planos" ? T.planoAberto : null,
    chega: pai && pai.origem !== it.id ? [{ plano: pai.id, escala: escalaValida(pai, it.escala) }] : [] });
}
/* Do "+": se ha mais do que uma linha de texto, o que foi capturado vira um item ANTES de abrir o
   assistente, e fica mesmo que ele desista do plano. Devolve o item ou null. */
function capturarComoOrigem() {
  const [titulo, ...resto] = C.texto.trim().split("\n"), nota = resto.join("\n").trim();
  const lembrete = C.tipo === "lembrete" && C.quando;
  if (!nota && !temFoto(C.fotos) && !lembrete) return null;
  const it = novoItem(Object.assign({ titulo: titulo.trim() || "Foto", nota, fotos: C.fotos.slice() },
    lembrete ? { lista: "proximas", quando: C.quando, alarme: C.alarme } : {}));
  Banco.item(it);
  itemDasFotos.set(C.fotos, it.id);
  return it;
}
function capturarPlano() {
  if (toqueRepetido()) return;
  guardarDigitado();
  if (C.tipo === "lembrete" && C.quando && !C.texto.trim() && !temFoto(C.fotos)) return brinde("Escreva alguma coisa primeiro.");
  const it = capturarComoOrigem(), destino = it ? it.titulo : C.texto.trim();
  Object.assign(C, { texto: "", fotos: [], quando: "" });
  abrirAssistente(it ? { destino, deItem: it.id } : { destino, guardar: true });
}

/* ---------- desenhar ---------- */
function desenharAssistente(W) {
  const { p } = W, passo = p.rasc.passo, final = !!p.final, passos = final ? [1, 2, 4] : [1, 2, 3, 4], cima = assistenteDeCima(W), item = p.origem && acharItem(p.origem);
  const topo = (titulo, chave) => cabecalho(titulo, chave)
    + (cima ? `<div><button class="bt leve voltar" data-acao="w-subir">${ICO.voltar}Voltar para “${esc(cima.destino)}”</button></div>` : "")
    + ondeChega(p).map(o => `<p class="sub">Este plano chega em “${esc(o.escala ? o.escala.nome : o.plano.destino)}”${o.escala ? `, do plano “${esc(o.plano.destino)}”` : ""}. ${ajuda("convergencia")}</p>`).join("")
    + (item ? `<p class="sub">Nasceu de “${esc(item.titulo)}”. O item só muda quando o plano decolar.</p>` : "")
    + `<div class="passos" aria-label="Passo ${passos.indexOf(passo) + 1} de ${passos.length}">${passos.map(n => `<i class="${n <= passo ? "ok" : ""}"></i>`).join("")}</div>`;
  const apagar = W.base === null ? "" : `<button class="bt perigo" data-acao="w-apagar">${ICO.lixo}Apagar rascunho</button>`;
  const rodape = (rotulo, acao = "w-seguir") => `<div class="rodape" style="justify-content:space-between"><button class="bt" data-acao="${passo > 1 ? "w-voltar" : "fechar-folha"}">${passo > 1 ? "Voltar" : "Fechar"}</button><button class="bt forte" data-acao="${acao}">${rotulo}</button></div>
    <div class="rodape" style="justify-content:space-between;align-items:center"><span class="sub">Tudo fica guardado como rascunho. ${ajuda("rascunho")}</span>${apagar}</div>`;
  if (passo === 1) return (final ? topo("Novo destino final", "destinofinal") : topo("Novo plano de voo", "planos")) + passoDestino(p) + rodape("Traçar a rota");
  if (passo === 2) return topo("De trás para frente", "tras") + (final ? passoDeTrasFinal(W) : passoDeTras(W)) + rodape("Daqui eu já começo");
  if (passo === 3) return topo("Tempestades", "tempestades") + passoTempestades(p) + rodape(p.tempestades.length ? "Seguir" : "Sem riscos, seguir");
  return topo("Decolagem") + passoDecolagem(p, cima) + (cima ? rodape("Guardar e voltar", "w-subir") : rodape("Decolar", "w-decolar"));
}
function passoDestino(p) {
  const rota = rotaPorId(p.rota), pil = (v, rot, on) => `<button type="button" class="pilula" data-acao="w-rota" data-v="${esc(v)}" aria-pressed="${on}">${esc(rot)}</button>`;
  return `<label class="campo"><span class="rotulo">${p.final ? "O que é chegar lá?" : "Destino: o que você deseja?"}</span><input type="text" id="w-destino" data-foco value="${esc(p.destino)}" placeholder="Ex.: loja própria vendendo sozinha"></label>
    <label class="campo"><span class="rotulo">Por que isso importa?</span><input type="text" id="w-porque" value="${esc(p.porque || "")}" placeholder="O motivo é o combustível"></label>
    <label class="campo"><span class="rotulo">Estimativa de pouso (opcional) ${ajuda("estimativa")}</span><input type="date" id="w-data" value="${esc(p.data || "")}"></label>
    <div class="campo"><span class="rotulo">Rota ${ajuda("rota")}</span><div class="trilho" role="group" aria-label="Rota">${pil("", "Sem rota", !rota) + rotas().map(r => pil(r.id, r.nome, !!rota && rota.id === r.id)).join("")}</div>
      ${!rota && p.rota !== "" && p.rumo ? `<p class="sub">Rumo antigo: “${esc(p.rumo)}”</p>` : ""}</div>`;
}
/* Destino final: so os voos que ja chegam nele, e o botao para criar mais um. Nao ha escalas nem pergunta de escala. */
function passoDeTrasFinal(W) {
  const { p } = W;
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino final</span><span class="nome">${esc(p.destino)}</span></div>${planosQueChegam(p.id).map(q => linhaDoVoo(q, p.id, null)).join("")}
    <div><button type="button" class="bt forte" data-acao="w-outro-plano" data-escala="">${ICO.planos}Que voo leva até lá?</button></div></div>
    <p class="sub">Cada voo é um plano que chega aqui. Dá para decolar sem nenhum e ligar os voos depois.</p>`;
}
function passoDeTras(W) {
  const { p, aberta } = W, t = p.rasc.textos, alvo = p.escalas[0] ? p.escalas[0].nome : p.destino;
  const voos = escalaId => planosQueChegam(p.id, escalaId).map(q => linhaDoVoo(q, p.id, escalaId)).join("");
  const outro = escalaId => `<button type="button" class="bt leve" data-acao="w-outro-plano" data-escala="${esc(escalaId || "")}">${ICO.planos}Outro plano antes</button>`;
  const elo = e => {
    const acoes = acoesDoPlano(p.id, e.id), abriu = aberta === e.id;
    return `<div class="seta">↑ logo antes</div>
      <button type="button" class="elo abre" data-acao="w-abrir" data-id="${esc(e.id)}" aria-expanded="${abriu}"><span class="nome">${esc(e.nome)}</span>
        <span class="meta">${e.data ? `<span class="etq">${esc(textoDaEstimativa(e.data))}</span>` : ""}${acoes.length ? `<span class="etq">${plural(acoes.length, "passo", "passos")}</span>` : ""}<span class="etq ceu">${abriu ? "fechar" : "detalhes"}</span></span></button>
      ${abriu ? `<div class="det"><label class="campo"><span class="rotulo">Nome da escala</span><input type="text" id="w-nome" value="${esc(e.nome)}"></label>
        <label class="campo"><span class="rotulo">Estimativa (opcional, não toca) ${ajuda("estimativa")}</span><input type="date" id="w-est" value="${esc(e.data || "")}"></label>
        ${acoes.map(i => `<div class="linha-passo"><span>${esc(i.titulo)}</span>${i.lista === "passo" ? `<button type="button" class="bt leve" data-acao="w-passo-tirar" data-id="${esc(i.id)}" aria-label="Jogar este passo no lixo">×</button>` : ""}</div>`).join("")}
        <form class="rapido" data-form="w-passo" autocomplete="off"><input type="text" id="w-passo" value="${esc(t.passos[e.id] || "")}" placeholder="Novo passo desta escala…" aria-label="Novo passo desta escala"><button class="bt" type="submit">Adicionar</button></form>
        <div class="rodape" style="justify-content:space-between">${outro(e.id)}<button type="button" class="bt perigo" data-acao="w-tirar" data-id="${esc(e.id)}">Tirar escala</button></div></div>` : ""}${voos(e.id)}`;
  };
  return `<div class="cadeia"><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div>${voos(null)}<div>${outro(null)}</div>${p.escalas.slice().reverse().map(elo).join("")}</div>
    <form data-form="w-escala" autocomplete="off" class="col"><label class="campo"><span class="pergunta">Para chegar em “${esc(alvo)}”, o que precisa estar pronto logo antes?</span>
      <input type="text" id="w-escala" data-foco value="${esc(t.escala)}" placeholder="Um resultado concreto"></label>
      <div class="av-botoes"><button class="bt forte" type="submit">É uma escala</button><button class="bt ceu" type="button" data-acao="w-outro">${ICO.planos}É outro plano</button>${ajuda("convergencia")}
      ${Cap.amostra ? `<button type="button" class="bt" data-acao="w-copiloto"${W.pensando ? " disabled" : ""}>${W.pensando ? "Copiloto pensando…" : "Copiloto: sugerir a rota"}</button>` : ""}</div></form>
    <p class="sub">Pare quando chegar em algo que dá para começar hoje.</p>`;
}
function passoTempestades(p) {
  const t = p.rasc.textos;
  return `<div class="fichas">${p.tempestades.map(s => `<div class="tempestade"><div class="ico">${ICO.nuvem}</div><div class="txt"><b>${esc(s.nome)}</b>${s.planoB ? `<small>Desvio: ${esc(s.planoB)}</small>` : ""}</div><span class="lado" style="display:flex"><button class="bt leve" data-acao="w-tirar-temp" data-id="${esc(s.id)}" aria-label="Tirar">×</button></span></div>`).join("") || vazio("Céu limpo por enquanto", "O que pode dar errado no caminho?")}</div>
    <form data-form="w-temp" autocomplete="off" class="col"><input type="text" id="w-temp-n" value="${esc(t.risco)}" placeholder="O que pode atrapalhar?" aria-label="Risco"><input type="text" id="w-temp-b" value="${esc(t.desvio)}" placeholder="Se acontecer, eu… (o desvio)" aria-label="Plano B"><div><button class="bt" type="submit">Anotar risco</button></div></form>`;
}
function passoDecolagem(p, cima) {
  const { vao, ficam } = decolamJunto(p), linhas = l => l.map(q => linhaDoVoo(q)).join("");
  return `<div class="cadeia"><div class="elo"><span class="rotulo">Hoje</span></div>${p.escalas.map(e => `<div class="seta">↓</div><div class="elo"><span class="nome">${esc(e.nome)}</span></div>`).join("")}<div class="seta">↓</div><div class="elo destino"><span class="rotulo">Destino</span><span class="nome">${esc(p.destino)}</span></div></div>
    ${cima ? `<p class="sub">Este plano decola junto com “${esc(cima.destino)}”, se tiver uma escala ou outro plano pronto chegando nele.</p>` : ""}
    ${vao.length ? `<div class="rotulo">Decolam junto</div>${linhas(vao)}` : ""}
    ${ficam.length ? `<div class="rotulo">Continuam em rascunho</div><p class="sub">Ainda não têm escala nem outro plano pronto chegando.</p>${linhas(ficam)}` : ""}
    <label class="campo"><span class="rotulo">Qual é a primeira ação, que dá para fazer já? (opcional)</span><input type="text" id="w-primeira" data-foco value="${esc(p.rasc.primeira)}" placeholder="Um passo físico: ligar, escrever, pesquisar…"></label>
    <label style="display:flex;gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="w-hoje" ${p.rasc.hoje ? "checked" : ""} style="width:20px;height:20px"> Pôr essa ação na lista de hoje</label>`;
}

/* ---------- mexer ---------- */
function adicionarPassoDigitado(W, escalaId) {
  const t = W.p.rasc.textos, texto = (t.passos[escalaId] || "").trim();
  delete t.passos[escalaId];
  if (texto) Banco.item(novoItem({ titulo: texto, lista: "passo", plano: W.p.id, escala: escalaId }));
  return !!texto;
}
function adicionarRiscoDigitado(W) {
  const t = W.p.rasc.textos, nome = t.risco.trim();
  if (!nome) return;
  W.p.tempestades.push({ id: novoId(), nome, planoB: t.desvio.trim(), escala: null, resolvida: false });
  t.risco = t.desvio = "";
}
/* Um toque no assistente: confere se ainda e um rascunho, le os campos, mexe na copia de trabalho,
   grava e redesenha. fn devolve false para nao redesenhar (os campos ficam como estao). */
function noAssistente(fn, foco) {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return;
  lerCamposDoAssistente(W);
  if (fn(W) === false || assistenteAberto() !== W) return;
  gravarAssistente(W);
  redesenharFolha(foco);
}
/* Grava a copia de trabalho como esta, sem reler os campos da tela. */
function gravarAssistente(W, criar) {
  clearTimeout(relogioDoAssistente);
  const versao = versaoParaGuardar(W), agoraEsta = retratoDoPlano(versao);
  if (W.saiu || !versao.destino.trim() || (W.base === null && !criar) || agoraEsta === W.base) return;
  Banco.plano(copia(versao));
  W.base = agoraEsta;
}
const resolvaOTexto = t => `Você escreveu “${t}”. Escolha “É uma escala” ou “É outro plano”, ou apague o texto.`;

/* Sobe o plano e os que chegam nele e ja estao prontos. Devolve os que decolaram.
   Cada um leva o seu item de origem, a sua primeira acao e o que ficou digitado. Na fila vao primeiro
   os planos: se so uma parte subir, nenhum item fica apontando para um plano que nao existe. O que se
   cria aqui tem id fixo: decolar o mesmo plano em dois aparelhos nao duplica nada. */
function decolar() {
  conferirAssistente();
  const W = assistenteAberto();
  if (!W || W.saiu || toqueRepetido()) return [];
  lerCamposDoAssistente(W);
  gravarAssistente(W, true);
  const subiram = [W.p, ...decolamJunto(W.p).vao].map(x => levantarVoo(x));
  for (const { p } of subiram) levarOrigem(p);
  for (const { p, rasc } of subiram) criarDoRascunho(p, rasc);
  W.saiu = true;
  botoesMudaram();
  fecharFolha();
  T.planoAberto = W.tela && PV.planos.has(W.tela) ? W.tela : W.p.id;
  navegarParaPlano();
  brinde("Decolagem autorizada. Boa viagem.");
  abrirVezSePendente(subiram.map(x => x.p.id));
  return subiram.map(x => x.p);
}
function levantarVoo(rascunho) {
  const p = comoRascunho(rascunho), { rasc } = p;
  p.destino = p.destino.trim();
  if (rasc.textos.risco.trim()) p.tempestades.push({ id: novoId(), nome: rasc.textos.risco.trim(), planoB: rasc.textos.desvio.trim(), escala: null, resolvida: false });
  p.tempestades.forEach((s, k) => { if (!s.escala) s.escala = (p.escalas[Math.min(p.escalas.length - 1, k + 1)] || p.escalas[0] || {}).id || null; });
  p.diario.push({ t: agora(), texto: "Plano traçado de trás para frente." });
  p.estado = "em_voo";
  delete p.rasc;
  Banco.plano(p);
  return { p, rasc };
}
function levarOrigem(p) {
  const it = p.origem && PV.itens.get(p.origem);
  if (!podeVirarPlano(it) || (it.antes && it.plano === p.id)) return;
  const outro = it.antes && PV.planos.get(it.plano);
  if (outro && outro.origem === it.id && outro.estado !== "rascunho") return;  // ja virou outro plano
  levarParaOPlano(it, p.id);
  Banco.item(it);
}
function criarDoRascunho(p, { primeira, hoje, textos }) {
  const criar = (id, titulo, campos) => { if (titulo.trim()) Banco.criarItem(novoItem(Object.assign({ id, titulo: titulo.trim(), plano: p.id }, campos))); };
  for (const [escala, texto] of Object.entries(textos.passos)) criar(`passo-${p.id}-${escala}`, texto, { lista: "passo", escala: escalaValida(p, escala) });
  criar(`passo-${p.id}`, textos.escala, { lista: "passo", escala: null });  // resposta que ele nao disse se era escala ou plano
  criar(`acao-${p.id}`, primeira, { lista: "proximas", escala: p.escalas[0] ? p.escalas[0].id : null, hoje: hoje ? diaISO() : null, importante: true });
}

const ACOES_ASSISTENTE = {
  "novo-plano"() { abrirAssistente({}); },
  "w-seguir"() {
    noAssistente(W => {
      const { p } = W, passo = p.rasc.passo;
      if (passo === 1) {
        p.destino = p.destino.trim();
        if (!p.destino) { brinde("Diga qual é o destino."); return false; }
      }
      if (passo === 2) {
        if (p.rasc.textos.escala.trim()) { gravarAssistente(W); brinde(resolvaOTexto(p.rasc.textos.escala.trim())); return false; }
        if (!p.final && !p.escalas.length && !planosQueChegam(p.id).length) { brinde("Adicione pelo menos uma escala ou outro plano antes do destino."); return false; }
        for (const id of Object.keys(p.rasc.textos.passos)) adicionarPassoDigitado(W, id);
      }
      if (passo === 3) adicionarRiscoDigitado(W);
      p.rasc.passo = p.final && passo === 2 ? 4 : Math.min(4, passo + 1);
      W.aberta = "";
      gravarAssistente(W, true);
      botoesMudaram();
    });
  },
  "w-voltar"() { noAssistente(W => { const p = W.p; p.rasc.passo = p.final && p.rasc.passo === 4 ? 2 : Math.max(1, p.rasc.passo - 1); botoesMudaram(); }); },
  "w-rota"(d) { noAssistente(W => { W.p.rota = d.v || ""; }, "#nenhum"); },
  "w-abrir"(d) { noAssistente(W => { W.aberta = W.aberta === d.id ? "" : d.id; }, "#nenhum"); },
  "w-tirar"(d) {
    noAssistente(W => {
      const k = W.p.escalas.findIndex(e => e.id === d.id);
      if (k < 0) return;
      adicionarPassoDigitado(W, d.id);
      const [escala] = W.p.escalas.splice(k, 1), id = W.p.id;
      W.aberta = "";
      brinde("Escala tirada. Os passos dela continuam no plano, sem escala.", () => mudarPlano(id, p => {
        if (!p.escalas.some(e => e.id === escala.id)) p.escalas.splice(Math.min(k, p.escalas.length), 0, escala);
      }));
    }, "#nenhum");
  },
  "w-passo-tirar"(d) { noAssistente(() => { mandarParaOLixo(d.id); }, "#nenhum"); },
  "w-tirar-temp"(d) { noAssistente(W => { W.p.tempestades = W.p.tempestades.filter(s => s.id !== d.id); }, "#nenhum"); },
  /* a resposta da pergunta e outro plano: cria ja, chegando no ponto da pergunta, e abre o assistente dele */
  "w-outro"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) { brinde("Escreva o que precisa estar pronto antes."); return false; }
      t.escala = "";
      gravarAssistente(W, true);
      const q = criarVoo(W.p.id, W.p.escalas[0] ? W.p.escalas[0].id : null, nome);
      W.saiu = true;  // ja gravado: os campos da tela nao valem mais
      abrirAssistente({ planoId: q.id, volta: [...W.volta, W.p.id], tela: W.tela });
      return false;
    });
  },
  "w-outro-plano"(d) {
    noAssistente(W => {
      gravarAssistente(W, true);
      const folha = folhaAtual;
      abrirOutroPlano(W.p.id, d.escala || null, { volta: [...W.volta, W.p.id], tela: W.tela, voltar: () => voltarAoAssistente(folha) });
      return false;
    });
  },
  "w-subir"() {
    noAssistente(W => {
      const cima = assistenteDeCima(W);
      if (!cima) return undefined;
      if (W.p.rasc.passo === 4) { for (const id of Object.keys(W.p.rasc.textos.passos)) adicionarPassoDigitado(W, id); adicionarRiscoDigitado(W); }
      gravarAssistente(W);
      W.saiu = true;
      abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela });
      return false;
    });
  },
  "w-decolar"() { decolar(); },
  "w-apagar"() {
    noAssistente(W => {
      if (W.base === null) return undefined;
      gravarAssistente(W);
      const folha = folhaAtual, id = W.p.id;
      confirmar(TEXTO_APAGAR_RASCUNHO, "Apagar rascunho", () => {
        const cima = assistenteDeCima(W);
        W.saiu = true;
        apagarPlanoInteiro(id);
        if (cima) abrirAssistente({ planoId: cima.id, volta: W.volta.slice(0, W.volta.indexOf(cima.id)), tela: W.tela }); else desenhar();
        brinde("Rascunho apagado.");
      }, () => voltarAoAssistente(folha));
      return false;
    });
  },
  "w-copiloto"() { copilotoNoAssistente(); },
};
/* Fechou a folha que estava por cima: enquanto isso, outro aparelho pode ter mexido no plano. */
function voltarAoAssistente(folha) { abrirFolha(folha); conferirAssistente(); }

const FORMS_ASSISTENTE = {
  "w-escala"() {
    noAssistente(W => {
      const t = W.p.rasc.textos, nome = t.escala.trim();
      if (!nome) return false;
      W.p.escalas.unshift({ id: novoId(), nome, feita: false });
      t.escala = "";
      gravarAssistente(W, true);
    }, "#w-escala");
    return "folha";
  },
  "w-passo"() { noAssistente(W => (W.aberta && adicionarPassoDigitado(W, W.aberta) ? undefined : false), "#w-passo"); return "folha"; },
  "w-temp"() { noAssistente(W => { adicionarRiscoDigitado(W); }, "#w-temp-n"); return "folha"; },
};

/* ---------- copiloto (so existe dentro do Claude) ---------- */
async function pedirCopiloto(destino, porque, existentes) {
  const pedido = `Você é o copiloto de um aplicativo pessoal de planejamento. O usuário quer chegar a este destino (objetivo): "${destino}".` +
    (porque ? ` Motivo: "${porque}".` : "") + (existentes.length ? ` Etapas que ele já definiu, em ordem: ${JSON.stringify(existentes)}.` : "") +
    ` Planeje DE TRÁS PARA FRENTE: parta do destino e pergunte o que precisa estar pronto logo antes, até chegar em algo que dá para começar hoje.` +
    ` Responda SOMENTE com JSON neste formato: {"escalas": ["..."], "tempestades": [{"nome": "...", "planoB": "..."}], "primeira_acao": "..."}.` +
    ` "escalas": de 3 a 6 etapas na ordem em que acontecem (da primeira até a última antes do destino), cada uma um resultado concreto com até 7 palavras, sem repetir as que ele já definiu.` +
    ` "tempestades": 2 ou 3 riscos reais do caminho, cada um com um desvio prático em "planoB". "primeira_acao": uma ação física que cabe em 15 minutos. Português do Brasil.`;
  const r = await Cap.amostra.json(pedido, { modelTier: "default" });
  const txt = v => (typeof v === "string" ? v.trim().slice(0, 120) : "");
  return {
    escalas: (Array.isArray(r && r.escalas) ? r.escalas : []).map(txt).filter(Boolean).slice(0, 6),
    tempestades: (Array.isArray(r && r.tempestades) ? r.tempestades : []).map(s => ({ nome: txt(s && s.nome), planoB: txt(s && s.planoB) })).filter(s => s.nome).slice(0, 3),
    primeira: txt(r && r.primeira_acao),
  };
}
async function copilotoNoAssistente() {
  const W = assistenteAberto();
  if (!W || !Cap.amostra) return;
  lerCamposDoAssistente(W);
  W.pensando = true;
  redesenharFolha();
  try {
    const s = await pedirCopiloto(W.p.destino, W.p.porque, W.p.escalas.map(e => e.nome));
    if (assistenteAberto() !== W || W.saiu) return;
    lerCamposDoAssistente(W);
    W.p.escalas = s.escalas.map(nome => ({ id: novoId(), nome, feita: false })).concat(W.p.escalas);
    if (!W.p.tempestades.length) W.p.tempestades = s.tempestades.map(x => Object.assign({ id: novoId(), escala: null, resolvida: false }, x));
    if (!W.p.rasc.primeira) W.p.rasc.primeira = s.primeira;
    gravarAssistente(W, true);
    brinde("O copiloto sugeriu a rota. Tire o que não fizer sentido.");
  } catch (e) { brinde(e && e.code === "rate_limited" ? "O copiloto está ocupado. Tente daqui a pouco." : "O copiloto não respondeu. Siga na mão."); }
  W.pensando = false;
  if (assistenteAberto() === W) redesenharFolha();
}
function abrirCopiloto(p) {
  const S = { estado: "pensando", sug: null, marca: {} };
  abrirFolha({
    S,
    desenhar() {
      if (S.estado === "pensando") return cabecalho("Copiloto", "copiloto") + '<div class="vazio"><b>Calculando a rota</b>O copiloto está pensando no seu destino…</div>';
      if (S.estado === "erro") return cabecalho("Copiloto", "copiloto") + '<div class="aviso">O copiloto não respondeu agora. Tente de novo em instantes.</div><div class="rodape"><button class="bt" data-acao="fechar-folha">Fechar</button></div>';
      const linha = (k, texto, sub) => `<label class="escolha" style="grid-template-columns:28px minmax(0,1fr)"><input type="checkbox" data-marca="${k}" ${S.marca[k] ? "checked" : ""} style="width:22px;height:22px"><span><b style="text-transform:none;letter-spacing:0;font-family:var(--texto)">${esc(texto)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></label>`;
      return cabecalho("Copiloto", "copiloto") + `<div class="rotulo">Escalas sugeridas</div><div class="escolhas">${S.sug.escalas.map((e, k) => linha("e" + k, e)).join("") || '<span class="apagado">Nenhuma sugestão nova.</span>'}</div>
        <div class="rotulo">Tempestades possíveis</div><div class="escolhas">${S.sug.tempestades.map((s, k) => linha("t" + k, s.nome, s.planoB ? "Desvio: " + s.planoB : "")).join("") || '<span class="apagado">Nenhuma.</span>'}</div>
        <div class="rodape"><button class="bt" data-acao="fechar-folha">Descartar</button><button class="bt forte" data-acao="copiloto-aceitar">Adicionar as marcadas</button></div>`;
    },
  });
  pedirCopiloto(p.destino, p.porque, p.escalas.map(e => e.nome)).then(s => {
    S.sug = s; S.estado = "pronto"; s.escalas.forEach((_, k) => { S.marca["e" + k] = true; }); s.tempestades.forEach((_, k) => { S.marca["t" + k] = true; });
  }).catch(() => { S.estado = "erro"; }).then(() => { if (folhaAtual && folhaAtual.S === S) redesenharFolha(); });
}

"use strict";
/* As telas dos avisos insistentes: o campo "Tipo de aviso", a lista e o editor de tipos, e o bloco
   "Nao confirmada" da tela Hoje. As regras moram em avisos.js; aqui so se desenha e se responde aos toques.

   A folha que tem o campo guarda a escolha em `alarme`: C (criar), E (ficha), VT (virar tarefa) ou Tr (triagem). */

const SO_NESTA = "__so";
const DE_FABRICA = ["lembrete", "urgente"];  // mudam e voltam ao padrao, mas nao se apagam
const NOME_DO_JEITO = { vibrar: "Só vibra", bipar: "Vibra e bipa", furar: "Fura o silencioso" };
let adiandoAviso = null;  // a tarefa que esta mostrando as opcoes de adiar
/* Toque duplo: depois de uma resposta, outra tarefa (ou outra opcao) aparece no mesmo lugar, e o
   segundo toque valeria para ela. Por isso, logo depois de os botoes mudarem, os toques nao contam. */
const ESPERA_DO_TOQUE = 500;
let botoesNaTela = "", botoesMudaramEm = 0;
const toqueRepetido = () => agora() - botoesMudaramEm < ESPERA_DO_TOQUE;

const temProprio = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
/* O que a ficha mostra para uma tarefa: com hora e sem escolha, um aviso so; sem hora, vai nascer Lembrete. */
const alarmeInicial = it => (it.alarme !== undefined && it.alarme !== null ? it.alarme : it.quando ? "um" : "lembrete");
const quandoNoCampo = q => (q && String(q).length < 16 ? String(q).slice(0, 10) + "T09:00" : String(q || "").slice(0, 16));
function ondeFicaOAlarme() {
  if (!folhaAtual) return null;
  if (folhaAtual === folhaCaptura) return { dono: C, prefixo: "c" };
  if (folhaAtual.E) return { dono: folhaAtual.E, prefixo: "e" };
  if (folhaAtual.VT) return { dono: folhaAtual.VT, prefixo: "vt" };
  return folhaAtual.Tr ? { dono: folhaAtual.Tr, prefixo: "t" } : null;
}

/* ---------- o campo ---------- */
function campoTipo(prefixo, alarme) {
  const tipos = todosOsTipos(PV.tipos), so = !!alarme && typeof alarme === "object";
  const atual = so ? SO_NESTA : alarme === undefined || alarme === null ? "um" : temProprio(tipos, alarme) ? alarme : "lembrete";
  const plano = so ? planoDoItem({ alarme }, PV.tipos) : tipos[atual];
  const opcao = (v, nome) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(nome)}</option>`;
  return `<label class="campo"><span class="rotulo">Tipo de aviso ${ajuda("tipoaviso")}</span><select id="${prefixo}-alarme" data-av-campo="${prefixo}">${
    Object.entries(tipos).map(([id, p]) => opcao(id, p.nome)).join("")}${opcao(SO_NESTA, "Só nesta tarefa…")}</select></label>
    <p class="sub av-resumo"><span>${esc(resumoDoPlano(plano))}</span>${so ? '<button type="button" class="bt leve" data-acao="av-mudar-so">Mudar</button>' : ""}</p>`;
}
const caixaTipo = (prefixo, alarme, escondida) => `<div id="${prefixo}-campo-alarme" class="campo-alarme"${escondida ? " hidden" : ""}>${campoTipo(prefixo, alarme)}</div>`;
function refazerCampoTipo() {
  const f = ondeFicaOAlarme(), el = f && document.getElementById(f.prefixo + "-campo-alarme");
  if (el) el.innerHTML = campoTipo(f.prefixo, f.dono.alarme);
}
/* Na ficha e em Virar tarefa, o tipo so faz sentido com hora. */
function acertarCampoTipo() {
  const campo = !folhaAtual ? "" : folhaAtual.E ? "#e-quando" : folhaAtual.VT ? "#vt-hora" : "";
  const el = campo && document.getElementById(folhaAtual.E ? "e-campo-alarme" : "vt-campo-alarme");
  if (el) el.hidden = !valor(campo);
}

/* Ao abrir o editor por cima de uma ficha, o que estava digitado volta depois. */
const camposDaFolha = () => [...document.querySelectorAll("#folha input[id], #folha select[id], #folha textarea[id]")].filter(el => !/-alarme$/.test(el.id));
function abrirSoNesta() {
  const f = ondeFicaOAlarme(); if (!f) return;
  const folha = folhaAtual, digitado = camposDaFolha().map(el => [el.id, el.value, el.checked]);
  const atual = planoDoItem({ alarme: f.dono.alarme }, PV.tipos) || copia(TIPOS_PADRAO.um);
  abrirEditorDeTipo({
    so: true, plano: Object.assign(atual, { nome: "Só nesta tarefa" }),
    aoSalvar(plano) { f.dono.alarme = plano; },
    voltar() {
      abrirFolha(folha);
      const agoraNaTela = new Map(camposDaFolha().map(el => [el.id, el]));
      for (const [id, v, marcadoAntes] of digitado) {
        const el = agoraNaTela.get(id); if (!el) continue;
        el.value = v; el.checked = marcadoAntes;
        if (id === "e-plano") mostrarEscalas(v);
      }
      acertarCampoTipo();
    },
  });
}

/* ---------- tela Hoje: o que ficou sem resposta ---------- */
function blocoNaoConfirmados() {
  const lista = naoConfirmados(PV.itens.values(), PV.respostas, PV.tipos, agora());
  const botoes = lista.map(i => chaveDoLembrete({ id: i.id, quando: i.quando }) + (adiandoAviso === i.id ? "+" : "")).join("|");
  if (botoes !== botoesNaTela) { if (botoesNaTela) botoesMudaramEm = agora(); botoesNaTela = botoes; }
  if (!lista.length) return "";
  const bt = (it, r, rotulo, extra, forte) => `<button class="bt${forte ? " forte" : ""}" data-acao="aviso-resp" data-id="${esc(it.id)}" data-r="${r}"${extra || ""}>${rotulo}</button>`;
  return secao(lista.length === 1 ? "Não confirmada" : "Não confirmadas", "naoconfirmada", `<div class="fichas">${lista.map(it => `<div class="av-pendente">
      <button class="corpo" data-acao="editar" data-id="${esc(it.id)}"><span class="titulo">${esc(it.titulo)}</span><span class="meta"><span class="etq amb">${esc(quandoCurto(it.quando))}</span></span></button>
      <div class="av-botoes">${adiandoAviso === it.id
        ? bt(it, "adiado", "10 min", ' data-o="10"') + bt(it, "adiado", "1 hora", ' data-o="60"') + bt(it, "adiado", "Amanhã", ' data-o="amanha"') + `<button class="bt" data-acao="aviso-horario" data-id="${esc(it.id)}">Escolher horário</button>`
        : bt(it, "feito", "Feito", "", true) + `<button class="bt" data-acao="aviso-adiar" data-id="${esc(it.id)}">Adiar</button>` + bt(it, "visto", "Visto")}</div></div>`).join("")}</div>`);
}
function responderAviso(id, resposta, opcao) {
  const it = PV.itens.get(id);
  if (!it || !it.quando) return;
  adiandoAviso = null;
  if (typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: it.id, quando: it.quando }));  // cala ja
  if (resposta === "feito") { if (!it.feitoEm) alternarConclusao(id); }
  else if (resposta === "adiado") {
    it.quando = adiarPara(it.quando, opcao, agora());
    Banco.item(it, { porAdiar: true });
    brinde(`Adiada para ${quandoCurto(it.quando)}.`);
  } else {
    Banco.resposta({ item: it.id, quando: it.quando, resposta: "visto" });
    brinde("Visto. A tarefa continua aberta.");
  }
  desenhar();
}

/* ---------- lista de tipos ---------- */
const ORDEM_DOS_TIPOS = { lembrete: 0, urgente: 1, um: 3 };
function abrirTipos() {
  abrirFolha({
    desenhar() {
      const lista = Object.entries(todosOsTipos(PV.tipos)).sort(([a, p], [b, q]) =>
        (ORDEM_DOS_TIPOS[a] ?? 2) - (ORDEM_DOS_TIPOS[b] ?? 2) || p.nome.localeCompare(q.nome, "pt-BR"));
      const linha = ([id, p]) => {
        const dentro = `${p.simbolo === "sirene" ? ICO.sirene : ICO.sino}<span><b>${esc(p.nome)}</b><small>${esc(resumoDoPlano(p))}</small></span>`;
        return id === "um" ? `<div class="escolha parada">${dentro}</div>` : `<button class="escolha" data-acao="av-editar" data-id="${esc(id)}">${dentro}</button>`;
      };
      return cabecalho("Tipos de aviso", "tipoaviso") + `<div class="escolhas">${lista.map(linha).join("")}</div>
        <p class="sub">Mudar um tipo vale para os próximos avisos. O que já está tocando continua como começou.</p>
        <div class="rodape"><button class="bt forte" data-acao="av-novo">Criar um tipo</button></div>`;
    },
  });
}

/* ---------- editor ---------- */
function graficoDoPlano(p) {
  let minuto = 0;
  const bloco = Math.min(22, Math.floor(120 / Math.max(1, ...p.passos.map(a => a.bipes))) - 2);
  return `<div class="av-seq" style="--bloco:${Math.max(3, bloco)}px" role="img" aria-label="${esc(resumoDoPlano(p))}">${p.passos.map((a, k) => {
    minuto += k ? a.espera : 0;
    return `<span class="av-col ${a.jeito}">${"<i></i>".repeat(a.jeito === "vibrar" ? 1 : a.bipes)}<b>${minuto}</b></span>`;
  }).join("")}</div>
    <p class="sub av-legenda"><span class="vibrar"><i></i>só vibra</span><span class="bipar"><i></i>respeita o silencioso</span><span class="furar"><i></i>fura o silencioso</span></p>`;
}
/* { id?, plano, aoSalvar(plano), voltar?(), so?, apagavel? } */
function abrirEditorDeTipo({ id, plano, aoSalvar, voltar, so }) {
  const Av = { id, so: !!so, plano: copia(plano), aberto: false, pergunta: null, erro: "", testando: false, aoSalvar };
  abrirFolha({
    Av,
    desenhar() {
      const p = Av.plano, fortes = p.passos.filter(a => a.jeito === "furar").length, leves = p.passos.length - fortes;
      const intervalo = p.passos.length > 1 ? p.passos[p.passos.length - 1].espera : 1;
      const faixa = (grupo, campo, rotulo, min, max, v, unidade) => `<label class="campo"><span class="rotulo av-valor">${rotulo}<b id="av-v-${campo}" data-unidade="${unidade}">${v}${unidade}</b></span>
        <input type="range" id="av-${campo}" data-av-${grupo}="${campo.replace("rep-", "")}" data-av-mostra="av-v-${campo}" min="${min}" max="${max}" value="${v}"></label>`;
      const passo = (a, k) => `<div class="av-linha"><b>${k + 1}º</b>
        <input type="number" id="av-e${k}" data-av-k="${k}" data-av-c="espera" inputmode="numeric" min="${k ? 1 : 0}" max="${LIMITES.espera}" value="${a.espera}" aria-label="Espera do ${k + 1}º aviso, em minutos"${k ? "" : " disabled"}>
        <select id="av-j${k}" data-av-k="${k}" data-av-c="jeito" aria-label="Jeito do ${k + 1}º aviso">${JEITOS.map(v => `<option value="${v}"${v === a.jeito ? " selected" : ""}>${NOME_DO_JEITO[v]}</option>`).join("")}</select>
        <input type="number" id="av-b${k}" data-av-k="${k}" data-av-c="bipes" inputmode="numeric" min="1" max="${LIMITES.bipes}" value="${a.bipes || ""}" aria-label="Bipes do ${k + 1}º aviso"${a.jeito === "vibrar" ? " disabled" : ""}>
        <button type="button" class="bt" data-acao="av-tirar" data-k="${k}" aria-label="Tirar o ${k + 1}º aviso"${p.passos.length === 1 ? " disabled" : ""}>×</button></div>`;
      const erro = Av.erro || (Av.so ? erroDoPlano(p) : "");
      return cabecalho(Av.so ? "Só nesta tarefa" : "Tipo de aviso", "tipoaviso") + `
        ${Av.so ? "" : `<label class="campo"><span class="rotulo">Nome</span><input type="text" id="av-nome" maxlength="${LIMITES.nome}" value="${esc(p.nome || "")}" placeholder="Ex.: Remédio"></label>`}
        <div><div class="rotulo">Desenho no PC</div><div class="trilho">${[["sino", "Sino"], ["sirene", "Sirene"]].map(([s, n]) =>
          `<button type="button" class="pilula" data-acao="av-simbolo" data-s="${s}" aria-pressed="${p.simbolo === s}">${n}</button>`).join("")}</div></div>
        <p class="av-total"><b>${esc(resumoDoPlano(p))}</b>${p.repetir.vezes ? `<br>Sem resposta: ${totalDeAvisos(p)} avisos em ${tempoCurto(duracaoTotal(p))}` : ""}</p>
        ${graficoDoPlano(p)}
        ${Av.pergunta ? `<div class="aviso" role="alert"><span>${Av.pergunta.texto}</span><span class="av-botoes"><button class="bt" data-acao="av-nao">Manter</button><button class="bt forte" data-acao="av-sim">${Av.pergunta.sim}</button></span></div>` : ""}
        <div class="rotulo">Ajuste rápido ${ajuda("jeitos")}</div>
        <div class="linha2">${faixa("rapido", "intervalo", "Intervalo", 1, Math.max(30, intervalo), intervalo, " min")}
          ${faixa("rapido", "suaves", "Respeitam o silencioso", fortes ? 0 : 1, Math.max(leves, Math.min(10, LIMITES.avisos - fortes)), leves, "")}
          ${faixa("rapido", "bipes", "Bipes ao furar o silencioso, até", leves ? 0 : 1, Math.max(fortes, Math.min(10, LIMITES.avisos - leves)), fortes, "")}</div>
        <button type="button" class="bt" data-acao="av-detalhes" aria-expanded="${Av.aberto}">${Av.aberto ? "Fechar o aviso por aviso" : "Ajustar aviso por aviso"}</button>
        ${Av.aberto ? `<div class="av-linhas"><div class="av-linha av-cab"><span></span><span>Espera (min)</span><span>Jeito</span><span>Bipes</span><span></span></div>${p.passos.map(passo).join("")}
          <button type="button" class="bt" data-acao="av-mais"${p.passos.length >= LIMITES.avisos ? " disabled" : ""}>Adicionar aviso</button></div>` : ""}
        <div class="rotulo">Se ninguém responder ${ajuda("repetiraviso")}</div>
        <div class="linha2">${faixa("repetir", "rep-vezes", "Repetir", 0, LIMITES.vezes, p.repetir.vezes, "×")}
          ${faixa("repetir", "rep-espera", "Depois de esperar", 1, Math.max(60, p.repetir.espera), p.repetir.espera, " min")}</div>
        ${erro ? `<div class="aviso" role="alert"><span>${esc(erro)}</span></div>` : ""}
        ${Nativo.P ? `<div class="av-botoes"><button class="bt" data-acao="av-testar">Testar</button><button class="bt" data-acao="av-parar">Parar o teste</button></div>
          <p class="sub">O teste toca a sequência de verdade, com 3 segundos entre os avisos.</p>` : ""}
        <div class="rodape" style="justify-content:space-between"><span>${Av.so || !Av.id ? "" : DE_FABRICA.includes(Av.id)
          ? '<button class="bt" data-acao="av-padrao">Voltar ao padrão</button>' : `<button class="bt perigo" data-acao="av-apagar">${ICO.lixo}Apagar</button>`}</span>
          <button class="bt forte" data-acao="av-salvar">Salvar</button></div>`;
    },
    aoFechar() {
      if (Av.testando && Nativo.P) Nativo.P.pararTeste().catch(() => {});
      if (voltar) voltar();
    },
  });
}
const editor = () => (folhaAtual && folhaAtual.Av) || null;
function guardarNomeDoTipo() {
  const Av = editor(), el = document.querySelector("#folha #av-nome");
  if (Av && !Av.so && el) Av.plano.nome = el.value;
}
function redesenharEditor(foco) { guardarNomeDoTipo(); redesenharFolha(foco || "#nenhum"); }
const entre = (v, min, max) => Math.min(max, Math.max(min, v));  // um numero enorme travava o app ao desenhar o grafico
const ajeitarEsperas = passos => passos.forEach((a, k) => { a.espera = k ? a.espera || 1 : 0; });

/* Chamada pelos ouvintes da pagina (acoes.js) em "input" e "change". */
function mudouNoAviso(el, evento) {
  const d = el.dataset || {};
  if (el.id === "e-quando" || el.id === "vt-hora") return acertarCampoTipo();
  if (d.avCampo !== undefined) {
    const f = ondeFicaOAlarme();
    if (evento !== "change" || !f) return;
    if (el.value === SO_NESTA) return abrirSoNesta();
    f.dono.alarme = el.value;
    return refazerCampoTipo();
  }
  const Av = editor(); if (!Av) return;
  if (d.avMostra && evento === "input") {  // arrastando: so mostra o numero
    const v = document.getElementById(d.avMostra);
    if (v) v.textContent = el.value + (v.dataset.unidade || "");
    return;
  }
  if (evento !== "change") return;
  const foco = el.id ? "#" + el.id : "", n = el.value === "" ? NaN : Number(el.value);
  if (d.avRapido) {
    const x = ajusteRapido(Av.plano.passos, d.avRapido, n);
    Av.pergunta = x.apaga ? { texto: "Isso apaga ajustes que você fez aviso por aviso.", sim: "Mudar mesmo assim", fazer() { Av.plano.passos = x.passos; } } : null;
    if (!x.apaga) Av.plano.passos = x.passos;
  } else if (d.avRepetir) {
    if (Number.isInteger(n)) Av.plano.repetir[d.avRepetir] = d.avRepetir === "vezes" ? entre(n, 0, LIMITES.vezes) : entre(n, 1, LIMITES.esperaRepetir);
  } else if (d.avK !== undefined) {
    const a = Av.plano.passos[Number(d.avK)]; if (!a) return;
    if (d.avC === "jeito" && JEITOS.includes(el.value)) { a.jeito = el.value; a.bipes = a.jeito === "vibrar" ? 0 : Math.max(1, a.bipes); }
    else if (d.avC === "espera" && Number.isInteger(n)) a.espera = Number(d.avK) ? entre(n, 1, LIMITES.espera) : 0;
    else if (d.avC === "bipes" && Number.isInteger(n)) a.bipes = a.jeito === "vibrar" ? 0 : entre(n, 1, LIMITES.bipes);
    Av.pergunta = null;
  } else return;
  Av.erro = "";
  redesenharEditor(foco);
}

const ACOES_AVISOS = {
  "aviso-resp"(d) { if (!toqueRepetido()) responderAviso(d.id, d.r, d.o); },
  "aviso-horario"(d) { if (!toqueRepetido()) { adiandoAviso = null; abrirQuando(d.id); } },
  "aviso-adiar"(d) { if (!toqueRepetido()) { adiandoAviso = d.id; desenhar(); } },
  "av-tipos"() { abrirTipos(); },
  "av-mudar-so"() { abrirSoNesta(); },
  "av-novo"() {
    const id = "t" + novoId();
    abrirEditorDeTipo({ plano: Object.assign(copia(TIPOS_PADRAO.lembrete), { nome: "" }), aoSalvar: p => Banco.tipo(id, p), voltar: abrirTipos });
  },
  "av-editar"(d) {
    const tipos = todosOsTipos(PV.tipos);
    if (d.id === "um" || !temProprio(tipos, d.id)) return;
    abrirEditorDeTipo({ id: d.id, plano: tipos[d.id], aoSalvar: p => Banco.tipo(d.id, p), voltar: abrirTipos });
  },
  "av-simbolo"(d) { const Av = editor(); if (Av) { Av.plano.simbolo = d.s; redesenharEditor(); } },
  "av-detalhes"() { const Av = editor(); if (Av) { Av.aberto = !Av.aberto; redesenharEditor(); } },
  "av-mais"() {
    const Av = editor(); if (!Av || Av.plano.passos.length >= LIMITES.avisos) return;
    const ultimo = Av.plano.passos[Av.plano.passos.length - 1];
    Av.plano.passos.push(Object.assign(copia(ultimo), { espera: ultimo.espera || 1 }));
    Av.erro = ""; redesenharEditor();
  },
  "av-tirar"(d) {
    const Av = editor(); if (!Av || Av.plano.passos.length <= 1) return;
    Av.plano.passos.splice(Number(d.k), 1);
    ajeitarEsperas(Av.plano.passos);
    Av.erro = ""; redesenharEditor();
  },
  "av-sim"() { const Av = editor(); if (!Av || !Av.pergunta) return; const q = Av.pergunta; Av.pergunta = null; q.fazer(); if (editor() === Av) redesenharEditor(); },
  "av-nao"() { const Av = editor(); if (Av) { Av.pergunta = null; redesenharEditor(); } },
  "av-padrao"() {
    const Av = editor(); if (!Av) return;
    Av.plano = copia(TIPOS_PADRAO[Av.id]); Av.pergunta = null; Av.erro = "";
    redesenharFolha("#nenhum");
    brinde("Voltou ao padrão. Toque em Salvar para valer.");
  },
  "av-apagar"() {
    const Av = editor(); if (!Av) return;
    Av.pergunta = { texto: "Quem usa este tipo passa a usar o Lembrete.", sim: "Apagar",
      fazer() { Banco.tipo(Av.id, Object.assign(copia(PV.tipos.get(Av.id) || Av.plano), { apagado: true })); fecharFolha(); } };
    redesenharEditor();
  },
  "av-salvar"() {
    const Av = editor(); if (!Av) return;
    guardarNomeDoTipo();
    const p = copia(Av.plano);
    if (typeof p.nome === "string") p.nome = p.nome.trim();
    delete p.mudado; delete p.apagado;
    Av.erro = validarPlano(p);
    if (Av.erro) return redesenharFolha("#nenhum");
    Av.aoSalvar(p);
    fecharFolha();
  },
  "av-testar"() {
    const Av = editor(); if (!Av || !Nativo.P) return;
    const erro = erroDoPlano(Av.plano);
    if (erro) { Av.erro = erro; return redesenharEditor(); }
    Av.testando = true;
    Nativo.P.testar({ plano: copia(Av.plano) }).catch(() => brinde("Não consegui tocar o teste agora."));
  },
  "av-parar"() { const Av = editor(); if (Av && Nativo.P) { Av.testando = false; Nativo.P.pararTeste().catch(() => {}); } },
};

"use strict";
/* O Registro (Arquivo) e o Historico (ficha): o que o banco anotou de cada criacao, mudanca e exclusao.
   As frases vem de registro.js; aqui ficam so a tela e os toques.

   Regras:
   - desenhar nunca espera a rede: so os toques (async) buscam, e redesenham quando a resposta chega;
   - todo texto que volta do banco (titulos, valores de antes e de depois) passa por esc();
   - cada linha e desenhada dentro do proprio try: uma linha estranha fica de fora e a tela continua;
   - a ordem e as paginas seguem o id (a ordem em que o banco anotou); o dia segue `em`;
   - sem banco (sem internet, previa, banco ainda sem a tabela): "O histórico aparece com internet." */

const R = { linhas: [], estado: "nada", fim: false, primeiras: new Map() };  // estado: nada | carregando | ok | sem
const REGISTRO_POR_VEZ = 100, HISTORICO_POR_ITEM = 50;
const HISTORICO_SEM_BANCO = "O histórico aparece com internet.";
let registroVez = 0, registroMais = false, historicoVez = 0;  // a leitura que vale (a mais nova) e o Ver mais no ar

const linhaDoLogValida = l => !!l && typeof l === "object" && Number.isFinite(new Date(l.em).getTime());
const diaMesDoLog = em => { const d = new Date(em); return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`; };
const dataHoraDoLog = em => diaMesDoLog(em) + " " + horaCurta(em);
const frasesEmHtml = frases => frases.map(f => `<span>${esc(f)}</span>`).join("");
const LINHA_DO_LOG = 'class="ficha" style="grid-template-columns:minmax(0,1fr);min-height:0"';

/* "14:32 · PC · site · ver no mapa"; na ficha vem com o dia: "05/12 14:32 · …" */
function topoDoLog(l, numeros, comDia) {
  const lugar = textoDoLugar(l.lugar);
  return `<span class="apagado mono" style="font-size:.82rem">${esc(comDia ? dataHoraDoLog(l.em) : horaCurta(l.em))} · ${esc(rotuloDaLinha(l, numeros))}${
    lugar ? ` · <a href="${esc(lugar.url)}" target="_blank" rel="noopener">${esc(lugar.texto)}</a>` : ""}</span>`;
}
function semInternetDoLog(l) { const s = semInternet(l); return s ? `<span class="apagado" style="font-size:.85rem">${esc(s)}</span>` : ""; }
function numerosDosAparelhos(linhas) {
  try { return numerarAparelhos((linhas || []).filter(linhaDoLogValida), R.primeiras); } catch (e) { return new Map(); }
}
/* Pergunta ao banco a primeira vez dos aparelhos que precisam de numero (dois ou mais do mesmo tipo)
   e ainda nao tem. So depois de as linhas chegarem; `depois` redesenha quando algo novo chegou. */
async function pedirPrimeirasVezes(linhas, depois) {
  let faltam;
  try { faltam = [...numerarAparelhos((linhas || []).filter(linhaDoLogValida), R.primeiras).keys()].filter(a => !R.primeiras.has(a)); } catch (e) { return; }
  if (!faltam.length) return;
  const achados = await Promise.all(faltam.map(a => Promise.resolve().then(() => Banco.primeiraVezDoAparelho(a)).catch(() => null)));
  let novo = false;
  faltam.forEach((a, k) => { if (typeof achados[k] === "number" && Number.isFinite(achados[k])) { R.primeiras.set(a, achados[k]); novo = true; } });
  if (novo) depois();
}

/* ---------- Registro (Arquivo) ---------- */
/* Le a primeira pagina (de novo, a cada entrada) ou, com `mais`, as 100 seguintes a partir da ultima. */
async function carregarRegistro(mais) {
  let antesDe = null;
  if (mais) {
    if (R.estado !== "ok" || R.fim || registroMais) return;
    antesDe = R.linhas.reduce((m, l) => (l && Number.isFinite(Number(l.id)) ? Math.min(m, Number(l.id)) : m), Infinity);
    if (!Number.isFinite(antesDe)) return;
    registroMais = true;
  } else {
    Object.assign(R, { linhas: [], estado: "carregando", fim: false });
    registroMais = false;
  }
  const vez = ++registroVez;
  let linhas = null;
  try { linhas = await Banco.historico(mais ? { antesDe, limite: REGISTRO_POR_VEZ } : { limite: REGISTRO_POR_VEZ }); } catch (e) { linhas = null; }
  if (vez !== registroVez) return;  // outra leitura comecou depois desta: vale a dela
  registroMais = false;
  if (!Array.isArray(linhas)) {
    if (mais) brinde(HISTORICO_SEM_BANCO); else R.estado = "sem";
    return desenhar();
  }
  const ja = new Set(R.linhas.map(l => l && l.id));
  R.linhas = R.linhas.concat(linhas.filter(l => !(l && ja.has(l.id))));
  R.fim = linhas.length < REGISTRO_POR_VEZ;
  R.estado = "ok";
  desenhar();
  await pedirPrimeirasVezes(R.linhas, desenhar);
}

function telaRegistro() {
  const ligado = lugarLigado();
  return `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="reg-lugar" data-acao="reg-lugar"${ligado ? " checked" : ""} style="width:20px;height:20px"> Guardar o lugar de cada mudança</label>${ajuda("lugar")}</div>
    ${ligado && Lugar.negado ? '<div class="aviso"><span>O aparelho não deixou. Libere a localização do Plano de Voo nas configurações.</span></div>' : ""}
    ${corpoDoRegistro()}`;
}
function corpoDoRegistro() {
  if (R.estado === "sem") return `<div class="vazio">${HISTORICO_SEM_BANCO}</div>`;
  if (R.estado !== "ok") return '<div class="vazio">Buscando o histórico…</div>';
  if (!R.linhas.length) return '<div class="vazio">Nada registrado ainda.</div>';
  const termo = T.busca.trim().toLowerCase(), agoraMs = agora();
  const pos = new Map(R.linhas.map((l, k) => [l, k]));
  const visiveis = R.linhas.filter(l => linhaDoLogValida(l) && !linhaDoRegistroEscondida(l) && (!termo || String(l.titulo || "").toLowerCase().includes(termo)));
  let grupos;
  try { grupos = agruparOrdem(visiveis); } catch (e) { grupos = visiveis; }
  const numeros = numerosDosAparelhos(R.linhas), dias = [];
  for (const x of grupos) {
    try {
      const dia = diaDoRegistro((x.grupo ? x.linhas[0] : x).em, agoraMs), html = linhaDoRegistro(x, pos.get(x), numeros, agoraMs);
      if (!dias.length || dias[dias.length - 1].dia !== dia) dias.push({ dia, html: [] });
      dias[dias.length - 1].html.push(html);
    } catch (e) { /* linha estranha: fica de fora */ }
  }
  const mais = R.fim ? "" : `<div><button class="bt" data-acao="reg-mais"${registroMais ? " disabled" : ""}>Ver mais</button></div>`;
  if (!dias.length) return (termo ? vazio("Nada aqui", "Nenhum item com esse texto.") : '<div class="vazio">Nada registrado ainda.</div>') + mais;
  return dias.map(d => secao(esc(d.dia), "", `<div class="fichas">${d.html.join("")}</div>`)).join("") + mais;
}
/* Uma linha: a hora, quem e onde; o titulo; as frases. Linha de item ou de plano abre ao tocar.
   A rajada de "so mudou a ordem" vira uma linha so, que nao abre nada. */
function linhaDoRegistro(x, k, numeros, agoraMs) {
  if (x.grupo) return `<div ${LINHA_DO_LOG}><div class="corpo">${topoDoLog(x.linhas[0], numeros)}<span>${esc(fraseDoGrupo(x))}</span></div></div>`;
  const l = x, atual = l.tabela === "itens" ? acharItem(l.alvo) : undefined;
  const miolo = (l.titulo ? `<span class="titulo">${esc(l.titulo)}</span>` : "") + frasesEmHtml(frasesDaLinha(l, { atual, agoraMs })) + semInternetDoLog(l);
  const abre = (l.tabela === "itens" || l.tabela === "planos") && k != null;
  return `<div ${LINHA_DO_LOG}><div class="corpo" style="padding-bottom:0">${topoDoLog(l, numeros)}</div>${
    abre ? `<button class="corpo" data-acao="reg-abrir" data-k="${k}" style="padding-top:2px">${miolo}</button>` : `<div class="corpo" style="padding-top:2px">${miolo}</div>`}</div>`;
}

/* ---------- Historico (no fim da ficha) ---------- */
/* H = { aberto, estado, linhas }, guardado em folhaAtual.H. Recolhido nao busca nada. */
function blocoHistorico(it, H) {
  const h = H || { aberto: false, estado: "nada", linhas: [] };
  const topo = `<div style="display:flex;gap:6px;align-items:center"><button type="button" class="bt leve" data-acao="hist-abrir" data-id="${esc(it.id)}" aria-expanded="${!!h.aberto}">${h.aberto ? "▾" : "▸"} Histórico</button>${ajuda("historico")}</div>`;
  return h.aberto ? topo + `<div class="fichas">${corpoDoHistorico(it, h)}</div>` : topo;
}
function corpoDoHistorico(it, h) {
  if (h.estado === "sem") return `<p class="sub">${HISTORICO_SEM_BANCO}</p>`;
  if (h.estado !== "ok") return '<p class="sub">Buscando o histórico…</p>';
  const linhas = Array.isArray(h.linhas) ? h.linhas : [];
  const criado = Number(it.criado), temCriado = Number.isFinite(criado) && criado > 0;
  const criadoAntes = () => `<p class="sub">Criado em ${esc(diaMesDoLog(criado))} às ${esc(horaCurta(criado))} (antes do registro começar)</p>`;
  /* nenhuma linha: item de antes do registro que ninguem mexeu desde entao. Se ainda esta na fila deste
     aparelho, o banco nem soube dele: ai nao ha o que dizer. */
  if (!linhas.length) return temCriado && !naFilaDoAparelho(it.id) ? criadoAntes() : '<p class="sub">Nada registrado ainda.</p>';
  const agoraMs = agora(), numeros = numerosDosAparelhos(linhas);
  const html = linhas.map(l => {
    try {
      if (!linhaDoLogValida(l)) return "";
      return `<div ${LINHA_DO_LOG}><div class="corpo">${topoDoLog(l, numeros, true)}${frasesEmHtml(frasesDaLinha(l, { atual: it, agoraMs }))}${semInternetDoLog(l)}</div></div>`;
    } catch (e) { return ""; }  // linha estranha: fica de fora
  }).join("");
  /* item de antes do registro: nenhuma linha "criou". Com 50 linhas, o "criou" pode so estar mais para tras. */
  const antes = linhas.length < HISTORICO_POR_ITEM && !linhas.some(l => l && l.acao === "criou") && temCriado ? criadoAntes() : "";
  return html + antes;
}
/* A mudanca deste item ainda espera a internet neste aparelho (a fila e lida do aparelho, sem rede). */
function naFilaDoAparelho(id) {
  try { return typeof Banco.idsPendentes === "function" && Banco.idsPendentes().includes(id); } catch (e) { return false; }
}
/* Redesenha so o bloco: refazer a ficha apagaria o que ele ja digitou nos outros campos. */
function redesenharHistorico(f) {
  if (!f || folhaAtual !== f) return;
  const el = document.getElementById("e-hist"), it = acharItem(f.id);
  if (el && it) el.innerHTML = blocoHistorico(it, f.H);
}

/* ---------- Como era: o item apagado, so para ler ---------- */
function abrirComoEra(linha) {
  const c = linha && linha.campos && typeof linha.campos === "object" ? linha.campos : {};
  const antes = k => (Array.isArray(c[k]) ? c[k][0] : null);
  const titulo = antes("titulo") != null ? antes("titulo") : linha.titulo, lista = antes("lista"), nota = antes("nota"), rota = antes("rota");
  const campo = (rotulo, valor, estilo) => `<div class="campo"><span class="rotulo">${rotulo}</span><div style="overflow-wrap:anywhere${estilo || ""}">${valor}</div></div>`;
  abrirFolha({
    comoEra: true,
    desenhar() {
      let quem = "";
      try { quem = `Apagado em ${dataHoraDoLog(linha.em)} · ${rotuloDaLinha(linha, numerosDosAparelhos(R.linhas))}`; } catch (e) { quem = ""; }
      return cabecalho("Como era", "registro") + `
        ${quem ? `<p class="sub">${esc(quem)}</p>` : ""}
        <p style="overflow-wrap:anywhere"><b>${esc(titulo == null || titulo === "" ? "(sem título)" : titulo)}</b></p>
        <div class="linha2">${campo("Lista", esc(lista ? regListaNome(lista) : "—"))}${rota ? campo("Rota", esc(nomeDaPasta(rota, antes("sub")))) : ""}</div>
        ${campo("Detalhes", nota == null || nota === "" ? "—" : esc(nota), ";white-space:pre-wrap")}
        <div class="rodape"><button class="bt" data-acao="fechar-folha">Fechar</button></div>`;
    },
  });
}

/* ---------- toques ---------- */
const ACOES_REGISTRO = {
  /* Abre (busca as 50 linhas mais novas do item) ou recolhe. A resposta so desenha se a ficha ainda for a mesma. */
  async "hist-abrir"(d) {
    const f = folhaAtual, H = f && f.H;
    if (!H || !f.E || f.id !== d.id) return;
    if (H.aberto) { H.aberto = false; return redesenharHistorico(f); }
    Object.assign(H, { aberto: true, estado: "carregando", linhas: [] });
    const vez = ++historicoVez;
    redesenharHistorico(f);
    let linhas = null;
    try { linhas = await Banco.historico({ tabela: "itens", alvo: d.id, limite: HISTORICO_POR_ITEM }); } catch (e) { linhas = null; }
    if (vez !== historicoVez || folhaAtual !== f || f.H !== H || !H.aberto) return;
    H.linhas = Array.isArray(linhas) ? linhas : [];
    H.estado = Array.isArray(linhas) ? "ok" : "sem";
    redesenharHistorico(f);
    if (H.estado === "ok") await pedirPrimeirasVezes(H.linhas, () => redesenharHistorico(f));
  },
  "reg-mais"() { return carregarRegistro(true); },
  /* Item: a ficha (o concluido e o do lixo sao buscados antes). Apagado de vez: Como era, de qualquer linha
     dele, com a linha "apagou" (a unica que traz tudo o que ele era). Plano: a tela dele. */
  async "reg-abrir"(d) {
    const l = R.linhas[Number(d.k)];
    if (!l || typeof l !== "object") return;
    if (l.tabela === "planos") return abrirPlano(l.alvo);
    if (l.tabela !== "itens") return;
    if (!acharItem(l.alvo)) { try { await Banco.buscarArquivo(); } catch (e) { /* sem rede: fica o que ha aqui */ } }
    if (acharItem(l.alvo)) return abrirEdicao(l.alvo);
    const apagou = l.acao === "apagou" ? l : R.linhas.find(x => x && x.tabela === l.tabela && x.alvo === l.alvo && x.acao === "apagou");
    if (apagou) return abrirComoEra(apagou);
    brinde("Este item não está neste aparelho agora.");
  },
  /* A chave e gravada ANTES de pedir a posicao: pedirPosicao nao pede nada com o lugar desligado. */
  async "reg-lugar"() {
    const ligar = !lugarLigado();
    Banco.cfg({ "registro.lugar": ligar });
    desenhar();
    if (!ligar) return;
    await pedirPosicao(true);  // o "nao deixou" aparece ja, e nao so na proxima mudanca
    desenhar();
  },
};

"use strict";
/* As folhas de agir na hora: "Agora" (fazer ja, com timer ou dividindo em passos) e "Tempo!" (o timer acabou:
   terminou?). Os links dos avisos abrem a Agora por abrirAgora(id). O timer carrega a tarefa (e o passo) em
   cfg.timer, entao o Tempo! sabe o que perguntar. */

const PILULAS_DE_TEMPO = [5, 15, 25, 45, 60];

/* A folha Agora: tres caminhos. A = { vista: "menu" | "tempo" | "dividir", sub: id do passo ou null, min: texto do campo } */
function abrirAgora(id) {
  const it = acharItem(id); if (!it) return;
  const A = { vista: "menu", sub: null, min: it.minutos ? String(it.minutos) : "" };
  botoesMudaram();
  abrirFolha({
    id, A,
    fazerPasso: true,  // a lista de passos desta folha leva "Fazer este" (redesenharSubtarefas)
    desenhar: () => {
      const vivo = acharItem(id); if (!vivo) return cabecalho("Agora", "agora") + `<p class="sub">Esta tarefa não está mais aqui.</p>`;
      return cabecalho("Agora", "agora") + `<p class="sub">${esc(vivo.titulo)}</p>` + corpoDaAgora(vivo, A);
    },
  });
}
function corpoDaAgora(it, A) {
  const voltar = `<div class="rodape"><button type="button" class="bt" data-acao="agora-voltar">Voltar</button></div>`;
  if (A.vista === "menu") return `<div class="av-botoes">
      <button type="button" class="bt forte" data-acao="agora-2" data-id="${esc(it.id)}">Em 2 min</button>
      <button type="button" class="bt" data-acao="agora-definir" data-id="${esc(it.id)}">Definir tempo</button>
      <button type="button" class="bt" data-acao="agora-dividir" data-id="${esc(it.id)}">Dividir</button></div>`;
  if (A.vista === "dividir") return `<div id="e-subs">${campoDeSubtarefas(it, "", true)}</div>${voltar}`;
  const passo = A.sub && subtarefasDe(it).find(s => s.id === A.sub);
  return `${passo ? `<p class="sub">Passo: ${esc(passo.texto)}</p>${blocoDetalhesDoPasso(passo)}` : ""}${camposDeTempo(A)}${voltar}`;
}
/* As pilulas e o campo de minutos. O campo e um formulario: Enter tambem comeca. */
function camposDeTempo(A) {
  const pil = m => `<button type="button" class="pilula" data-acao="agora-min" data-v="${m}" aria-pressed="${Number(A.min) === m}">${m}</button>`;
  return `<div class="trilho" role="group" aria-label="Minutos">${PILULAS_DE_TEMPO.map(pil).join("")}</div>
    <form data-form="agora-tempo"><div class="linha2"><label class="campo"><span class="rotulo">Minutos (1 a 600)</span><input type="number" id="a-min" min="1" max="600" inputmode="numeric" value="${esc(A.min)}"></label>
    <button type="submit" class="bt forte">Começar</button></div></form>`;
}
const agoraAberta = () => (folhaAtual && folhaAtual.A ? folhaAtual : null);
/* Liga o timer da folha Agora, com o tempo que esta no campo. Titulo "tarefa › passo" quando e um passo. */
function comecarDaAgora() {
  const f = agoraAberta(); if (!f || toqueRepetido()) return;
  const texto = valor("#a-min").trim(), min = Number(texto);
  if (!/^\d+$/.test(texto) || min < 1 || min > 600) { f.A.min = texto; return brinde("Digite entre 1 e 600 minutos."); }
  const it = acharItem(f.id); if (!it) return fecharFolha();
  const passo = f.A.sub && subtarefasDe(it).find(s => s.id === f.A.sub);
  iniciarTimer(min, passo ? `${it.titulo} › ${passo.texto}` : it.titulo, it.id, passo ? passo.id : null);
  fecharFolha();
  brinde(`Timer de ${min} min ligado.`);
}

/* A folha Tempo!: o timer acabou. `t` e o cfg.timer: { item, sub, titulo }. */
function abrirTempo(t) {
  const item = t.item, sub = t.sub || null;
  const it = acharItem(item), titulo = String(t.titulo || (it && it.titulo) || "a tarefa");
  const doPasso = () => { const vivo = sub && acharItem(item); return vivo ? passoDe(vivo, sub) : null; };  // o passo pode ter sido apagado com o timer correndo
  botoesMudaram();
  abrirFolha({
    item, sub, titulo,
    desenhar: () => cabecalho("Tempo!", "tempo") + `<p>Terminou ${esc(titulo)}?</p>${blocoDetalhesDoPasso(doPasso())}
      <div class="rodape"><button type="button" class="bt" data-acao="tempo-ainda-nao">Ainda não</button><button type="button" class="bt" data-acao="tempo-mais">Mais 5 min</button><button type="button" class="bt forte" data-acao="tempo-feito">Feito</button></div>`,
  });
}
const tempoAberto = () => (folhaAtual && folhaAtual.item && !folhaAtual.A ? folhaAtual : null);

/* ---------- Quando: adiar para um dia/hora de verdade ---------- */
const quandoAberto = () => (folhaAtual && folhaAtual.Q ? folhaAtual : null);
/* voltar: o que fazer ao fechar esta folha (a lista de Fim de bloco, quando foi ela que a abriu). */
function abrirQuando(id, voltar) {
  if (!acharItem(id)) return;
  botoesMudaram();
  abrirFolha({
    id, Q: true, aoFechar: voltar || null,
    desenhar: () => {
      const it = acharItem(id); if (!it) return cabecalho("Quando", "quando") + `<p class="sub">Esta tarefa não está mais aqui.</p>`;
      const noBloco = !!blocoDoItem(it, diaDeAgora(agora())), rotulo = blocoDepoisDoItem(it, agora()) ? "Próximo bloco" : "Amanhã cedo";
      return cabecalho("Quando", "quando") + `<p class="sub">${esc(it.titulo)}</p>
        <div class="av-botoes"><button type="button" class="bt forte" data-acao="quando-amanha">Amanhã</button>${noBloco ? `<button type="button" class="bt" data-acao="quando-proximo">${rotulo}</button>` : ""}</div>
        <form data-form="quando-escolher"><div class="linha2"><label class="campo"><span class="rotulo">Escolher dia e hora</span><input type="datetime-local" id="q-quando" value=""></label>
        <button type="submit" class="bt">Adiar</button></div></form>`;
    },
  });
}
/* Grava `campos` numa copia fresca do item vivo. Se ele tinha lembrete, cala o aparelho (a hora antiga) e conta como adiado. */
function gravarMudanca(id, campos) {
  const vivo = acharItem(id); if (!vivo) return false;
  const antes = vivo.quando;
  if (antes && typeof pararNoAparelho === "function") pararNoAparelho(chaveDoLembrete({ id: vivo.id, quando: antes }));
  Banco.item(Object.assign(copia(vivo), campos), { porAdiar: !!antes });
  return true;
}
/* "para onde foi", para o "Adiada para …" */
function nomeDoDestino(c) {
  if (c.quando) return quandoCurto(c.quando);
  if (c.bloco) {
    const b = (blocosDoDia(c.bloco.dia) || []).find(x => x.id === c.bloco.id);
    return (b ? b.nome : "outro bloco") + (c.bloco.dia === diaDeAgora(agora()) ? "" : " " + nomeDoDia(c.bloco.dia));
  }
  return c.dia ? nomeDoDia(c.dia) : "qualquer hora";
}
function adiarDaFolha(campos) {
  const f = quandoAberto(); if (!f || toqueRepetido()) return;
  if (!gravarMudanca(f.id, campos)) return fecharFolha();
  fecharFolha();
  brinde(`Adiada para ${nomeDoDestino(campos)}.`);
}

/* ---------- Fim de bloco: as tarefas que ficaram abertas, uma a uma ---------- */
const fimAberto = () => (folhaAtual && folhaAtual.F ? folhaAtual : null);
const abertasDoBloco = (dia, blocoId) => {
  const b = (blocosDoDia(dia) || []).find(x => x.id === blocoId);
  return b ? { bloco: b, itens: ordenarPorPontos(abertosNoBloco(dia, b), agora()) } : { bloco: null, itens: [] };
};
function abrirFimDeBloco(dia, blocoId) {
  if (!abertasDoBloco(dia, blocoId).itens.length) return brinde("Pista livre.");
  botoesMudaram();
  abrirLinhaFim(null);
  abrirFolha({
    F: { dia, blocoId },
    viva: true, reabrir: () => abrirFimDeBloco(dia, blocoId),  // o nome abre a ficha e, ao fechar, volta para esta lista
    aoFechar: () => abrirLinhaFim(null),
    desenhar: () => {
      const { bloco, itens } = abertasDoBloco(dia, blocoId);
      if (!bloco) return cabecalho("Fim de bloco", "fimdebloco");
      const prox = proximoBloco(agora());
      return cabecalho("Fim de bloco", "fimdebloco") + `<p class="sub">${esc(bloco.nome)} · ${esc(bloco.inicio)}–${esc(bloco.fim)}</p><div class="fichas">${itens.map(i => linhaFimDeBloco(i, prox, agora())).join("")}</div>`;
    },
  });
}
/* Depois de cada tarefa tratada: redesenha, ou fecha com "Pista livre." quando nao sobrou nenhuma. */
function seguirNoFim(f, texto) {
  if (abertasDoBloco(f.F.dia, f.F.blocoId).itens.length) { botoesMudaram(); redesenharFolha(); return brinde(texto); }
  fecharFolha();
  brinde("Pista livre.");
}
/* Uma tarefa do fim de bloco foi tratada: na folha, segue para a proxima; no aviso da Hoje, redesenha a tela. */
function depoisDoFim(texto) {
  abrirLinhaFim(null);
  const f = fimAberto();
  if (f) return seguirNoFim(f, texto);
  botoesMudaram(); desenhar(); brinde(texto);
}
const redesenharFim = () => { botoesMudaram(); if (fimAberto()) redesenharFolha(); else desenhar(); };
/* Dia e hora marcados a mao (fim de bloco e folha Quando): sem hora antes, solta o bloco; a estrela vai para o
   dia novo; e toca insistente: tarefa sem tipo de aviso ganha "lembrete" (sem isso, avisaria uma vez so). */
function marcarComHora(it, quando) {
  const c = estrelaNoDia(it, it.quando ? { quando } : { quando, bloco: null });
  if (it.alarme === undefined || it.alarme === null) c.alarme = "lembrete";
  return c;
}
/* O que o banner da Hoje mostra: o bloco que acabou. Sem dia/id no botao, vale o que esta pendente agora. */
function blocoDoBanner(d) {
  if (d && d.dia && d.id) return { dia: d.dia, id: d.id };
  const p = fimDeBlocoPendente(agora());
  return p ? { dia: diaDeAgora(agora()), id: p.bloco.id } : null;
}

const ACOES_AGORA = {
  "quando-amanha"() {
    const f = quandoAberto(); if (!f) return;
    const it = acharItem(f.id); if (!it) return fecharFolha();
    if (it.quando) return adiarDaFolha(estrelaNoDia(it, { quando: adiarPara(it.quando, "amanha", agora()) }));
    const dia = diaMais(agora(), 1);
    adiarDaFolha({ hoje: dia, dia, bloco: null });  // outro dia: solta o bloco, senao ainda contaria no fim do bloco de hoje
  },
  "quando-proximo"() {
    const f = quandoAberto(); if (!f) return;
    const it = acharItem(f.id); if (!it) return fecharFolha();
    /* depois do bloco da propria tarefa e ainda por acabar; sem nenhum, amanha cedo (o mesmo que o botao diz) */
    const alvo = blocoDepoisDoItem(it, agora());
    adiarDaFolha(mudarDeBloco(it, alvo ? { id: alvo.id } : "amanha", agora()));
  },
  "bloco-passar"(d) {
    if (toqueRepetido()) return;
    const alvo = blocoDoBanner(d); if (!alvo) return;
    const { itens } = abertasDoBloco(alvo.dia, alvo.id);
    let destino = "";
    for (const i of itens) { const c = mudarDeBloco(i, "proximo", agora()); if (gravarMudanca(i.id, c)) destino = nomeDoDestino(c); }
    desenhar();
    if (destino) brinde(`${itens.length === 1 ? "1 tarefa passada" : itens.length + " tarefas passadas"} para ${destino}.`);
  },
  "bloco-ver"(d) { if (toqueRepetido()) return; const alvo = blocoDoBanner(d); if (alvo) abrirFimDeBloco(alvo.dia, alvo.id); },
  /* no aviso da Hoje ou na folha Fim de bloco */
  "fim-mover"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id);
    const c = it && !it.feitoEm ? mudarDeBloco(it, d.para, agora()) : null;  // concluida em outro aparelho: nao mexe
    if (c && gravarMudanca(it.id, c)) return depoisDoFim(`Adiada para ${nomeDoDestino(c)}.`);
    redesenharFim();
  },
  "fim-dh"(d) { abrirLinhaFim(linhaFimAberta === d.id ? null : d.id); redesenharFim(); },
  "agora-2"(d) {
    if (toqueRepetido()) return;
    const it = acharItem(d.id); if (!it) return;
    iniciarTimer(2, it.titulo, it.id);
    fecharFolha();
    brinde("Timer de 2 min ligado.");
  },
  "agora-definir"() { const f = agoraAberta(); if (!f) return; f.A.vista = "tempo"; f.A.sub = null; botoesMudaram(); redesenharFolha(); },
  "agora-dividir"() { const f = agoraAberta(); if (!f) return; f.A.vista = "dividir"; f.A.sub = null; botoesMudaram(); redesenharFolha(); },
  "agora-passo"(d) { const f = agoraAberta(); if (!f) return; f.A.vista = "tempo"; f.A.sub = d.sub; botoesMudaram(); redesenharFolha(); },
  "agora-voltar"() {
    const f = agoraAberta(); if (!f) return;
    f.A.vista = f.A.vista === "tempo" && f.A.sub ? "dividir" : "menu"; f.A.sub = null; botoesMudaram(); redesenharFolha();
  },
  "agora-min"(d) {  // a pilula poe o valor no campo; o que ele ja digitou ali some, de proposito
    const f = agoraAberta(); if (!f) return;
    f.A.min = String(d.v); redesenharFolha();
  },
  "timer-passo"() {  // a barra do timer: ver o passo (nota, links, fotos) enquanto faz
    const t = PV.cfg.timer; if (!t || !t.item || !t.sub || toqueRepetido()) return;
    abrirVerPasso(t.item, t.sub);
  },
  "tempo-feito"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    const { item, sub } = f;
    fecharFolha();
    if (!sub) { alternarConclusao(item, "feita"); return; }
    if (!passoDe(acharItem(item) || {}, sub)) return brinde("Este passo não existe mais.");  // apagado com o timer correndo
    const r = mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, true, agora()));
    if (r && r.concluiu) brinde("Todos os passos feitos — tarefa concluída", () => {
      mexerNasSubtarefas(item, it => marcarSubtarefa(it, sub, false, agora()));
    });
    else if (r) brinde("Passo feito.");
  },
  "tempo-mais"() {
    const f = tempoAberto(); if (!f || toqueRepetido()) return;
    const it = acharItem(f.item);  // so religa se a tarefa ainda esta aberta (ela pode ter sido concluida enquanto a folha esperava)
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista)) return fecharFolha();
    iniciarTimer(5, f.titulo, f.item, f.sub);
    fecharFolha();
    brinde("Timer de 5 min ligado.");
  },
  "tempo-ainda-nao"() { if (tempoAberto()) fecharFolha(); },
};
const FORMS_AGORA = {
  "quando-escolher"() {
    const f = quandoAberto(); if (!f) return "folha";
    const v = valor("#q-quando").trim();
    if (!v) { brinde("Escolha o dia e a hora."); return "folha"; }
    const it = acharItem(f.id);
    if (!it) { fecharFolha(); return "folha"; }
    adiarDaFolha(marcarComHora(it, v));
    return "folha";
  },
  /* "Marcar" na linha do fim de bloco: le o proprio formulario (o aviso da Hoje e a folha podem ter a mesma linha aberta) */
  "fim-marcar"(form) {
    const it = form && form.dataset ? acharItem(form.dataset.id) : null;
    if (!it || it.feitoEm) { abrirLinhaFim(null); redesenharFim(); return "folha"; }  // sumiu ou foi concluida em outro aparelho
    const campo = n => { const el = form.querySelector(`[name="${n}"]`); return el ? String(el.value || "").trim() : ""; };
    const dia = campo("dia"), hora = campo("hora");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) { brinde("Escolha o dia e a hora."); return "folha"; }
    const quando = dia + "T" + hora;
    if (msDoQuando(quando) <= agora()) { brinde("Esse horário já passou."); return "folha"; }
    if (toqueRepetido()) return "folha";
    if (gravarMudanca(it.id, marcarComHora(it, quando))) depoisDoFim(`Adiada para ${quandoCurto(quando)}.`);
    return "folha";
  },
  "agora-tempo"() { comecarDaAgora(); return "folha"; },
};

"use strict";
/* O Plano de Voo como programa do PC. Instalado pelo aplicativo do Claude
   ("Instalar como app"), ele ganha janela e icone proprios, um icone ao lado do
   relogio, um atalho global, avisos do Windows e - o principal - recolhe as frases
   que o Ditado grava com Ctrl direito + Shift direito.

   A ponte com o Ditado e uma pasta: ele grava um arquivo por frase em
   ~/ditado/saida; aqui cada arquivo vira um item da caixa de entrada e e apagado
   so depois de salvo no banco. Fora do programa instalado (navegador, celular)
   nada disto existe e a pagina segue normal. */

const Prog = { d: null, instalado: false, podeInstalar: false, voz: "fora", erro: "", recolhidas: 0 };
const PASTA_DA_VOZ = "~/ditado/saida";
const PERMISSOES = ["full-access", "menu-bar", "shortcuts", "notifications"];
const ATALHO_CAPTURA = "Control+Alt+N";
let recolhendo = false, permissoes = {}, lembretesAvisados = new Set();

function desenharIcone() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d");
  x.fillStyle = "#b0126b"; x.beginPath(); x.arc(128, 128, 122, 0, Math.PI * 2); x.fill();
  x.translate(128, 132); x.rotate(-0.5); x.scale(8.2, 8.2); x.translate(-12, -12); x.fillStyle = "#ffffff";
  x.fill(new Path2D("M22 12c0 .8-.9 1.4-2 1.4h-5.2L9.6 21H7.4l2.4-7.6H5.6L4 15.6H2.4L3.3 12l-.9-3.6H4l1.6 2.2h4.2L7.4 3h2.2l5.2 7.6H20c1.1 0 2 .6 2 1.4z"));
  return c.toDataURL("image/png");
}
function avisarNoSistema(texto) {
  if (Prog.instalado && permissoes.notifications === "granted") Prog.d.notification.show({ body: String(texto).slice(0, 290) }).catch(() => {});
}
function trazerParaFrente() { if (Prog.instalado) Prog.d.window.show().catch(() => {}); }
/* Segundo plano: a janela some e o programa continua vivo no icone ao lado do relogio. */
function irParaSegundoPlano() {
  if (!Prog.instalado) return;
  Prog.d.window.hide().catch(() => brinde("Não consegui mandar a janela para o segundo plano."));
}
/* O Ditado abre o programa junto com o Windows e deixa um recado (a "marca") pedindo
   segundo plano. Sem recado recente, quem abriu foi o Carlos: a janela fica. */
async function conferirInicioEscondido() {
  if (Prog.voz !== "ligada" || permissoes["menu-bar"] !== "granted") return;
  const caminho = "~/ditado/iniciar-escondido.marca";
  let dado = null;
  try { dado = JSON.parse(await Prog.d.fs.readFile(caminho, "utf8")); } catch (e) { return; }
  Prog.d.fs.rm(caminho).catch(() => {});
  if (dado && agora() - Number(dado.quando) < 180000) irParaSegundoPlano();
}

function aplicarPermissoes() {
  const d = Prog.d, voz = permissoes["full-access"];
  Prog.voz = voz === "granted" ? "ligada" : voz === "denied" ? "negada" : voz === "prompt" ? "pedir" : "indisponivel";
  if (permissoes["menu-bar"] === "granted") d.tray.set({ icon: desenharIcone(), iconIsTemplate: false, toolTip: "Plano de Voo",
    menu: [{ label: "Abrir o Plano de Voo", click: trazerParaFrente }, { label: "Capturar…", click: () => { trazerParaFrente(); abrirCaptura(); } },
      { label: "Deixar em segundo plano", click: irParaSegundoPlano }] }).then(ok => { Prog.bandeja = !!ok; }).catch(() => { Prog.bandeja = false; });
  if (permissoes.shortcuts === "granted") d.globalShortcut.register(ATALHO_CAPTURA, () => { trazerParaFrente(); if (!folhaAtual) abrirCaptura(); }).catch(() => {});
  if (Prog.voz === "ligada") recolherVoz();
}
async function ligarPrograma() {
  const c = window.claude; if (!c || typeof c.use !== "function") return;
  let d = null; try { d = await c.use("desktop"); } catch (e) { d = null; }
  Prog.d = d; if (!d) return;
  if (!d.fs) { // aberto no navegador ou no painel: so da para oferecer a instalacao
    try { Prog.podeInstalar = (await d.install.state()) === "available"; } catch (e) { Prog.podeInstalar = false; }
    return desenhar();
  }
  Prog.instalado = true;
  d.app.dock.setIcon(desenharIcone()).catch(() => {});
  d.window.setOptions({ width: 1080, height: 780, minWidth: 380, minHeight: 560 }).catch(() => {});
  try { permissoes = await d.permissions.state(); } catch (e) { permissoes = {}; }
  aplicarPermissoes(); desenhar();
  conferirInicioEscondido();
  setInterval(recolherVoz, 4000);
  window.addEventListener("focus", recolherVoz);
}
/* Pede as permissoes de uma vez. So pode ser chamado a partir de um clique. */
async function pedirPermissoes() {
  if (!Prog.instalado) return;
  try { permissoes = await Prog.d.permissions.request(PERMISSOES); } catch (e) { Prog.erro = String((e && e.message) || e).slice(0, 140); }
  aplicarPermissoes(); desenhar();
  brinde(Prog.voz === "ligada" ? "Caixa de entrada por voz ligada." : "Sem a permissão, a caixa por voz fica desligada.");
}
/* Imagens coladas no botao "+" chegam como PNG ao lado do pedido. */
async function subirImagens(nomes) {
  const ids = [];
  if (!nomes.length) return ids;
  if (!Cap.fotos) throw new Error("envio de imagens indisponível nesta janela");
  for (const nome of nomes) {
    let bytes;
    try { bytes = await Prog.d.fs.readFile(PASTA_DA_VOZ + "/" + nome); }
    catch (e) { if (String(e && e.message).startsWith("ENOENT")) continue; throw e; }
    ids.push((await Cap.fotos.upload(new Blob([bytes], { type: "image/png" }))).id);
  }
  return ids;
}
async function apagarImagens(nomes) {
  for (const nome of nomes) await Prog.d.fs.rm(PASTA_DA_VOZ + "/" + nome).catch(() => {});
}

/* Um pedido vindo da pasta do Ditado: fala (Ctrl+Shift direitos) ou o botao "+" flutuante.
   Devolve quantos itens criou. Cada pedido tem id proprio, entao chegar duas vezes nao duplica. */
async function aplicarPedido(dado, nomeDoArquivo) {
  const tipo = String((dado && dado.tipo) || "entrada");
  const texto = dado && typeof dado.texto === "string" ? dado.texto.trim() : "";
  const base = "voz-" + String((dado && dado.id) || nomeDoArquivo).replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  const criado = Date.parse(dado && dado.quando) || agora();
  if (tipo === "timer") {
    const min = Math.max(1, Math.min(600, Number(dado.minutos) || 25));
    iniciarTimer(min, texto); return 0;
  }
  if (tipo === "abrir") {
    trazerParaFrente();
    if (dado.tela === "plano") abrirAssistente({});
    else if (dado.tela === "torre") abrirTorre();
    return 0;
  }
  const imagens = Array.isArray(dado && dado.imagens)
    ? dado.imagens.filter(n => typeof n === "string" && /^[A-Za-z0-9-]+\.png$/.test(n)).slice(0, 5) : [];
  if (!texto && !imagens.length) return 0;
  const item = (id, titulo, campos) => novoItem(Object.assign({ id, titulo: titulo.slice(0, 280), nota: titulo.length > 280 ? titulo : "", origem: "voz", criado }, campos));
  if (tipo === "despejo") {
    let n = 0;
    const linhas = texto.split(/\n+/).map(l => l.trim()).filter(Boolean).slice(0, 50);
    for (let k = 0; k < linhas.length; k++) {
      const id = base + "-" + k;
      if (!(await Banco.existeItem(id))) { await Banco.gravarItem(item(id, linhas[k], { criado: criado + k })); n++; }
    }
    return n;
  }
  if (await Banco.existeItem(base)) { await apagarImagens(imagens); return 0; }
  const campos = { entrada: {}, tarefa: { lista: "proximas" }, hoje: { lista: "proximas", hoje: diaISO() },
    lembrete: { lista: "proximas", quando: typeof dado.lembrete === "string" ? dado.lembrete.slice(0, 16) : null } }[tipo] || {};
  campos.fotos = await subirImagens(imagens); // falha aqui deixa o pedido na pasta: tenta de novo daqui a pouco
  await Banco.gravarItem(item(base, texto || "Imagem colada", campos));
  await apagarImagens(imagens);
  return 1;
}

async function recolherVoz() {
  if (recolhendo || Prog.voz !== "ligada" || !PV.pronto || PV.local) return;
  recolhendo = true;
  const d = Prog.d; let novas = 0;
  try {
    let nomes = [];
    try { nomes = (await d.fs.readdir(PASTA_DA_VOZ)).filter(e => e.isFile && e.name.endsWith(".json")).map(e => e.name).sort(); }
    catch (e) { if (!String(e && e.message).startsWith("ENOENT")) throw e; } // pasta ainda nao existe: nada falado
    for (const nome of nomes.slice(0, 25)) {
      const caminho = PASTA_DA_VOZ + "/" + nome;
      let dado; try { dado = JSON.parse(await d.fs.readFile(caminho, "utf8")); } catch (e) { continue; }
      novas += await aplicarPedido(dado, nome.slice(0, -5));
      await d.fs.rm(caminho).catch(() => {}); // so depois de salvo; se o carteiro do Ditado ja apagou, tudo bem
    }
    Prog.erro = "";
  } catch (e) {
    Prog.erro = String((e && e.message) || e).slice(0, 140);
    if (Prog.erro.startsWith("EPERM")) { permissoes["full-access"] = "prompt"; Prog.voz = "pedir"; }
  }
  recolhendo = false;
  if (novas) { Prog.recolhidas += novas; desenhar(); }
}
/* Lembrete com dia e hora: avisa quando chega a hora, se a pagina estiver aberta. */
function conferirLembretes() {
  if (!PV.pronto) return;
  const agoraMs = agora();
  for (const i of PV.itens.values()) {
    if (!i.quando || i.feitoEm || !ATIVAS.includes(i.lista) || lembretesAvisados.has(i.id + i.quando)) continue;
    const t = new Date(i.quando).getTime();
    if (t <= agoraMs && agoraMs - t < 5 * 60000) {
      lembretesAvisados.add(i.id + i.quando); brinde("Lembrete: " + i.titulo); avisarNoSistema("Lembrete: " + i.titulo);
      desenhar();  // a tela Hoje passa a mostrar "Nao confirmada"
    } else if (t <= agoraMs) lembretesAvisados.add(i.id + i.quando);
  }
}

function blocoPrograma() {
  let corpo;
  if (Prog.instalado) {
    const estado = { ligada: "ligada", pedir: "aguardando a sua permissão", negada: "bloqueada nas permissões do programa", indisponivel: "indisponível nesta janela" }[Prog.voz] || "desligada";
    corpo = `<p class="sub">Programa instalado. Caixa de entrada por voz: <b>${estado}</b>${Prog.recolhidas ? ` · ${plural(Prog.recolhidas, "frase recolhida", "frases recolhidas")} nesta sessão` : ""}.</p>
      ${Prog.voz === "ligada" ? `<p class="sub">Em qualquer programa: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. <span class="mono">Ctrl+Alt+N</span> abre a captura por escrito.</p>` : ""}
      ${Prog.voz === "ligada" ? '<div><button class="bt" data-acao="segundo-plano">Deixar em segundo plano</button></div><p class="sub">Em segundo plano a janela some e o programa continua no ícone do avião, ao lado do relógio. O Ditado abre o programa junto com o Windows, já em segundo plano.</p>' : ""}
      ${Prog.voz === "pedir" ? '<div><button class="bt forte" data-acao="ligar-voz">Ligar a caixa de entrada por voz</button></div>' : ""}
      ${Prog.voz === "negada" ? '<div><button class="bt" data-acao="permissoes-programa">Abrir as permissões</button></div>' : ""}
      ${Prog.erro ? `<div class="aviso"><span>Detalhe técnico: ${esc(Prog.erro)}</span></div>` : ""}`;
  } else if (Prog.podeInstalar) {
    corpo = `<p class="sub">Instale o Plano de Voo como programa: janela e ícone próprios, e a caixa de entrada por voz.</p><div><button class="bt forte" data-acao="instalar-programa">Instalar como programa</button></div>`;
  } else {
    corpo = `<p class="sub">No PC, use o programa <b>Plano de Voo (Artifact)</b>, que fica no Menu Iniciar e na Área de Trabalho: janela própria e ícone ao lado do relógio.</p>
      <p class="sub">Caixa de entrada por voz: com o programa ligado no PC, segure <span class="mono">Ctrl direito + Shift direito</span> em qualquer programa, fale e solte.${Prog.recolhidas ? ` ${plural(Prog.recolhidas, "frase recebida", "frases recebidas")} nesta sessão.` : ""}</p>`;
  }
  return secao("Programa no PC", "programa", corpo);
}
function dicaDeVoz() {
  if (!Prog.instalado) {
    const noPC = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    return noPC ? `<p class="sub">Por voz, de qualquer programa do PC: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>` : "";
  }
  if (Prog.voz === "ligada") return `<p class="sub">Por voz, de qualquer programa: segure <span class="mono">Ctrl direito + Shift direito</span>, fale e solte. ${ajuda("voz")}</p>`;
  if (Prog.voz === "pedir") return `<div class="aviso"><span>A caixa de entrada por voz precisa da sua permissão.</span><span style="display:flex;gap:6px;align-items:center">${ajuda("voz")}<button class="bt forte" data-acao="ligar-voz">Ligar</button></span></div>`;
  return "";
}

/* Recebedor de frases ditadas, para quando o programa NAO esta instalado (janela
   do navegador ou do aplicativo do Claude). O Ditado preenche o campo escondido
   #voz-texto pela acessibilidade do Windows, com {"id","texto","quando"}, e aperta
   #voz-anotar. A resposta volta no proprio campo: "OK:<id>" ou "ERRO:<motivo>" -
   e so depois de salvo de verdade, porque o Ditado apaga a frase da fila ao ler OK. */
async function receberFraseDitada() {
  const campo = document.getElementById("voz-texto"); if (!campo) return;
  let dado; try { dado = JSON.parse(campo.value); } catch (e) { campo.value = "ERRO:formato"; return; }
  const texto = String((dado && dado.texto) || "").trim(), bruto = String((dado && dado.id) || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
  if (!texto || !bruto) { campo.value = "ERRO:vazio"; return; }
  if (!PV.pronto) { campo.value = "ERRO:carregando"; return; }
  campo.value = "AGUARDE:" + bruto;
  try {
    const id = "voz-" + bruto;
    if (!(await Banco.existeItem(id))) await Banco.gravarItem(novoItem({ id, titulo: texto.slice(0, 280), nota: texto.length > 280 ? texto : "", origem: "voz", criado: Date.parse(dado.quando) || agora() }));
    campo.value = "OK:" + bruto; Prog.recolhidas++; desenhar();
  } catch (e) { campo.value = "ERRO:banco"; }
}

"use strict";
/* O Plano de Voo dentro do app Android. Fora do app (PC, navegador) nada daqui roda.

   Quem manda no login, no app, e o lado Android (Plano.token): assim a pagina e o conferidor de
   fundo nao giram a chave de acesso um contra o outro. A pagina so pede o token quando precisa.

   Daqui a pagina conta ao Android, a cada mudanca (juntando 2 s), quais lembretes armar, quantos
   itens sao para hoje (widget) e quando o timer acaba. E recebe dele os atalhos (widget, botao da
   barra, atalhos do icone). Os avisos insistentes tocam no Android (Insistencia.java): a pagina manda
   os lembretes com o plano pronto, pede para parar o que terminou e mostra as respostas dadas na
   notificacao. O "Compartilhar -> Caixa de entrada" e todo do Android (Entrada.java):
   ele grava direto no banco e so avisa a pagina para buscar de novo. */

const MAX_ALARMES = 200;  // o Android recusa app com alarmes demais; os 200 mais proximos bastam
const DISPENSA_AJUSTES = "pv:ajustes-dispensado", FOTOS_PENDENTES = "pv:fotos-pendentes";

/* ---------- funcoes puras (testadas) ---------- */
/* O mesmo que Agenda.lembreteDoItem, no Android. */
function lembreteDoItem(i, tipos) {
  return { id: String(i.id), titulo: String(i.titulo || "Lembrete").slice(0, 120), quando: msDoQuando(i.quando), quandoTexto: String(i.quando || ""),
    alarme: assinaturaDoAlarme(i.alarme), plano: planoDoItem(i, tipos), escolhido: (i.marcas && i.marcas.quando) || i.criado || 0 };
}
/* lembretes = os que ainda vao tocar; vencidos = a hora ja passou (ate 12 h), tem sequencia e ninguem respondeu. */
function planejarLembretes(itens, agoraMs, tipos, respostas) {
  const todos = [...itens].filter(i => i && !i.feitoEm && i.quando && ATIVAS.includes(i.lista)).map(i => [i, lembreteDoItem(i, tipos)])
    .filter(([, l]) => l.quando >= 0).sort(([, a], [, b]) => a.quando - b.quando);
  return {
    lembretes: todos.filter(([, l]) => l.quando > agoraMs).slice(0, MAX_ALARMES).map(([, l]) => l),
    vencidos: todos.filter(([i, l]) => l.quando <= agoraMs && agoraMs - l.quando <= JANELA_DO_AVISO && l.plano && escolhidoAntes(i)
      && !respostas.has(chaveDoLembrete({ id: i.id, quando: i.quando }))).slice(0, MAX_ALARMES).map(([, l]) => l),
  };
}

/* A sessao que o banco usa quando a pagina roda no app: tudo passa pelo Android. */
function sessaoNativa(P, cfg) {
  const pronto = cfg ? Promise.resolve(P.configurar(cfg)).catch(() => {}) : Promise.resolve();
  return {
    async obter() {
      await pronto;
      const s = await P.sessao();
      // o id do aparelho guardado pelo Android (app 1.7+) vale tambem para a pagina (lugar.js)
      if (s && s.aparelho) { try { guardarAparelho(s.aparelho); } catch (e) { /* sem ele, a pagina usa o dela */ } }
      return s && s.entrou ? { usuario: s.usuario, email: s.email || "" } : null;
    },
    async enviarCodigo(email) { await pronto; await P.enviarCodigo({ email }); },
    async confirmarCodigo(email, codigo) { await pronto; await P.entrar({ email, codigo }); },
    async sair() { await P.sair(); },
    /* sem token, o pedido FALHA (vira "sem conexao") em vez de ir sem login e voltar vazio */
    async token() {
      await pronto;
      const r = await P.token();
      if (!r || !r.token) throw Object.assign(new Error("sem sessão no celular"), { semSessao: true });  // falha de rede chega como rejeicao, sem a marca
      return r.token;
    },
  };
}

/* ---------- o app ---------- */
function pluginDoApp() {
  const c = typeof window !== "undefined" && window.Capacitor;
  return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Plano ? c.Plugins.Plano : null;
}
const Nativo = { P: null, App: null, espera: null, ultimo: "", link: null, estado: null, itemDoEndereco: null,
  tentouLerEm: 0,   // a ultima leitura do banco pedida por um aviso tocando: no maximo uma a cada 30 s
  voltouEm: 0,      // quando o app abriu ou voltou para a frente
  respostasLidas: false };  // nada e agendado antes de saber o que foi respondido na notificacao

function ligarNativo() {
  const P = pluginDoApp(); if (!P) return;
  Nativo.P = P; Nativo.App = window.Capacitor.Plugins.App || null;
  Nativo.voltouEm = Date.now();
  document.documentElement.classList.add("no-app");
  if (Nativo.App) {
    Nativo.App.addListener("appUrlOpen", ev => { Nativo.link = ev && ev.url; tentarPendentes(); });
    Nativo.App.getLaunchUrl().then(r => { if (r && r.url) { Nativo.link = r.url; tentarPendentes(); } }).catch(() => {});
  }
  P.addListener("entrou", aoChegarCompartilhado);  // o icone "Caixa de entrada" gravou um item por fora da pagina
  P.addListener("respondeu", aoResponderNaNotificacao);
  lerRespostasDoAparelho();
  lerEstado();
  document.addEventListener("visibilitychange", () => aoMudarVisibilidade(document.visibilityState));
  window.addEventListener("online", () => subirFotosPendentes());
}
function aoChegarCompartilhado() { if (PV.pronto) Banco.voltouRede(); }
function aoMudarVisibilidade(estado) {
  if (estado === "hidden") { clearTimeout(Nativo.espera); enviarAoAndroid(); return; }  // o Android pode congelar a pagina logo
  if (estado === "visible") {
    Nativo.ultimo = ""; Nativo.tentouLerEm = 0; Nativo.voltouEm = Date.now(); Nativo.respostasLidas = false;
    lerRespostasDoAparelho(); lerEstado(); subirFotosPendentes(); }    // o conferidor pode ter mexido nos alarmes
}
/* As respostas dadas na notificacao (as que esperam para subir e as das ultimas 24 h). */
async function lerRespostasDoAparelho() {
  try {
    const r = await Nativo.P.respostasPendentes();
    Banco.respostasDoAparelho((r && r.respostas) || []);
  } catch (e) { /* segue com o que tem: pior seria nao agendar nada */ }
  Nativo.respostasLidas = true;
  avisarAndroid();
}
function aoResponderNaNotificacao(d) {
  Banco.respostasDoAparelho((d && d.respostas) || []);
  if (PV.pronto) Banco.voltouRede();
}
/* Cala um lembrete neste celular, agora. Fora do app, nao faz nada. */
function pararNoAparelho(chave) {
  if (!Nativo.P || !Nativo.P.parar) return;
  try { Promise.resolve(Nativo.P.parar({ chaves: [chave] })).catch(() => {}); } catch (e) { /* o proximo conciliar tenta de novo */ }
}
/* Confere o que esta tocando no celular com o que a pagina sabe. Se os dados nao acabaram de vir do
   banco, le antes; sem conseguir, so vale o que mudou aqui (ver provaDeFim, em avisos.js). */
async function conciliarNoAparelho() {
  const P = Nativo.P;
  if (!P || !P.tocando || !PV.pronto) return;
  try {
    const tocando = ((await P.tocando()) || {}).avisos || [];
    if (!tocando.length) return;
    /* Sem internet, a leitura falha e redesenha a tela, e cada desenho chama esta funcao de novo: sem
       este limite, viraria uma repeticao sem fim enquanto o aviso tocasse (achado da revisao de 30/11). */
    if (!Banco.dadosFrescos() && Date.now() - Nativo.tentouLerEm >= VALIDADE_DOS_DADOS) {
      Nativo.tentouLerEm = Date.now();
      await Banco.atualizar();
    }
    const decisoes = provaDeFim(tocando, PV.itens, PV.respostas, Banco.dadosFrescos(), Banco.idsPendentes());
    const parar = tocando.filter((t, k) => decisoes[k] === "para").map(chaveDoLembrete);
    if (parar.length) await P.parar({ chaves: parar });
    for (const t of tocando.filter((_, k) => decisoes[k] === "troca"))
      await P.trocar({ chave: chaveDoLembrete(t), lembrete: lembreteDoItem(PV.itens.get(t.item), PV.tipos) });
  } catch (e) { /* sem prova, segue tocando */ }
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
  if (!PV.pronto || !Nativo.respostasLidas) return;
  conciliarNoAparelho();
  const { lembretes, vencidos } = planejarLembretes(PV.itens.values(), Date.now(), PV.tipos, PV.respostas);
  const paraHojeN = paraHoje().filter(i => !i.feitoEm).length;
  const t = PV.cfg.timer, timer = t && t.fim > Date.now() ? { quando: t.fim, titulo: String(t.titulo || ""), item: t.item || "", sub: t.sub || "" } : { quando: 0, titulo: "", item: "", sub: "" };
  /* o app 1.5 nao tem o metodo blocos: so manda se existir */
  const blocos = Nativo.P.blocos ? finsDeBlocoParaOAparelho(Date.now()) : null;
  const pendentes = Banco.idsPendentes();  // sem internet: o conferidor de fundo respeita a pagina nesses
  /* sem ter lido o banco desde que abriu, a copia daqui pode ser velha: o Android nao troca a lista inteira */
  const leuBanco = PV.leuEm >= Nativo.voltouEm;
  const marca = JSON.stringify([lembretes, vencidos, paraHojeN, timer, pendentes, leuBanco, blocos]);
  if (marca === Nativo.ultimo) return;
  Nativo.ultimo = marca;
  Nativo.P.agendar({ lembretes, vencidos, paraHoje: paraHojeN, pendentes, leuBanco }).catch(() => { Nativo.ultimo = ""; });
  Nativo.P.timer(timer).catch(() => { Nativo.ultimo = ""; });
  if (blocos) { try { Promise.resolve(Nativo.P.blocos({ fins: blocos })).catch(() => { Nativo.ultimo = ""; }); } catch (e) { Nativo.ultimo = ""; } }
}

/* O link espera a conta abrir; sem conta, e descartado. */
function tentarPendentes() {
  if (!Nativo.link) return;
  if (PV.precisaEntrar) { Nativo.link = null; return; }
  if (!PV.pronto) return;
  const link = Nativo.link;
  Nativo.link = null;
  abrirLinkDoApp(link);
}
function abrirLinkDoApp(url) {
  const m = /^planodevoo:\/\/([a-z]+)\/?(?:\?(.*))?$/i.exec(String(url || ""));
  if (!m) return;
  const rota = m[1].toLowerCase(), tipo = new URLSearchParams(m[2] || "").get("tipo");
  if (rota === "hoje" || rota === "entrada") { if (folhaAtual) fecharFolha(); navegar(rota); return; }
  if (rota === "item") {
    const ped = lerPedido(new URLSearchParams(m[2] || ""));
    if (ped) abrirPedido(ped);
    else { if (folhaAtual) fecharFolha(); navegar("hoje"); }
    return;
  }
  if (rota === "bloco") {
    const b = blocoDoLink(new URLSearchParams(m[2] || ""));
    if (folhaAtual) fecharFolha();
    navegar("hoje");
    if (b) abrirFimDeBloco(b.dia, b.id);
    return;
  }
  if (rota === "captura") abrirCaptura(TIPOS.some(([k]) => k === tipo) ? tipo : "entrada");
}
/* Links de acao: o id e o sub usam o mesmo padrao; q e um quando (dia ou dia+hora); acao fora da lista vira null. */
const ACOES_DO_LINK = ["agora", "quando", "fim-timer"];
const ID_DO_LINK = /^[\w.:-]{1,100}$/;
function lerPedido(params) {
  const id = params.get("id");
  if (!id || !ID_DO_LINK.test(id)) return null;
  const acao = params.get("acao"), q = params.get("q"), sub = params.get("sub");
  return {
    id,
    acao: ACOES_DO_LINK.includes(acao) ? acao : null,
    q: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(q || "") ? q : null,
    sub: sub && ID_DO_LINK.test(sub) ? sub : null,
  };
}
/* #item=<id>[&acao=..&q=..&sub=..]: o aviso do PC abre a tarefa no site. O id vem primeiro; chave desconhecida recusa o link. */
function pedidoDoEndereco(hash) {
  const m = /^#item=([^&#]{1,300})((?:&(?:acao|q|sub)=[^&#]{0,300}){0,3})$/.exec(String(hash || ""));
  if (!m) return null;
  let id;
  try { id = decodeURIComponent(m[1]); } catch (e) { return null; }
  const params = new URLSearchParams(m[2].slice(1));
  params.set("id", id);
  return lerPedido(params);
}
/* planodevoo://bloco?dia=..&id=..: so dia valido e id de bloco (h + HHMM). */
function blocoDoLink(params) {
  const dia = params.get("dia"), id = params.get("id");
  return /^\d{4}-\d{2}-\d{2}$/.test(dia || "") && /^h\d{4}$/.test(id || "") ? { dia, id } : null;
}
/* Abre o que o link pediu. Espera os dados (o pedido fica guardado ate PV.pronto). Com acao, o aviso que tocou
   para: o "visto" so vale se a tarefa ainda tem o mesmo quando e ninguem respondeu (adiada em outro lugar = nada). */
function abrirPedido(ped) {
  if (!ped || !ped.id) return;
  if (!PV.pronto) { Nativo.itemDoEndereco = ped; return; }
  if (folhaAtual) fecharFolha();
  const it = acharItem(ped.id);
  if (!it) { navegar("hoje"); brinde("Essa tarefa não está mais aqui."); return; }
  if (ped.acao && ped.q && it.quando === ped.q && !PV.respostas.has(ped.id + "@" + ped.q)) {
    Banco.resposta({ item: ped.id, quando: ped.q, resposta: "visto" });
    pararNoAparelho(ped.id + "@" + ped.q);
  }
  if (ped.acao && it.feitoEm) { abrirEdicao(ped.id); return; }  // ja concluida: nem Agora, nem Quando, nem "terminou?"
  if (ped.acao === "agora") abrirAgora(ped.id);
  else if (ped.acao === "quando") abrirQuando(ped.id);
  else if (ped.acao === "fim-timer") {
    /* este link e o fim do timer: gasta a copia da pagina, senao o relogio dela abre o Tempo! de novo. So se for o mesmo
       timer (mesma tarefa, mesmo passo) e ja vencido: um link velho nao para o timer que ele religou depois */
    const t = PV.cfg && PV.cfg.timer;
    const meu = !!t && t.item === ped.id && (t.sub || null) === (ped.sub || null) && t.fim <= agora();
    const passo = ped.sub && subtarefasDe(it).find(x => x.id === ped.sub);
    const titulo = meu && t.titulo ? String(t.titulo) : passo ? `${it.titulo} › ${passo.texto}` : it.titulo;
    if (meu) { tempoPendente = null; pararTimer(); }
    abrirTempo({ item: ped.id, sub: ped.sub, titulo });
  }
  else abrirEdicao(ped.id);
}
function lerItemDoEndereco() {
  const ped = pedidoDoEndereco(location.hash);
  if (!ped) return false;
  Nativo.itemDoEndereco = ped;
  try { history.replaceState(null, "", "#" + T.rota); } catch (e) { /* sem historico: o endereco fica */ }
  abrirItemDoEndereco();
  return true;
}
function abrirItemDoEndereco() {
  const ped = Nativo.itemDoEndereco;
  if (!ped || !PV.pronto || PV.precisaEntrar) return;
  Nativo.itemDoEndereco = null;
  abrirPedido(ped);
}
/* Sobra da versao 1.0: print compartilhado sem internet que ainda espera para subir. Na 1.1 quem
   cuida disso e a fila do Android; isto so termina o que ficou. */
async function lerArquivoDoCelular(caminho) {
  const r = await fetch(window.Capacitor.convertFileSrc("file://" + caminho));
  if (!r.ok) throw new Error("arquivo sumiu");
  return r.blob();
}
function lerFotosPendentes() { try { return JSON.parse(localStorage.getItem(FOTOS_PENDENTES) || "[]"); } catch (e) { return []; } }
let subindoFotos = false;
async function subirFotosPendentes() {
  if (subindoFotos || !PV.pronto || !Cap.fotos) return;
  subindoFotos = true;
  try {
    for (const p of lerFotosPendentes()) {
      const tirar = () => { try { localStorage.setItem(FOTOS_PENDENTES, JSON.stringify(lerFotosPendentes().filter(x => !(x.item === p.item && x.caminho === p.caminho)))); } catch (e) { /* sem espaco */ } };
      const it = PV.itens.get(p.item);
      if (!it) { tirar(); continue; }  // item apagado ou concluido antes de a foto subir
      let blob;
      try { blob = await lerArquivoDoCelular(p.caminho); } catch (e) { tirar(); continue; }
      let r;
      try { r = await Cap.fotos.upload(blob); } catch (e) { break; }  // ainda sem rede: tenta na proxima
      it.fotos = (it.fotos || []).concat(r.id);
      Banco.item(it);
      tirar();
    }
  } finally { subindoFotos = false; }
}

/* ---------- ajustes do celular: sem eles o lembrete nao toca com o app fechado ---------- */
function blocoAjustesDoCelular() {
  const e = Nativo.estado;
  if (!Nativo.P || !e || PV.precisaEntrar) return "";
  const falta = [];
  if (!e.notificacoes) falta.push(["Permitir avisos", "nativo-notificacoes", "", "sem isso nenhum lembrete aparece"]);
  if (!e.alarmesExatos) falta.push(["Permitir alarmes na hora certa", "nativo-ajuste", "alarmes", "sem isso o aviso pode atrasar alguns minutos"]);
  if (!e.bateriaLivre) falta.push(["Tirar a economia de bateria", "nativo-ajuste", "bateria", "sem isso o celular pode calar o app quando está bloqueado"]);
  if (e.canalAvisos === false) falta.push(["Ligar o canal dos avisos", "nativo-ajuste", "canal", "os avisos insistentes estão desligados nas notificações: sem isso eles não aparecem nem tocam"]);
  if (e.silencioTotal) falta.push(["Ver o Não Perturbe", "nativo-ajuste", "naoperturbe", "o Silêncio total está ligado: nele, nem despertador toca"]);
  else if (e.alarmesNoNaoPerturbe === false) falta.push(["Permitir alarmes", "nativo-ajuste", "naoperturbe", "o Não Perturbe está ligado e bloqueia alarmes: os avisos não vão tocar"]);
  if (!falta.length) return "";
  let dispensado = 0; try { dispensado = Number(localStorage.getItem(DISPENSA_AJUSTES) || 0); } catch (x) { dispensado = 0; }
  const essencial = !e.notificacoes || e.canalAvisos === false;
  if (!essencial && Date.now() - dispensado < 7 * 86400000) return "";  // avisos sao essenciais: esses nunca somem
  const samsung = /samsung/i.test(e.fabricante || "") ? `<p class="sub">No Samsung, confira também: Configurações &gt; Aplicativos &gt; Plano de Voo &gt; Bateria &gt; <b>Sem restrições</b>.</p>` : "";
  return `<div class="aviso" style="flex-direction:column;align-items:stretch;gap:8px"><span style="display:flex;justify-content:space-between;align-items:center"><b>Para os lembretes tocarem com o app fechado</b>${ajuda("celular")}</span>
    ${falta.map(([rot, acao, qual, porque]) => `<span style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="sub" style="margin:0">${porque}</span><button class="bt" data-acao="${acao}" data-qual="${qual}">${rot}</button></span>`).join("")}
    ${samsung}
    <p class="sub">Para ver os botões com a tela bloqueada, deixe as notificações dela em modo detalhado.</p>
    <span style="text-align:right"><button class="bt" data-acao="nativo-ajuste" data-qual="telabloqueada">Ver notificações</button></span>
    <p class="sub">Se você usar “Forçar parada” nas configurações, os avisos só voltam quando abrir o app.</p>
    ${!essencial ? '<span style="text-align:right"><button class="bt" data-acao="nativo-dispensar">Agora não</button></span>' : ""}</div>`;
}
const ACOES_NATIVAS = {
  async "nativo-notificacoes"() { try { Nativo.estado = await Nativo.P.pedirNotificacoes(); } catch (e) { /* recusou */ } desenhar(); },
  "nativo-ajuste"(d) { Nativo.P.abrirAjuste({ qual: d.qual }).catch(() => brinde("Não consegui abrir os ajustes do celular.")); },
  "nativo-dispensar"() { try { localStorage.setItem(DISPENSA_AJUSTES, String(Date.now())); } catch (e) { /* sem armazenamento */ } desenhar(); },
};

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

"use strict";
/* O banco na nuvem (Supabase). Mesma interface do Banco antigo (que morava dentro do Claude):
   ligar, item, apagarItem, plano, apagarPlano, cfg, buscarArquivo, existeItem, gravarItem; e as leituras
   do registro (historico, primeiraVezDoAparelho), que so leem.

   Regras:
   - tudo o que vem do banco passa por copia(): os dados chegam congelados;
   - toda mudanca aparece na hora na tela e entra numa FILA guardada no aparelho; a fila sobe em
     ordem e, sem internet, espera a rede voltar (sobrevive a fechar o app);
   - duas mudancas do mesmo item na fila viram uma (vale a mais nova);
   - tarefa nunca e trocada as cegas: o que chega e o que ja esta aqui passam por juntarItem
     (avisos.js), igual ao que o banco faz. Depois de subir, a pagina adota o que o banco guardou;
   - respostas aos lembretes so se acrescentam; planos e tipos de aviso valem pela gravacao mais nova.
     O banco ainda recusa, SEM dar erro, um rascunho por cima de um plano que ja decolou. */

const CHAVE_FILA = "pv:fila", CHAVE_CACHE = "pv:cache";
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
/* A hora da mudanca, sempre depois da versao que ela substitui: se o relogio do outro aparelho estava
   adiantado, o banco recusaria esta mudanca sem avisar. */
const depoisDe = anterior => Math.max(agora(), (anterior || 0) + 1);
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

function criarBanco(cliente, guarda, opcoes) {
  opcoes = opcoes || {};
  let avisar = () => {}, dono = null, enviando = false, novaTentativa = null, canal = null;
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
  };
  /* No app, o ao vivo precisa do login do celular: a biblioteca (2.45) nao repassa o accessToken a ele
     e, com a chave anonima, o banco nao manda evento nenhum (achado da revisao de 28/11). */
  let relogioAoVivo = null;
  function perdeuSessao() { PV.precisaEntrar = true; PV.pronto = false; PV.frescoEm = 0; avisar(); }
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
  /* o nome do que a operacao mudou, em `toques` (a configuracao nao tem) */
  const toqueDe = op => ({ itens: "i:" + op.id, planos: "p:" + op.id, tipos_aviso: "t:" + op.id,
    respostas: op.tabela === "respostas" ? "r:" + chaveDoLembrete(op.dados) : "" })[op.tabela];
  const pendente = (tabela, id) => lerFila().some(op => op.tabela === tabela && op.id === id);

  function salvarCache() {
    gravar(CHAVE_CACHE, { dono, itens: [...PV.itens.values()], planos: [...PV.planos.values()], cfg: PV.cfg,
      tipos: [...PV.tipos], respostas: [...PV.respostas.values()].filter(x => PV.itens.has(x.item)) });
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
      if (op.apagar) { PV.itens.delete(op.id); continue; }
      const doBanco = PV.itens.get(op.id);
      adotar(doBanco ? juntarItem(doBanco, op.dados) : copia(op.dados));
    }
    for (const resp of doAparelho) porResposta(resp);
  }
  function enfileirar(op) {
    op.uid = novoId();
    op.rec = recadoAgora();  // quem e onde, desta hora: sem internet, sobe depois com o recado de agora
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
    // mudanca que entrou na fila antes do recado existir: sobe com origem e aparelho, sem lugar
    const rec = op.rec || { origem: origemDaPagina(), aparelho: idDoAparelho(), lugar: "" };
    if (op.tabela === "config") return comRecado(cliente.from("config").upsert({ dono, dados: op.dados }), rec);
    if (op.tabela === "respostas") return comRecado(cliente.from("respostas").upsert(op.dados, { onConflict: "id", ignoreDuplicates: true }), rec);
    if (op.apagar) return comRecado(cliente.from(op.tabela).delete(), rec).eq("id", op.id);
    const linha = { id: op.id, dono, dados: op.dados, mudado: new Date(op.dados.mudado || Date.now()).toISOString() };
    if (op.tabela === "tipos_aviso") return comRecado(cliente.from("tipos_aviso").upsert(linha, { onConflict: "dono,id" }), rec);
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
          PV.frescoEm = 0;
          if (!novaTentativa) novaTentativa = setTimeout(() => { novaTentativa = null; enviar(); }, opcoes.espera || 20000);
          if (novaTentativa && novaTentativa.unref) novaTentativa.unref();  // no teste (Node) nao segura o programa aberto
          break;
        }
        gravarFila(lerFila().filter(o => o.uid !== op.uid));  // se o mesmo item mudou de novo no meio, a versao nova fica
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
    }
  }
  function aoVivo(tabela, evento) {
    const mapa = tabela === "itens" ? PV.itens : PV.planos;
    if (tabela === "config") {
      if (evento.new) {  // o que este aparelho mudou e ainda nao subiu vale por cima do que chegou
        const op = lerFila().find(o => o.tabela === "config" && o.id === dono);
        PV.cfg = Object.assign({}, copia(evento.new.dados || {}), op ? copia(op.dados) : {});
        avisar();
      }
      return;
    }
    const id = (evento.new && evento.new.id) || (evento.old && evento.old.id);
    if (!id) return;
    if (tabela === "respostas") { if (evento.new && evento.new.item) { porResposta(copia(evento.new)); tocar("r:" + chaveDoLembrete(evento.new)); salvarCache(); avisar(); } return; }
    if (tabela === "tipos_aviso") { if (evento.new && evento.new.dados) { porTipo(id, evento.new.dados); tocar("t:" + id); salvarCache(); avisar(); } return; }
    const naFila = pendente(tabela, id), atual = mapa.get(id);
    if (naFila && (tabela !== "itens" || evento.eventType === "DELETE" || !atual)) return;
    tocar((tabela === "itens" ? "i:" : "p:") + id);
    if (evento.eventType === "DELETE") { mapa.delete(id); avisar(); return; }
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
  function escutar() {
    if (!cliente.channel) return;
    canal = cliente.channel("plano-de-voo");
    for (const tabela of ["itens", "planos", "config", "tipos_aviso", "respostas"]) {
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabela, filter: "dono=eq." + dono }, ev => aoVivo(tabela, ev));
    }
    canal.subscribe();
  }
  async function recarregar() {
    const marco = nToques, mexeu = oQue => (toques.get(oQue) || 0) > marco;
    const [a, b, c, t, resp, dosPlanos, feitas] = await Promise.all([
      cliente.from("itens").select("id,dados").in("lista", ATIVAS).limit(1000),
      cliente.from("planos").select("id,dados").order("mudado", { ascending: false }).limit(1000),
      cliente.from("config").select("dados").maybeSingle(),
      cliente.from("tipos_aviso").select("id,dados").limit(300),
      cliente.from("respostas").select("id,item,quando,resposta,ate,aplicar,em").order("em", { ascending: false }).limit(1000),
      // separadas da primeira: frescoEm depende de a leitura das listas ativas vir inteira
      cliente.from("itens").select("id,dados").in("lista", ["passo", "origem"]).order("mudado", { ascending: false }).limit(1000),
      cliente.from("itens").select("id,dados").eq("lista", "feito").not("dados->>plano", "is", null).order("mudado", { ascending: false }).limit(1000),
    ]);
    if ([a, b, c, t, resp, dosPlanos, feitas].some(x => x.error)) {
      PV.frescoEm = 0;
      if (!PV.pronto) PV.erro = "Sem conexão. Mostrando o que estava guardado neste aparelho.";
      avisar();
      return false;
    }
    const aqui = PV.itens, planosDaqui = PV.planos, tiposDaqui = PV.tipos, respostasDaqui = PV.respostas;
    PV.itens = new Map();
    for (const l of [...a.data, ...dosPlanos.data, ...feitas.data]) {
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
    PV.cfg = c.data ? copia(c.data.dados) : {};
    PV.tipos = new Map();
    for (const l of t.data) porTipo(l.id, l.dados);
    for (const [id, dados] of tiposDaqui) if (mexeu("t:" + id)) porTipo(id, dados);
    PV.respostas = new Map();
    for (const [k, linha] of respostasDaqui) if (mexeu("r:" + k)) porResposta(linha);
    for (const l of resp.data) porResposta(copia(l));  // da mais nova para a mais velha: fica a mais nova
    aplicarFila();
    PV.frescoEm = a.data.length < 1000 ? agora() : 0;  // lista cortada nao prova que uma tarefa sumiu
    PV.leuEm = agora();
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
        PV.itens = new Map();
        PV.tipos = new Map(guardado.tipos || []);
        PV.respostas = new Map();
        for (const x of guardado.respostas || []) porResposta(x);
        for (const i of guardado.itens) adotar(i);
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
    /* Le o banco de novo. true = deu certo, e por 30 s os dados servem de prova para parar um aviso. */
    async atualizar() { if (!dono) return false; try { return await recarregar(); } catch (e) { PV.frescoEm = 0; return false; } },
    dadosFrescos() { return PV.frescoEm > 0 && agora() - PV.frescoEm <= VALIDADE_DOS_DADOS; },
    idsPendentes() { return lerFila().filter(op => op.tabela === "itens").map(op => op.id); },
    /* porAdiar: a data mudou pelo Adiar, e nao porque ele a trocou a mao. soSeNovo: veja criarItem. */
    item(it, { porAdiar = false, soSeNovo = false } = {}) {
      const fim = retratos.antesDeGravar(it, porAdiar);
      tocar("i:" + it.id);
      it.mudado = depoisDe(it.mudado);
      if (ficaNaMemoria(it)) PV.itens.set(it.id, it); else PV.itens.delete(it.id);
      PV.arquivo = PV.arquivo.map(i => (i.id === it.id ? it : i));
      enfileirar(Object.assign({ tabela: "itens", id: it.id, dados: copia(it) }, soSeNovo ? { soSeNovo } : {}));
      if (fim) this.resposta(Object.assign(fim, { resposta: "encerrado" }));
    },
    /* Cria um item de id fixo. Se ele ja existe (aqui ou no banco, mesmo editado), nada muda. */
    criarItem(it) { if (!PV.itens.has(it.id)) this.item(it, { soSeNovo: true }); },
    resposta(r) {
      const linha = novaResposta(dono, r);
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
    cfg(parcial) {
      PV.cfg = Object.assign({}, PV.cfg, parcial);
      /* so as chaves que mudaram: o banco junta chave por chave (juntar_cfg) */
      const op = lerFila().find(o => o.tabela === "config" && o.id === dono);
      enfileirar({ tabela: "config", id: dono, dados: Object.assign({}, op && op.dados, copia(parcial)) });
    },
    async buscarArquivo() {
      const r = await cliente.from("itens").select("id,dados").in("lista", ["feito", "lixo"]).order("mudado", { ascending: false }).limit(500);
      if (r.error) { PV.erro = "Não consegui abrir o arquivo agora (sem conexão?)."; return; }
      PV.arquivo = r.data.map(l => copia(l.dados));
      for (const i of PV.arquivo) retratos.guardar(i);
    },
    /* ---- o registro (historico): o banco anota sozinho; a pagina so le ----
       Do mais novo para o mais velho pelo id (a ordem em que o banco anotou); `antesDe` pagina pelo id.
       null = nao deu para ler (sem login, sem rede, sem a tabela): a tela diz "com internet". Nao entra
       no ao vivo nem no cache. */
    async historico({ tabela, alvo, antesDe, limite = 100 } = {}) {
      if (!dono) return null;
      try {
        let q = cliente.from("historico").select("id,tabela,alvo,acao,em,feito_em,aparelho,titulo,campos,origem,agente,via,lugar");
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
      doAparelho = [];
      retratos.limpar();
      toques.clear();
      primeiras.clear();
      PV.itens = new Map(); PV.planos = new Map(); PV.cfg = {}; PV.pronto = false; PV.precisaEntrar = true;
      PV.tipos = new Map(); PV.respostas = new Map(); PV.frescoEm = 0; PV.leuEm = 0;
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
        /* foto HEIC (Samsung "alta eficiencia"): navegador e app nao a mostram, o Supabase converte */
        const opcoes = /\.hei[cf]$/i.test(caminho) ? { transform: { width: 2000, resize: "contain" } } : undefined;
        const r = await cliente.storage.from("fotos").createSignedUrl(caminho, 3600, opcoes);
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
  const retratos = criarRetratos();
  const gravarLocal = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify({ itens: [...PV.itens.values()], planos: [...PV.planos.values()], cfg: PV.cfg, tipos: [...PV.tipos], respostas: [...PV.respostas] })); } catch (e) { /* sem armazenamento */ }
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
      PV.tipos = new Map(origem.tipos || []);
      PV.respostas = new Map(origem.respostas || []);
      for (const i of PV.itens.values()) retratos.guardar(i);
      PV.pronto = true;
      avisar();
    },
    async voltouRede() {},
    async atualizar() { return true; },
    dadosFrescos() { return true; },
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
    cfg(parcial) { PV.cfg = Object.assign({}, PV.cfg, parcial); gravarLocal(); },
    async buscarArquivo() { PV.arquivo = [...PV.itens.values()].filter(i => i.lista === "feito" || i.lista === "lixo"); },
    /* a previa nao tem banco: o Historico e o Registro dizem "com internet" */
    historico() { return Promise.resolve(null); },
    primeiraVezDoAparelho() { return Promise.resolve(null); },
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

"use strict";
/* Entrar na conta (e-mail -> codigo de 6 digitos) e as fotos que vem do banco. */

const Entrar = { email: "", etapa: "email", enviando: false, erro: "" };

function telaEntrar() {
  const passo = Entrar.etapa === "email"
    ? `<form data-form="entrar-email" class="secao" autocomplete="on">
         <label class="rotulo" for="entrar-email">Seu e-mail</label>
         <input type="email" id="entrar-email" name="email" inputmode="email" autocomplete="email" required value="${esc(Entrar.email)}" placeholder="voce@exemplo.com">
         <button class="bt forte" type="submit"${Entrar.enviando ? " disabled" : ""}>${Entrar.enviando ? "Enviando…" : "Enviar o código"}</button>
       </form>`
    : `<form data-form="entrar-codigo" class="secao" autocomplete="one-time-code">
         <p class="sub">Mandamos um código de 6 números para <b>${esc(Entrar.email)}</b>. Ele vale por 10 minutos.</p>
         <label class="rotulo" for="entrar-codigo">Código</label>
         <input type="text" id="entrar-codigo" name="codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="mono" style="font-size:1.6rem;letter-spacing:.4em">
         <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="bt forte" type="submit"${Entrar.enviando ? " disabled" : ""}>${Entrar.enviando ? "Conferindo…" : "Entrar"}</button>
         <button class="bt leve" type="button" data-acao="entrar-voltar">Trocar o e-mail</button></div>
       </form>`;
  return `<header class="topo"><div><div class="rotulo">Plano de Voo</div><h1>Entrar ${ajuda("entrar")}</h1></div></header>
    <div class="voo-do-dia"><div class="pista"></div><div class="aviao" style="left:8%">${ICO.aviao}</div><div class="txt">pista liberada</div></div>
    ${Entrar.erro ? `<div class="aviso">${esc(Entrar.erro)}</div>` : ""}${passo}
    <p class="sub">Você entra uma vez em cada aparelho. Depois ele lembra.</p>`;
}

function mensagemDeLogin(e) {
  const m = String((e && (e.message || e.msg)) || "").toLowerCase();
  if (m.includes("expired") || m.includes("invalid") || m.includes("token")) return "Código errado ou vencido. Confira e tente de novo, ou peça outro.";
  if (m.includes("rate") || m.includes("too many") || m.includes("security purposes")) return "Muitos pedidos de código em pouco tempo. Espere um minuto e tente de novo.";
  if (m.includes("signups not allowed") || m.includes("not allowed")) return "Este e-mail não tem acesso a este Plano de Voo.";
  if (m.includes("fetch") || m.includes("network")) return "Sem conexão. Confira a internet e tente de novo.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

const FORMS_ENTRAR = {
  async "entrar-email"(f) {
    Entrar.email = f.email.value.trim().toLowerCase();
    Entrar.enviando = true; Entrar.erro = ""; desenhar();
    try { await Banco.enviarCodigo(Entrar.email); Entrar.etapa = "codigo"; }
    catch (e) { Entrar.erro = mensagemDeLogin(e); }
    Entrar.enviando = false; desenhar();
    return "folha";
  },
  async "entrar-codigo"(f) {
    Entrar.enviando = true; Entrar.erro = ""; desenhar();
    try { await Banco.confirmarCodigo(Entrar.email, f.codigo.value.trim()); Entrar.etapa = "email"; Cap.fotos = Banco.fotos; }
    catch (e) { Entrar.erro = mensagemDeLogin(e); }
    Entrar.enviando = false; desenhar();
    return "folha";
  },
};

/* ---- fotos guardadas no banco: a imagem nasce vazia e ganha o endereco assinado depois ---- */
const FOTO_VAZIA = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const imgFoto = (caminho, classe, alt) => `<img class="${classe}" data-foto="${esc(caminho)}" src="${FOTO_VAZIA}" alt="${alt || "foto anexada"}" loading="lazy">`;
function preencherFotos(raiz) {
  if (!Banco.fotos) return;
  for (const img of (raiz || document).querySelectorAll("img[data-foto]")) {
    if (img.dataset.pronta) continue;
    img.dataset.pronta = "1";
    Banco.fotos.url(img.dataset.foto).then(u => { if (u.startsWith("https://")) img.src = u; }).catch(() => { img.alt = "foto indisponível"; });
  }
}

"use strict";
/* Visor de foto: tocar numa foto da ficha ou do plano abre a foto inteira, por cima de tudo.
   Aproxima com dois dedos, dois toques, a roda do mouse ou um clique. Fecha pelo X, pelo fundo,
   pelo Esc e pelo voltar do Android: o visor entra no historico, e o voltar o tira (popstate). */

const ZOOM_MAX = 5, ZOOM_DO_TOQUE = 2.5, ARRASTO_PARA_PASSAR = 60, DOIS_TOQUES_MS = 300;
const V = { ids: [], k: 0, escala: 1, x: 0, y: 0, dedos: new Map(), pinca: null, arrasto: null, moveu: false, ultimoToque: 0 };

const limitarZoom = e => Math.min(ZOOM_MAX, Math.max(1, e));
/* A foto aproximada anda no maximo o que sobra dela para cada lado. */
function limitarDeslocamento(x, y, escala, largura, altura) {
  const mx = (escala - 1) * largura / 2, my = (escala - 1) * altura / 2;
  return { x: Math.max(-mx, Math.min(mx, x)) || 0, y: Math.max(-my, Math.min(my, y)) || 0 };
}
function htmlDoVisor(ids, k) {
  const n = ids.length;
  const seta = (dir, rotulo, ico, ponta) => `<button type="button" class="visor-seta ${dir < 0 ? "ant" : "prox"}" data-acao="visor-passar" data-dir="${dir}" aria-label="${rotulo}"${ponta ? " disabled" : ""}>${ico}</button>`;
  return `<div class="visor-palco" data-acao="visor-fundo">${imgFoto(ids[k], "visor-img", n > 1 ? `foto ${k + 1} de ${n}` : "foto anexada")}</div>
    <button type="button" class="visor-x" data-acao="visor-fechar" aria-label="Fechar a foto">×</button>
    ${n > 1 ? seta(-1, "Foto anterior", "‹", k === 0) + seta(1, "Próxima foto", "›", k === n - 1) + `<span class="visor-conta">${k + 1} de ${n}</span>` : ""}`;
}
const fotosDoBloco = bt => [...((bt && bt.closest(".fotos")) || document).querySelectorAll("img[data-foto]")].map(i => i.dataset.foto);

function abrirVisor(ids, k) {
  if (!ids.length) return;
  let el = document.getElementById("visor");
  if (!el) {
    el = document.createElement("div");
    el.id = "visor";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Foto");
    document.body.appendChild(el);
    ligarGestos(el);
    try { history.pushState({ visor: 1 }, "", location.href); } catch (e) { /* sem historico: fecha so pelo X */ }
  }
  V.ids = ids.slice();
  V.k = Math.max(0, Math.min(ids.length - 1, k || 0));
  desenharVisor(el);
}
function desenharVisor(el) {
  V.escala = 1; V.x = 0; V.y = 0; V.dedos.clear(); V.pinca = null; V.arrasto = null;
  el.classList.remove("perto");
  el.innerHTML = htmlDoVisor(V.ids, V.k);
  preencherFotos(el);
  const x = el.querySelector(".visor-x"); if (x) x.focus({ preventScroll: true });
}
/* peloVoltar: o historico ja saiu (voltar do Android ou do navegador). Senao, o visor tira a propria entrada. */
function fecharVisor(peloVoltar) {
  const el = document.getElementById("visor"); if (!el) return;
  el.remove();
  V.dedos.clear();
  if (!peloVoltar && history.state && history.state.visor) { try { history.back(); } catch (e) { /* sem historico */ } }
}
function passarFoto(dir) {
  const k = V.k + dir, el = document.getElementById("visor");
  if (!el || k < 0 || k >= V.ids.length) return;
  V.k = k;
  desenharVisor(el);
}

/* ---- zoom e arrasto ---- */
function aplicarZoom(el) {
  const img = el.querySelector(".visor-img"); if (!img) return;
  const d = limitarDeslocamento(V.x, V.y, V.escala, img.clientWidth, img.clientHeight);
  V.x = d.x; V.y = d.y;
  img.style.transform = `translate(${V.x}px, ${V.y}px) scale(${V.escala})`;
  el.classList.toggle("perto", V.escala > 1);
}
/* aproxima mantendo parado o ponto da foto que esta embaixo do dedo (ou do mouse) */
function zoomEm(escala, cx, cy, el) {
  const palco = el.querySelector(".visor-palco"); if (!palco) return;
  const r = palco.getBoundingClientRect(), nova = limitarZoom(escala);
  const px = cx - (r.left + r.width / 2), py = cy - (r.top + r.height / 2);
  const qx = (px - V.x) / V.escala, qy = (py - V.y) / V.escala;
  V.x = nova === 1 ? 0 : px - nova * qx;
  V.y = nova === 1 ? 0 : py - nova * qy;
  V.escala = nova;
  aplicarZoom(el);
}
function ligarGestos(el) {
  el.addEventListener("pointerdown", ev => {
    const palco = ev.target.closest && ev.target.closest(".visor-palco"); if (!palco) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { palco.setPointerCapture(ev.pointerId); } catch (e) { /* ponteiro ja solto */ }
    if (V.dedos.size === 2) {
      const [a, b] = [...V.dedos.values()];
      V.pinca = { dist: Math.hypot(a.x - b.x, a.y - b.y), escala: V.escala };
      V.arrasto = null;
    } else if (V.dedos.size === 1) {
      V.arrasto = { x0: ev.clientX, y0: ev.clientY, x: V.x, y: V.y };
      V.moveu = false;
    }
  });
  el.addEventListener("pointermove", ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (V.pinca && V.dedos.size >= 2) {
      const [a, b] = [...V.dedos.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (V.pinca.dist > 0) zoomEm(V.pinca.escala * dist / V.pinca.dist, (a.x + b.x) / 2, (a.y + b.y) / 2, el);
      V.moveu = true;
      return;
    }
    const A = V.arrasto; if (!A) return;
    const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) V.moveu = true;
    if (V.escala > 1) { V.x = A.x + dx; V.y = A.y + dy; aplicarZoom(el); }
  });
  const soltar = ev => {
    if (!V.dedos.has(ev.pointerId)) return;
    V.dedos.delete(ev.pointerId);
    const A = V.arrasto;
    if (V.dedos.size < 2) V.pinca = null;
    if (V.dedos.size === 1) {
      const [d] = [...V.dedos.values()];
      V.arrasto = { x0: d.x, y0: d.y, x: V.x, y: V.y };
      return;
    }
    V.arrasto = null;
    if (A && V.escala === 1 && ev.type === "pointerup") {
      const dx = ev.clientX - A.x0, dy = ev.clientY - A.y0;
      if (Math.abs(dx) >= ARRASTO_PARA_PASSAR && Math.abs(dx) > Math.abs(dy) * 1.5) { V.moveu = true; passarFoto(dx < 0 ? 1 : -1); }
    }
  };
  el.addEventListener("pointerup", soltar);
  el.addEventListener("pointercancel", soltar);
  el.addEventListener("wheel", ev => {
    if (!ev.target.closest || !ev.target.closest(".visor-palco")) return;
    ev.preventDefault();
    zoomEm(V.escala * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev.clientX, ev.clientY, el);
  }, { passive: false });
}
/* Toque no fundo fecha. Na foto: clique do mouse, ou dois toques do dedo, aproxima ou afasta. */
function tocouNoVisor(ev) {
  if (V.moveu) { V.moveu = false; return; }  // fim de um arrasto ou de uma pinca, nao um toque
  const el = document.getElementById("visor"); if (!el) return;
  if (!(ev.target.classList && ev.target.classList.contains("visor-img"))) return fecharVisor();
  if (ev.pointerType === "touch" || ev.pointerType === "pen") {
    const t = Date.now();
    if (t - V.ultimoToque > DOIS_TOQUES_MS) { V.ultimoToque = t; return; }
    V.ultimoToque = 0;
  }
  if (V.escala > 1) { V.escala = 1; V.x = 0; V.y = 0; aplicarZoom(el); } else zoomEm(ZOOM_DO_TOQUE, ev.clientX, ev.clientY, el);
}

"use strict";
/* Arrastar com o dedo e com o mouse, sem biblioteca: eventos de ponteiro e setPointerCapture.
   Serve a matriz (mudar de quadrante muda milhas ou prazo) e o "Mudar ordem" do plano.

   - Mouse: o arrasto comeca depois de 6 px de movimento.
   - Dedo: depois de segurar 300 ms sem mexer mais de 6 px. Mexeu antes disso: e rolagem, e a pagina rola.
     Soltou antes, ou segurou e soltou sem mexer: e um toque, e o clique segue (abre a ficha).
   - Uma copia flutuante segue o ponteiro, a zona embaixo dele acende e, perto da borda, a pagina rola.
   - Soltar chama aoSoltar(zona, id, antesDeId). Esc, pointercancel ou a janela perder o foco desistem.
   - Arrastando, a tela nao e refeita: a gravacao anterior voltando do banco tiraria o item da mao dele.
     O desenho espera ele soltar (adiarDesenho, chamado no comeco de desenhar).
   - Depois de um arrasto de verdade, o clique que o navegador manda logo ao soltar e engolido (so ele:
     um clique que vem depois, por exemplo do teclado, vale). */

const LIMIAR_PX = 6, SEGURAR_MS = 300, BORDA_PX = 56, CLIQUE_DO_SOLTAR_MS = 400;
let gesto = null;  // o gesto em andamento
/* Ate quando um clique e o do fim do arrasto. Infinity: desistiu com o botao ainda apertado, e a
   contagem comeca quando ele soltar. */
let engolirCliqueAte = 0, ouvindoAPagina = false, desenhoAdiado = false;

const ehQuadrante = z => /^q[1-4]$/.test(z);
/* Onde pode soltar: um quadrante aceita outro; a lista do plano so aceita ela mesma. */
const ehBloco = z => z.startsWith("bloco:");
const zonaAceita = (origem, alvo) => (ehQuadrante(origem) ? ehQuadrante(alvo) : ehBloco(origem) ? ehBloco(alvo) : alvo === origem);

/* true = arrastando agora: quem ia desenhar desiste, e a tela e refeita quando ele soltar. */
function adiarDesenho() {
  if (!gesto || !gesto.ativo) return false;
  desenhoAdiado = true;
  return true;
}
/* Liga, a cada desenho, os itens arrastaveis ([data-arrasta]) que estao dentro de uma zona ([data-solta]). */
function ligarArrastar() {
  desistirDoArrasto();  // a tela foi refeita no meio de um aperto: o item apertado nao existe mais
  if (!ouvindoAPagina) {
    ouvindoAPagina = true;
    window.addEventListener("blur", desistirDoArrasto);  // trocou de janela com o botao apertado: o soltar nao chega aqui
    document.addEventListener("pointerdown", () => { engolirCliqueAte = 0; }, true);
    document.addEventListener("pointerup", () => { if (engolirCliqueAte === Infinity) engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS; }, true);
    document.addEventListener("click", ev => {
      if (performance.now() >= engolirCliqueAte) return;
      engolirCliqueAte = 0;
      ev.preventDefault();
      ev.stopPropagation();
    }, true);
    document.addEventListener("keydown", ev => {
      if (ev.key !== "Escape" || !gesto) return;
      const arrastava = gesto.ativo;
      desistirDoArrasto();
      if (arrastava) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }
  for (const el of document.querySelectorAll("#palco [data-solta] [data-arrasta], #folha [data-solta] [data-arrasta]")) {
    el.addEventListener("pointerdown", apertouArrastavel);
    el.addEventListener("touchmove", segurarRolagem, { passive: false });
    el.addEventListener("contextmenu", impedirMenu);
    el.addEventListener("dragstart", impedirArrastoNativo);
  }
}
/* Arrastando, o dedo nao rola a pagina (o ouvinte precisa existir antes do toque para poder impedir). */
function segurarRolagem(ev) { if (gesto && gesto.ativo) ev.preventDefault(); }
/* Segurar o dedo nao abre o menu do navegador, nem comeca o arrastar nativo (de uma foto, por exemplo). */
function impedirMenu(ev) { if (gesto) ev.preventDefault(); }
function impedirArrastoNativo(ev) { ev.preventDefault(); }

function apertouArrastavel(ev) {
  if (gesto || !ev.isPrimary || (ev.pointerType === "mouse" && ev.button !== 0)) return;
  const el = ev.currentTarget, zona = el.closest("[data-solta]");
  if (!zona) return;
  gesto = { el, origem: zona.dataset.solta, id: el.dataset.arrasta, pid: ev.pointerId, dedo: ev.pointerType !== "mouse",
    x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, ativo: false, mexeu: false, relogio: 0, rolagem: 0, copia: null, alvo: null, marca: null };
  if (gesto.dedo) gesto.relogio = setTimeout(comecarArrasto, SEGURAR_MS);
  document.addEventListener("pointermove", moveuArrastando, true);
  document.addEventListener("pointerup", soltouArrasto, true);
  document.addEventListener("pointercancel", cancelouArrasto, true);
}
function moveuArrastando(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  gesto.x = ev.clientX; gesto.y = ev.clientY;
  const longe = Math.hypot(gesto.x - gesto.x0, gesto.y - gesto.y0) > LIMIAR_PX;
  if (!gesto.ativo) {
    if (!longe) return;
    if (gesto.dedo) return desistirDoArrasto();  // mexeu antes de segurar: e rolagem, nao arrasto
    comecarArrasto();
  }
  if (longe) gesto.mexeu = true;
  moverArrasto();
}
function comecarArrasto() {
  if (!gesto || gesto.ativo) return;
  clearTimeout(gesto.relogio);
  gesto.ativo = true;
  try { gesto.el.setPointerCapture(gesto.pid); } catch (e) { /* o ponteiro ja saiu */ }
  const r = gesto.el.getBoundingClientRect(), c = gesto.el.cloneNode(true);
  c.classList.add("copia-arrastada");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px" });
  document.body.appendChild(c);
  gesto.copia = c;
  gesto.el.classList.add("arrastado");
  document.body.classList.add("arrastando");
  moverArrasto();
}
function moverArrasto() {
  if (!gesto || !gesto.ativo) return;
  gesto.copia.style.transform = `translate(${gesto.x - gesto.x0}px, ${gesto.y - gesto.y0}px)`;
  const alvo = zonaEmbaixo(gesto.x, gesto.y);
  if (alvo !== gesto.alvo) {
    if (gesto.alvo) gesto.alvo.classList.remove("solta-aqui");
    if (alvo) alvo.classList.add("solta-aqui");
    gesto.alvo = alvo;
  }
  /* na lista do plano, uma linha mostra onde ele vai cair; na matriz a ordem e a dos pontos */
  let marca = null;
  if (alvo && !ehQuadrante(gesto.origem) && !ehBloco(gesto.origem)) {
    const antes = itemAntesDe(alvo, gesto.y, gesto.el), outros = [...alvo.querySelectorAll("[data-arrasta]")].filter(o => o !== gesto.el);
    marca = antes ? { el: antes, cls: "antes-daqui" } : outros.length ? { el: outros[outros.length - 1], cls: "depois-daqui" } : null;
  }
  if (gesto.marca) gesto.marca.el.classList.remove(gesto.marca.cls);
  if (marca) marca.el.classList.add(marca.cls);
  gesto.marca = marca;
  rolarNaBorda();
}
function zonaEmbaixo(x, y) {
  const el = document.elementFromPoint(x, y), zona = el && el.closest("[data-solta]");
  return zona && zonaAceita(gesto.origem, zona.dataset.solta) ? zona : null;
}
/* O primeiro item da zona (fora o arrastado) cujo meio fica abaixo do ponteiro; null = no fim. */
function itemAntesDe(zona, y, arrastado) {
  for (const o of zona.querySelectorAll("[data-arrasta]")) {
    if (o === arrastado) continue;
    const r = o.getBoundingClientRect();
    if (y < r.top + r.height / 2) return o;
  }
  return null;
}
/* Perto da borda de cima ou de baixo, a pagina rola um pouco a cada quadro enquanto o ponteiro estiver la. */
/* O pai mais proximo que rola (a folha, por exemplo); null = a janela. */
function rolavelDe(el) {
  for (let p = el && el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
function rolarNaBorda() {
  if (gesto.rolagem) return;
  const painel = rolavelDe(gesto.el), area = painel ? painel.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const sentido = gesto.y < area.top + BORDA_PX ? -1 : gesto.y > area.bottom - BORDA_PX ? 1 : 0;
  if (!sentido) return;
  gesto.rolagem = requestAnimationFrame(() => {
    if (!gesto || !gesto.ativo) return;
    gesto.rolagem = 0;
    if (painel) painel.scrollTop += sentido * 8; else window.scrollBy(0, sentido * 8);
    moverArrasto();
  });
}
function soltouArrasto(ev) {
  if (!gesto || ev.pointerId !== gesto.pid) return;
  if (!gesto.ativo || !gesto.mexeu) return limparArrasto();  // um toque, mesmo demorado: o clique segue e abre a ficha
  const alvo = zonaEmbaixo(ev.clientX, ev.clientY), antes = alvo && itemAntesDe(alvo, ev.clientY, gesto.el), id = gesto.id;
  engolirCliqueAte = performance.now() + CLIQUE_DO_SOLTAR_MS;
  limparArrasto();
  if (alvo) aoSoltar(alvo.dataset.solta, id, antes ? antes.dataset.arrasta : null);
}
/* O navegador tomou o ponteiro (rolagem, por exemplo): nada muda, e nenhum clique vem depois. */
function cancelouArrasto(ev) { if (gesto && ev.pointerId === gesto.pid) limparArrasto(); }
/* Esc ou a tela refeita: nada muda. Se ja arrastava, o clique de quando ele soltar nao conta. */
function desistirDoArrasto() {
  if (!gesto) return;
  if (gesto.ativo) engolirCliqueAte = Infinity;
  limparArrasto();
}
function limparArrasto() {
  const g = gesto;
  if (!g) return;
  gesto = null;
  clearTimeout(g.relogio);
  if (g.rolagem) cancelAnimationFrame(g.rolagem);
  document.removeEventListener("pointermove", moveuArrastando, true);
  document.removeEventListener("pointerup", soltouArrasto, true);
  document.removeEventListener("pointercancel", cancelouArrasto, true);
  if (g.copia) g.copia.remove();
  g.el.classList.remove("arrastado");
  if (g.alvo) g.alvo.classList.remove("solta-aqui");
  if (g.marca) g.marca.el.classList.remove(g.marca.cls);
  document.body.classList.remove("arrastando");
  try { if (g.el.hasPointerCapture(g.pid)) g.el.releasePointerCapture(g.pid); } catch (e) { /* ja solto */ }
  if (desenhoAdiado) { desenhoAdiado = false; desenhar(); }
}
function aoSoltar(zona, id, antesDeId) {
  if (ehQuadrante(zona)) soltarNaMatriz(id, zona);
  else if (zona.startsWith("ordem:")) soltarNaOrdem(zona, id, antesDeId);
  else if (zona.startsWith("passos:")) soltarPasso(zona, id, antesDeId);
  else if (ehBloco(zona)) soltarNoBloco(id, zona.slice(6));
}

/* ---------- a matriz ---------- */
/* Grava so o que mudou, numa copia nova da tarefa como ela esta agora. */
function gravarNaMatriz(id, campos) {
  const it = PV.itens.get(id);
  if (!it) return false;
  const x = copia(it);
  Object.assign(x, campos);
  Banco.item(x);
  return true;
}
/* Soltou num quadrante: so o eixo que mudou e gravado (mudancaAoSoltar, em fila.js). Nunca o lembrete. */
function soltarNaMatriz(id, quadrante) {
  const it = PV.itens.get(id);
  if (!it || it.lista !== "proximas" || it.feitoEm) return desenhar();
  const { recusa, perguntarPrazo, ...campos } = mudancaAoSoltar(it, quadrante, agora());
  if (recusa) return mostrarRecusa(id, recusa);
  if (perguntarPrazo) return abrirNovoPrazo(id, perguntarPrazo, campos);
  if (!Object.keys(campos).length) return;  // o mesmo quadrante
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* ---------- os blocos do Hoje ---------- */
/* Soltou num bloco ("" = Qualquer hora). Com horario marcado o horario manda: recusa e nao grava. Sem horario grava
   so {bloco, hoje} numa copia nova da tarefa como ela esta agora, e so se algo mudou. */
function soltarNoBloco(id, blocoId) {
  const it = PV.itens.get(id);
  if (!it || it.feitoEm) return desenhar();
  if (it.quando) { brinde("Tem horário marcado. Mude o horário na ficha"); return; }
  const campos = mudarDeBloco(it, blocoId ? { id: blocoId } : "qualquer", agora());
  if (!Object.keys(campos).some(k => JSON.stringify(campos[k]) !== JSON.stringify(it[k] == null ? null : it[k]))) return;
  gravarNaMatriz(id, campos);
  botoesMudaram();
  desenhar();
}
/* A recusa aparece no brinde, que se ve mesmo com o topo da matriz fora da tela (no celular, a matriz
   e mais alta que a tela). E fica numa linha em cima da matriz, com o botao Abrir ficha (o brinde so tem
   Desfazer), ate o proximo desenho; a pagina rola ate a linha. O leitor de tela ouve so o brinde. */
function mostrarRecusa(id, texto) {
  brinde(texto);
  const matriz = document.querySelector("#palco .matriz");
  if (!matriz) return;
  const velha = document.getElementById("recusa-matriz");
  if (velha) velha.remove();
  const linha = document.createElement("div");
  linha.id = "recusa-matriz";
  linha.className = "aviso";
  linha.innerHTML = `<span>${esc(texto)}</span><button class="bt" data-acao="editar" data-id="${esc(id)}">Abrir ficha</button>`;
  matriz.parentNode.insertBefore(linha, matriz);
  linha.scrollIntoView({ block: "nearest" });
  botoesMudaram();
}
/* Saiu de urgente: pergunta o prazo novo, com +7 dias ja preenchido. Cancelar nao grava nada; Salvar e
   Sem prazo gravam a resposta junto com as milhas, quando o quadrante novo tambem as mudou. */
function abrirNovoPrazo(id, sugerido, campos) {
  botoesMudaram();
  abrirFolha({
    NP: { id, campos },
    desenhar() {
      const it = PV.itens.get(id);
      return cabecalho("Novo prazo?", "prazo") + `<form data-form="novo-prazo" autocomplete="off" class="col">
        ${it ? `<p style="overflow-wrap:anywhere"><b>${esc(it.titulo)}</b></p>` : ""}
        <p class="sub">Urgente é prazo em até 2 dias. Escolha um prazo mais longe ou fique sem prazo.</p>
        <label class="campo"><span class="rotulo">Prazo</span><input type="date" id="np-prazo" value="${esc(sugerido)}"></label>
        <div class="rodape"><button type="button" class="bt" data-acao="fechar-folha">Cancelar</button><button type="button" class="bt" data-acao="np-sem-prazo">Sem prazo</button><button class="bt forte" type="submit">Salvar</button></div></form>`;
    },
  });
}
function responderNovoPrazo(prazo) {
  const NP = folhaAtual && folhaAtual.NP;
  if (!NP || toqueRepetido()) return;
  const gravou = gravarNaMatriz(NP.id, Object.assign({}, NP.campos, { prazo, urgente: false }));
  botoesMudaram();
  fecharFolha();
  if (!gravou) brinde("Esta tarefa não existe mais.");
}

const ACOES_ARRASTAR = {
  "np-sem-prazo"() { responderNovoPrazo(null); },
};
const FORMS_ARRASTAR = {
  "novo-prazo"() { responderNovoPrazo(valor("#np-prazo") || null); return "folha"; },
};

"use strict";
/* O motor da pagina: desenha a tela, ouve os toques e conversa com a Google
   Agenda, o ditado e as fotos. */

const $ = (s, r) => (r || document).querySelector(s);
const progAnterior = new Map(); // ate onde o aviao de cada plano ja foi desenhado
let mapa = null, varreuEm = "", agendaPedida = false, lugarAquecido = false;
const SERVIDOR_AGENDA = "Google Calendar";

/* ---------- desenhar ---------- */
function desenhar() {
  if (adiarDesenho()) return;  // arrastando: a tela e refeita quando ele soltar (arrastar.js)
  const palco = $("#palco"), ativo = document.activeElement;
  const foco = ativo && palco.contains(ativo) && ativo.id ? { id: ativo.id, valor: ativo.value, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
  palco.innerHTML = telaAtual();
  preencherFotos(palco);
  const fora = !!PV.precisaEntrar;  // antes de entrar: sem abas e sem "+"
  $("#abas").hidden = fora;
  $("#mais").hidden = fora;
  $("#abas").innerHTML = abas();
  if (foco) {
    const el = document.getElementById(foco.id);
    if (el) { el.value = foco.valor; el.focus({ preventScroll: true }); try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* campo sem selecao */ } }
  }
  if (mapa) { mapa.parar(); mapa = null; }
  const tela = $("#mapa"), p = T.rota === "planos" && T.planoAberto && PV.planos.get(T.planoAberto);
  if (tela && p) {
    mapa = ligarMapa(tela, id => { const el = document.getElementById("escala-" + id); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, abrirPlano);
    mapa.atualizar(p, progAnterior.has(p.id) ? progAnterior.get(p.id) : 0);
    progAnterior.set(p.id, progressoDoPlano(p));
  }
  atualizarCronometro();
  avisarAndroid();
  ligarArrastar();
}
function navegar(rota, sub) {
  T.rota = rota; if (sub) T.sub = sub;
  if (rota !== "planos") T.planoAberto = null;
  if (location.hash !== "#" + rota) { try { history.replaceState(null, "", "#" + rota); } catch (e) { location.hash = rota; } }
  if (rota === "arquivo") { Banco.buscarArquivo().then(desenhar); if (T.arquivoSub === "registro") carregarRegistro(); }
  if (rota === "hoje" && Agenda.estado === "ok" && agora() - (Agenda.quando || 0) > 10 * 60000) ligarAgenda();
  desenhar(); window.scrollTo(0, 0);
}

/* ---------- avisos ---------- */
let relogioBrinde = 0, desfazerAtual = null;
function brinde(texto, desfazer) {
  let b = $("#brinde"); if (!b) { b = document.createElement("div"); b.id = "brinde"; b.setAttribute("role", "status"); document.body.appendChild(b); }
  b.textContent = texto; desfazerAtual = desfazer || null;
  if (desfazer) { const bt = document.createElement("button"); bt.textContent = "Desfazer"; bt.dataset.acao = "desfazer"; b.appendChild(bt); }
  clearTimeout(relogioBrinde); relogioBrinde = setTimeout(() => { b.remove(); desfazerAtual = null; }, desfazer ? 6000 : 3800);
}
function fecharBalao() { const b = $("#balao"); if (b) b.remove(); }
function mostrarBalao(bt) {
  const ja = $("#balao"), mesma = ja && ja.dataset.de === bt.dataset.ajuda; fecharBalao(); if (mesma) return;
  const dado = AJUDA[bt.dataset.ajuda]; if (!dado) return;
  const b = document.createElement("div"); b.id = "balao"; b.dataset.de = bt.dataset.ajuda; b.setAttribute("role", "tooltip");
  const t = document.createElement("b"); t.textContent = dado[0]; b.appendChild(t); b.appendChild(document.createTextNode(dado[1]));
  document.body.appendChild(b);
  const r = bt.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
  b.style.left = Math.max(16, Math.min(window.innerWidth - w - 16, r.left - 24)) + "px";
  b.style.top = (r.bottom + 8 + h > window.innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8) + "px";
}

/* ---------- Google Agenda ---------- */
function mensagemDaAgenda(e) {
  const c = e && e.code;
  if (c === "consent_required" || c === "not_granted") return "A Google Agenda não foi autorizada para esta página.";
  if (c === "needs_reauth" || c === "server_not_connected" || c === "server_not_found") return "A Google Agenda precisa ser reconectada no Claude (Configurações, Conectores).";
  if (c === "approval_required") return "A criação do compromisso não foi aprovada.";
  if (c === "rate_limited") return "Muitas consultas à agenda. Tente daqui a pouco.";
  return "Não consegui falar com a Google Agenda agora.";
}
function lerResposta(r) {
  if (r && r.payload && typeof r.payload === "object") return r.payload;
  if (r && r.structuredContent && typeof r.structuredContent === "object") return r.structuredContent;
  try { const t = ((r && r.content) || []).find(b => b.type === "text"); return t ? JSON.parse(t.text) : {}; } catch (e) { return {}; }
}
async function ligarAgenda() {
  if (!Cap.mcp) { Agenda.estado = "indisponivel"; return desenhar(); }
  if (Agenda.estado !== "ok") { Agenda.estado = "carregando"; desenhar(); }
  const dia = diaISO();
  try {
    const r = await Cap.mcp.callTool(SERVIDOR_AGENDA, "list_events", { startTime: dia + "T00:00:00", endTime: dia + "T23:59:59", orderBy: "startTime", pageSize: 30 });
    const eventos = lerResposta(r).events;
    Agenda.eventos = (Array.isArray(eventos) ? eventos : []).filter(e => e && e.status !== "cancelled").map(e => {
      const ini = e.start && e.start.dateTime, fim = e.end && e.end.dateTime;
      return { hora: ini ? String(ini).slice(11, 16) + (fim ? "–" + String(fim).slice(11, 16) : "") : "dia todo", titulo: String(e.summary || "(sem título)"), link: e.htmlLink || "" };
    });
    Agenda.estado = "ok"; Agenda.quando = agora();
    if (!PV.cfg.agendaLigada) Banco.cfg({ agendaLigada: true });
  } catch (e) {
    Agenda.erro = mensagemDaAgenda(e);
    Agenda.estado = e && (e.code === "consent_required" || e.code === "not_granted") ? "desligada" : "erro";
  }
  desenhar();
}
async function criarNaAgenda(it) {
  const ini = new Date(it.quando), fim = new Date(ini.getTime() + 30 * 60000);
  const local = d => `${diaISO(d)}T${dois(d.getHours())}:${dois(d.getMinutes())}:00`;
  const r = await Cap.mcp.callTool(SERVIDOR_AGENDA, "create_event", { summary: it.titulo, startTime: local(ini), endTime: local(fim),
    description: (it.nota ? it.nota + "\n\n" : "") + "Criado no Plano de Voo.", overrideReminders: [{ method: "popup", minutes: 0 }] });
  return linkSeguro(lerResposta(r).htmlLink) || "";
}

/* ---------- fotos e ditado ---------- */
/* Para onde vai uma foto nova: a folha do Passo manda no passo (e nao na tarefa), a Captura e a Ficha na propria lista. */
function listaDeFotosDaFolha() { return folhaAtual === folhaCaptura ? C.fotos : folhaAtual && folhaAtual.PS ? folhaAtual.PS.fotos : folhaAtual && folhaAtual.E ? folhaAtual.E.fotos : null; }
function redesenharFotos() {
  const el = $("#f-fotos"), ids = listaDeFotosDaFolha(); if (!el || !ids) return;
  el.outerHTML = blocoFotos(ids, el.dataset.rem);
  preencherFotos(document.getElementById("folha"));
}
async function anexar(arquivo) {
  const ids = listaDeFotosDaFolha();
  if (!ids || !Cap.fotos) return brinde("Entre na sua conta para anexar fotos.");
  brinde("Enviando a foto…");
  try { const texto = await enviarFoto(ids, arquivo); if (listaDeFotosDaFolha() === ids) redesenharFotos(); brinde(texto); desenhar(); }
  catch (e) { brinde(e && e.code === "too_large" ? "A imagem é grande demais (máximo de 20 MB)." : e && e.code === "unsupported_type" ? "Esse tipo de arquivo não é aceito." : "Não consegui enviar a foto."); }
}
function ligarDitado() {
  const d = Cap.ditado; if (!d) return;
  d.onPartial(({ text }) => { const el = $("#c-parcial"); if (el) el.textContent = text; });
  d.onFinal(({ text }) => {
    const el = $("#folha #c-texto"), parcial = $("#c-parcial"); if (parcial) parcial.textContent = "";
    if (!el || !text) return;
    const junta = C.tipo === "despejo" ? "\n" : " ";
    el.value = (el.value.trim() ? el.value.replace(/\s+$/, "") + junta : "") + text.trim(); C.texto = el.value;
  });
  d.onState(({ state }) => { const m = $("#mic"); if (m) m.classList.toggle("ouvindo", state === "listening" || state === "starting"); });
}

/* ---------- o relogio do Hoje: redesenha quando o sinal de alguma hora muda ---------- */
let marcaDoHoje = "";
function conferirHorarios() {
  if (T.rota !== "hoje" || folhaAtual || $("#visor") || document.visibilityState !== "visible" || !PV.pronto) return;
  const ativo = document.activeElement;
  if (ativo && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName)) return;  // nunca no meio do que ele escreve
  const marca = marcaDosHorarios();
  if (marca === marcaDoHoje) return;
  marcaDoHoje = marca;
  desenhar();
}

/* ---------- arrumacao diaria ---------- */
function varrer() {
  const dia = diaISO(); if (varreuEm === dia || !PV.pronto) return; varreuEm = dia;
  guardarConcluidas();
}
function aoMudarDados() {
  varrer();
  gerarSePuder(agora());  // as acoes que se repetem (recorrencia.js): ao abrir e quando chegam dados (na nuvem, so logo depois de ler o banco)
  if (PV.pronto && Banco.nuvem && !lugarAquecido) { lugarAquecido = true; aquecerLugar(); }  // ao abrir: a 1a mudanca ja sai com lugar
  if (PV.pronto && PV.cfg.agendaLigada && Cap.mcp && !agendaPedida) { agendaPedida = true; ligarAgenda(); }
  desenhar();
  conferirAssistente();
  atualizarFolhaViva();
  abrirItemDoEndereco();
}

/* ---------- o que cada botao faz ---------- */
const planoAberto = () => PV.planos.get(T.planoAberto);
const item = acharItem;
const ACOES = {
  ...ACOES_NATIVAS,
  ...ACOES_AVISOS,
  ...ACOES_PLANOS,
  ...ACOES_ASSISTENTE,
  ...ACOES_DESTINO,
  ...ACOES_TRIAGEM,
  ...ACOES_IA,
  ...ACOES_SUBTAREFAS,
  ...ACOES_AGORA,
  ...ACOES_ARRASTAR,
  ...ACOES_HANGAR,
  ...ACOES_ANOTACOES,
  ...ACOES_REGISTRO,
  ...ACOES_RECORRENCIA,
  "fechar-folha": fecharFolha,
  desfazer() { const f = desfazerAtual; desfazerAtual = null; const b = $("#brinde"); if (b) b.remove(); if (f) { f(); desenhar(); if (assistenteAberto()) { guardarAssistente(); redesenharFolha("#nenhum"); } atualizarFolhaViva(); } },
  capturar,
  ditar() {
    const d = Cap.ditado; if (!d) return;
    if (d.active()) { d.stop().catch(() => {}); return; }
    d.start({ language: "pt-BR" }).catch(e => { if (e && e.code === "not_granted") { Cap.ditado = null; guardarDigitado(); redesenharFolha("#c-texto"); } else if (!e || e.code !== "dismissed") brinde("Não consegui ligar o microfone agora."); });
  },
  "escolher-foto"() { $("#arquivo-foto").click(); },
  "tirar-foto-captura"(d) { C.fotos.splice(Number(d.k), 1); redesenharFotos(); },
  "tirar-foto-edicao"(d) { folhaAtual.E.fotos.splice(Number(d.k), 1); redesenharFotos(); },
  "ver-foto"(d, bt) { abrirVisor(fotosDoBloco(bt), Number(d.k)); },
  "visor-fundo"(d, bt, ev) { tocouNoVisor(ev); },
  "visor-fechar"() { fecharVisor(); },
  "visor-passar"(d) { passarFoto(Number(d.dir)); },
  nada() {},
  "timer-iniciar"(d) { guardarDigitado(); iniciarTimer(Number(d.min), C.texto.trim()); fecharFolha(); navegar("hoje"); brinde(`Timer de ${d.min} min ligado.`); },
  "timer-parar"() { pararTimer(); desenhar(); },
  concluir: tocouEmConcluir,
  hoje(d) { alternarHoje(d.id); desenhar(); },
  editar(d) { abrirEdicaoDaqui(d.id); },
  "salvar-item"(d) { salvarItem(d.id); },
  triar(d) { abrirTriagem(d.id); },
  tri(d) { triar(d.o); },
  dia135: abrirDia135,
  "dia-alternar"(d) { alternarHoje(d.id); redesenharFolha(); },
  "dia-sapo"(d) { alternarSapo(d.id); redesenharFolha(); },
  torre: abrirTorre,
  "torre-min"(d) { const S = folhaAtual.S; S.min = Number(d.min); S.id = ""; S.n = 5; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },
  "torre-local"(d) { const S = folhaAtual.S; S.ctx = d.c || ""; S.id = ""; S.n = 5; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },
  /* o filtro "Quem faz?" e um so: o que se muda aqui vale na torre, no Hoje e nas Proximas */
  quem(d) {
    T.quem = d.q === "ia" || d.q === "eu" ? d.q : "";
    botoesMudaram();
    const S = folhaAtual && folhaAtual.S;
    if (S && "quem" in S) { S.quem = T.quem; S.id = ""; S.n = 5; redesenharFolha(); folhaNoTopo(); } else desenhar();
  },
  /* os filtros das Proximas (folha "Filtrar"): o que se muda aqui vale na hora, na lista de tras */
  filtrar: abrirFiltros,
  filtro(d) { mudarFiltro(d.g, d.v); },
  "filtro-tirar"(d) { mudarFiltro(d.g, ""); },
  "filtro-limpar"() { limparFiltros(); },
  "torre-fila"(d) { folhaAtual.S.id = d.id; botoesMudaram(); redesenharFolha(); folhaNoTopo(); },  // a missao nova fica no topo: sem isso, ela some acima da tela
  "torre-mais"() { folhaAtual.S.n += 5; redesenharFolha(); },
  "torre-ir"(d) {
    const it = item(d.id);
    if (!it || it.feitoEm || !ATIVAS.includes(it.lista) || !folhaAtual || !folhaAtual.S) return;  // concluida em outro lugar com a torre aberta
    const lim = folhaAtual.S.min;
    const min = Math.max(1, Math.min(it.minutos || 25, lim || 600));
    porEmHoje(it); Banco.item(it); botoesMudaram(); iniciarTimer(min, it.titulo, it.id); fecharFolha(); navegar("hoje"); brinde(`Missão aceita: ${min} min de foco.`);
  },
  revisao: abrirRevisao,
  "revisao-ok"() {
    const r = PV.cfg.revisao || {}, emDia = r.ultima && agora() - r.ultima < 10 * 864e5;
    Banco.cfg({ revisao: { ultima: agora(), sequencia: emDia ? (r.sequencia || 1) + 1 : 1 } }); fecharFolha(); brinde("Revisão feita. Sistema em dia.");
  },
  "abrir-plano"(d) { abrirPlano(d.id); },
  "fechar-plano"() { T.planoAberto = null; T.ordenar = null; desenhar(); window.scrollTo(0, 0); },
  "editar-plano"() { const p = planoAberto(); if (p) abrirEdicaoDoPlano(p); },
  "plano-salvar": salvarEdicaoDoPlano,
  copiloto() { const p = planoAberto(); if (!p) return; if (!Cap.amostra) return brinde("O copiloto só funciona com a página aberta dentro do Claude."); abrirCopiloto(p); },
  "copiloto-aceitar"() {
    const p = planoAberto(), S = folhaAtual && folhaAtual.S; if (!p || !S || !S.sug) return;
    S.sug.escalas.forEach((n, k) => { if (S.marca["e" + k]) p.escalas.push({ id: novoId(), nome: n, feita: false }); });
    S.sug.tempestades.forEach((s, k) => { if (S.marca["t" + k]) p.tempestades.push({ id: novoId(), nome: s.nome, planoB: s.planoB, escala: (p.escalas[p.escalas.length - 1] || {}).id || null, resolvida: false }); });
    Banco.plano(p); fecharFolha(); brinde("Sugestões adicionadas ao plano.");
  },
  "nova-tempestade"() { const p = planoAberto(); if (p) abrirTempestade(p); },
  "tempestade-salvar"() {
    const p = planoAberto(), nome = valor("#s-nome").trim(); if (!p) return; if (!nome) return brinde("Dê um nome ao risco.");
    p.tempestades.push({ id: novoId(), nome, escala: valor("#s-escala") || null, planoB: valor("#s-b").trim(), resolvida: false }); Banco.plano(p); fecharFolha();
  },
  "tempestade-passou"(d) { const p = planoAberto(), s = p && p.tempestades.find(x => x.id === d.id); if (!s) return; s.resolvida = !s.resolvida; Banco.plano(p); desenhar(); if (s.resolvida) brinde("Tempestade ficou para trás."); },
  "tempestade-apagar"(d) { const p = planoAberto(); if (!p) return; p.tempestades = p.tempestades.filter(x => x.id !== d.id); Banco.plano(p); desenhar(); },
  "decolar-de-novo"() { const p = planoAberto(); if (!p) return; p.estado = "em_voo"; Banco.plano(p); desenhar(); },
  "apagar-plano"() { if (T.planoAberto) pedirParaApagarPlano(T.planoAberto); },
  "confirmar-ok": tocouEmConfirmar,
  restaurar(d) { const it = item(d.id); if (!it) return; it.lista = "proximas"; it.feitoEm = null; Banco.item(it); PV.arquivo = PV.arquivo.filter(i => i.id !== it.id); desenhar(); brinde("Voltou para as próximas ações."); },
  "esvaziar-lixo"() { confirmar("Apagar de vez tudo o que está no lixo?", "Esvaziar", () => { for (const i of PV.arquivo.filter(x => x.lista === "lixo")) Banco.apagarItem(i.id); desenhar(); }); },
  "limpar-exemplos"() {
    for (const i of [...PV.itens.values(), ...PV.arquivo]) if (i.exemplo) Banco.apagarItem(i.id);
    for (const p of [...PV.planos.values()]) if (p.exemplo) Banco.apagarPlano(p.id);
    desenhar(); brinde("Exemplos apagados. Agora é tudo seu.");
  },
  "ligar-agenda": ligarAgenda,
  "entrar-voltar"() { Entrar.etapa = "email"; Entrar.erro = ""; desenhar(); },
  sair() { confirmar(PV.pendentes ? `Há ${PV.pendentes} mudança(s) deste aparelho que ainda não subiram e serão perdidas se você sair agora. Sair mesmo assim?` : "Sair deste aparelho? Seus dados continuam guardados; para voltar, você entra de novo com o código.", "Sair", () => Banco.sair()); },
  "ligar-voz": pedirPermissoes,
  "segundo-plano": irParaSegundoPlano,
  "permissoes-programa"() { if (Prog.instalado) Prog.d.permissions.manage().catch(() => {}).then(async () => { try { permissoes = await Prog.d.permissions.state(); } catch (e) { /* segue como estava */ } aplicarPermissoes(); desenhar(); }); },
  "instalar-programa"(d, bt) {
    if (!Prog.d || !Prog.d.install) return;
    Prog.d.install.request().then(r => brinde(r === "installed" ? "Instalando. O Plano de Voo vai abrir como programa." : r === "cancelled" ? "Instalação cancelada." : "Não deu para instalar daqui. Use o menu da página no aplicativo do Claude.")).catch(() => brinde("Não deu para instalar daqui."));
  },
};
function navegarParaPlano() { T.rota = "planos"; try { history.replaceState(null, "", "#planos"); } catch (e) { /* sem historico */ } desenhar(); window.scrollTo(0, 0); }

const novoDaLinha = (form, campos) => { const t = form.t.value.trim(); if (!t) return null; form.t.value = ""; const it = novoItem(Object.assign({ titulo: t }, campos)); Banco.item(it); return it; };
/* Com "Com IA" ligado, a tarefa nova (sem IA) some da tela na hora: diz onde ela foi parar. */
const escondida = it => { if (it && T.quem === "ia") brinde("Criada. Está escondida pelo filtro Com IA."); return it; };
const FORMS = {
  hoje: f => escondida(novoDaLinha(f, { lista: "proximas", hoje: diaISO() })),
  entrada: f => novoDaLinha(f, { lista: "entrada" }),
  proximas: f => escondidaPelosFiltros(novoDaLinha(f, porLugares({ lista: "proximas" }, [ctxVivo(T.ctx)]))),
  aguardando: f => novoDaLinha(f, { lista: "aguardando" }),
  umdia: f => novoDaLinha(f, { lista: "umdia" }),
  escala(f) { const p = planoAberto(), t = f.t.value.trim(); if (!p || !t) return; f.t.value = ""; p.escalas.push({ id: novoId(), nome: t, feita: false }); Banco.plano(p); },
  diario(f) { const p = planoAberto(), t = f.t.value.trim(); if (!p || !t) return; f.t.value = ""; p.diario.push({ t: agora(), texto: t }); Banco.plano(p); },
  ...FORMS_ENTRAR,
  ...FORMS_PLANOS,
  ...FORMS_ASSISTENTE,
  ...FORMS_ARRASTAR,
  ...FORMS_HANGAR,
  ...FORMS_AGORA,
};

/* ---------- ouvir a pagina ---------- */
document.addEventListener("click", ev => {
  const alvo = ev.target.closest ? ev.target : ev.target.parentElement; if (!alvo) return;
  const aj = alvo.closest("[data-ajuda]"); if (aj) { ev.preventDefault(); return mostrarBalao(aj); }
  fecharBalao();
  if (alvo.id === "veu") { if (!toqueRepetido()) fecharFolha(); return; }  // o segundo toque de um toque duplo pode cair no fundo, quando a folha encolhe
  const tipo = alvo.closest("[data-tipo]");
  if (tipo) {
    guardarDigitado(); const t = tipo.dataset.tipo;
    if (t === "plano") return capturarPlano();
    if (t === "torre") return abrirTorre();
    C.tipo = t; return redesenharFolha("#c-texto");
  }
  const ir = alvo.closest("[data-ir]");
  if (ir && ir.dataset.ir) { if (ir.dataset.fecha) { folhaAtual = null; const v = $("#veu"); if (v) v.remove(); $("#mais").setAttribute("aria-expanded", "false"); } return navegar(ir.dataset.ir, ir.dataset.sub); }
  const b = alvo.closest("[data-acao]");
  if (b) { const f = ACOES[b.dataset.acao]; if (f) f(b.dataset, b, ev); return; }
  const ctx = alvo.closest("[data-ctx]"); if (ctx) { T.ctx = ctx.dataset.ctx; return desenhar(); }
  const sub = alvo.closest("[data-sub]"); if (sub) { T.sub = sub.dataset.sub; return desenhar(); }
  const ps = alvo.closest("[data-psub]"); if (ps) { T.planosSub = ps.dataset.psub; return desenhar(); }
  const as = alvo.closest("[data-asub]"); if (as) { T.arquivoSub = as.dataset.asub; if (T.arquivoSub === "registro") carregarRegistro(); return desenhar(); }
});
document.addEventListener("submit", ev => {
  const f = ev.target.closest("form[data-form]"); if (!f) return;
  ev.preventDefault(); const fn = FORMS[f.dataset.form]; if (!fn) return;
  if (fn(f) !== "folha") desenhar();
});
document.addEventListener("input", ev => { if (ev.target.id === "busca") { T.busca = ev.target.value; desenhar(); } mudouNoAviso(ev.target, "input"); guardarLinhaFim(ev.target); if (/^(e-quando|t-dia|t-hora)$/.test(ev.target.id)) atualizarAvisoDaGrade(); digitouNoAssistente(); });
document.addEventListener("change", ev => {
  const el = ev.target;
  guardarLinhaFim(el);
  if (el.dataset && el.dataset.marca && folhaAtual && folhaAtual.S) folhaAtual.S.marca[el.dataset.marca] = el.checked;
  if (el.id === "e-plano") mostrarEscalas(el.value);
  if (el.id === "e-bloco-dia") escolherDiaDoBloco(el.value, true);
  if (el.id === "e-hoje") mudouFazerHoje(el.checked);
  if (el.id === "e-dia") mudouFazerNoDia(el.value);
  if (/^[etc]-sub$/.test(el.id)) mudouSubDoDestino(el);
  if (el.id === "gr-rot-de" || el.id === "gr-rot-ate") mudouPeriodoDaRotina();
  mudouNoAviso(el, "change");
  digitouNoAssistente();
  if (el.id === "arquivo-foto") { for (const a of el.files) anexar(a); el.value = ""; }
});
document.addEventListener("keydown", ev => {
  if ($("#visor")) {  // o visor por cima de tudo: so ele ouve o teclado
    if (ev.key === "Escape") { ev.preventDefault(); fecharVisor(); }
    else if (ev.key === "ArrowLeft") passarFoto(-1);
    else if (ev.key === "ArrowRight") passarFoto(1);
    return;
  }
  if (ev.key === "Escape") { if ($("#balao")) return fecharBalao(); if (folhaAtual) return fecharFolha(); }
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.id === "c-texto") { ev.preventDefault(); capturar(); }
  if (ev.key === "Enter" && ev.target.id === "p-texto") { ev.preventDefault(); ACOES_SUBTAREFAS["passo-salvar"](); }
  if (ev.key === "Enter" && ev.target.id === "e-sub-novo") { ev.preventDefault(); ACOES_SUBTAREFAS["sub-add"]({ id: folhaAtual && folhaAtual.id }); }
  if (ev.key === "Enter" && !ev.shiftKey && ev.target.id === "c-texto" && ev.target.tagName === "INPUT" && C.tipo === "lembrete") { ev.preventDefault(); capturar(); }
  if (!folhaAtual && !ev.ctrlKey && !ev.metaKey && !ev.altKey && (ev.key === "+" || ev.key === "n") && !/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) { ev.preventDefault(); abrirCaptura(); }
});
document.addEventListener("paste", ev => {
  if (!listaDeFotosDaFolha() || !ev.clipboardData) return;
  const imagens = [...ev.clipboardData.files].filter(a => a.type.startsWith("image/"));
  if (imagens.length) { ev.preventDefault(); imagens.forEach(anexar); }
});
/* a pagina saiu da frente (trocou de app, fechou a aba): guarda o que estava escrito no assistente */
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") guardarAssistente(); });
window.addEventListener("pagehide", () => guardarAssistente());
window.addEventListener("popstate", () => { if ($("#visor")) fecharVisor(true); });  // voltar do Android ou do navegador
window.addEventListener("hashchange", () => { if (lerItemDoEndereco()) return; const r = location.hash.slice(1); if (["hoje", "entrada", "acoes", "planos", "arquivo"].includes(r) && r !== T.rota) navegar(r); });

/* ---------- partida ---------- */
(function iniciar() {
  const r = location.hash.slice(1); if (["hoje", "entrada", "acoes", "planos", "arquivo"].includes(r)) T.rota = r;
  $("#mais").addEventListener("click", () => (folhaAtual ? fecharFolha() : abrirCaptura()));
  desenhar();
  Banco.ligar(aoMudarDados);
  lerItemDoEndereco();
  (async () => {
    const c = window.claude;
    if (!c || typeof c.use !== "function") { Agenda.estado = "indisponivel"; return; }
    const pegar = n => c.use(n).catch(() => null);
    [Cap.mcp, Cap.ditado, Cap.fotos, Cap.amostra] = await Promise.all([pegar("mcp"), pegar("dictation"), pegar("assets"), pegar("sample")]);
    if (!Cap.mcp) Agenda.estado = "indisponivel";
    ligarDitado(); aoMudarDados();
  })();
  ligarPrograma();
  ligarNativo();
  if (Banco.nuvem) {
    Cap.fotos = Banco.fotos;
    window.addEventListener("online", () => Banco.voltouRede());
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && PV.pronto) { Banco.voltouRede(); aquecerLugar(); } });
  }
  document.getElementById("voz-anotar").addEventListener("click", receberFraseDitada);
  setInterval(atualizarCronometro, 500);
  setInterval(conferirLembretes, 20000);
  setInterval(conferirHorarios, 30000);
  setInterval(() => { if (varreuEm && varreuEm !== diaISO()) { varrer(); gerarNaViradaDoDia(agora()); desenhar(); } }, 60000);
})();
