// Acoes que se repetem (src/recorrencia.js): regras do calendario, datas de cada ocorrencia e geracao.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";
import { assentar, carregar as carregarNuvem, supabaseFalso } from "./apoio-integracao.mjs";

const J = v => JSON.stringify(v);
const MES = d => ({ tipo: "mes", diaDoMes: d });
const SEG_QUA = { tipo: "semana", dias: [1, 3] };
const serie = (mais = {}) => Object.assign({ regra: { tipo: "dia" }, modelo: { titulo: "Pagar boleto", lista: "proximas" }, datas: { lembrete: null, prazo: null, dia: null },
  inicio: "2026-12-01", ate: null, geradaAte: "2026-12-01" }, mais);
const meioDia = iso => { const [a, m, d] = iso.split("-").map(Number); return new Date(a, m - 1, d, 12, 0).getTime(); };
const itens = m => m.r("[...PV.itens.values()].map(i => i.id).sort()");
/* Os gestos de excluir sao das telas (a ficha e a folha "Excluir uma acao que se repete"). Aqui vale o que eles
   gravam, como o 3.0 gravava (folhas.js: mandarParaOLixo e excluirDaSerie), para provar as regras da geracao. */
const paraOLixo = (m, id) => m.r(`{ const x = acharItem(${J(id)}); x.lista = "lixo"; Banco.item(x); }`);
const excluirDaSerie = (m, id, modo) => m.r(`(() => {
  const it = acharItem(${J(id)}), s = serieDoItem(it), sid = it.serie.id, sair = o => { o.lista = "lixo"; Banco.item(o); };
  if (${J(modo)} === "proximas") {
    const ate = somarDias(it.serie.data, -1);
    sair(it); lixoDepoisDe(sid, it.serie.data, it.id);
    Banco.cfg({ ["serie." + sid]: Object.assign(copia(s), { ate: s.ate && s.ate < ate ? s.ate : ate }) });
  } else { for (const o of ocorrenciasAbertas(sid)) sair(o); Banco.cfg({ ["serie." + sid]: null, ["gerada." + sid]: null }); }
})()`);

/* ---------- foco 2: o calendario ---------- */
test("todo mes no dia 31: fevereiro vira 28 (29 no bissexto), abril vira 30, dezembro fica 31", () => {
  const m = carregar();
  assert.deepEqual(m.r(`proximasDatas(${J(MES(31))}, "2027-01-31", "2027-12-31", 99)`),
    ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30", "2027-07-31", "2027-08-31", "2027-09-30", "2027-10-31", "2027-11-30", "2027-12-31"]);
  assert.deepEqual(m.r(`proximasDatas(${J(MES(31))}, "2028-01-31", null, 2)`), ["2028-02-29", "2028-03-31"]);
  assert.deepEqual(m.r(`proximasDatas(${J(MES(30))}, "2027-02-27", null, 3)`), ["2027-02-28", "2027-03-30", "2027-04-30"]);
  // de dezembro para janeiro, e a propria data do inicio nunca entra (estritamente depois)
  assert.deepEqual(m.r(`proximasDatas(${J(MES(10))}, "2026-12-10", null, 2)`), ["2027-01-10", "2027-02-10"]);
  assert.deepEqual(m.r(`proximasDatas(${J(MES(10))}, "2026-12-09", "2027-01-09", 9)`), ["2026-12-10"]);
});

test("toda semana com seg e qua, comecando numa terca: quarta, segunda, quarta", () => {
  const m = carregar();
  assert.equal(m.r('diaDaSemana("2026-12-08")'), 2);  // uma terca
  assert.deepEqual(m.r(`proximasDatas(${J(SEG_QUA)}, "2026-12-08", null, 4)`), ["2026-12-09", "2026-12-14", "2026-12-16", "2026-12-21"]);
  const s = serie({ regra: SEG_QUA, inicio: "2026-12-08", geradaAte: "2026-12-08" });
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(s)}, "2026-12-08")`), ["2026-12-09"]);
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(s)}, "2026-12-15")`), ["2026-12-09", "2026-12-14", "2026-12-16"]);
  // sem dia marcado nao ha data (e nao trava)
  assert.deepEqual(m.r(`proximasDatas({ tipo: "semana", dias: [] }, "2026-12-08", null, 3)`), []);
});

/* ---------- foco 3: atraso longo ---------- */
test("tres meses de atraso numa serie diaria: so as 31 mais recentes, mais a proxima depois de hoje", () => {
  const m = carregar();
  const s = serie({ inicio: "2026-09-01", geradaAte: "2026-09-01" });
  const datas = m.r(`ocorrenciasAGerar(${J(s)}, "2026-12-09")`);
  assert.equal(datas.length, 32);
  assert.deepEqual([datas[0], datas[30], datas[31]], ["2026-11-09", "2026-12-09", "2026-12-10"]);
  // gravando: 32 itens, e geradaAte para na proxima
  m.r(`PV.cfg = { "serie.s1": ${J(s)} }`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`), 32);
  assert.equal(itens(m).length, 32);
  assert.equal(m.r('PV.cfg["gerada.s1"]'), "2026-12-10", "o avanco mora numa chave propria");
  assert.deepEqual(m.r('PV.cfg["serie.s1"]'), s, "o gerador nunca regrava a serie");
  assert.ok(!m.r('PV.itens.has("r-s1-20261108")'), "as mais antigas foram puladas");
});

/* ---------- ids e copia do modelo ---------- */
test("o id da ocorrencia e r-<serie>-AAAAMMDD, sem @, e a ocorrencia copia o modelo e poe as datas", () => {
  const m = carregar();
  assert.equal(m.r('idDaOcorrencia("abc", "2027-01-10")'), "r-abc-20270110");
  const s = serie({ regra: MES(10), modelo: { titulo: "Pagar boleto", nota: "linha digitavel", lista: "aguardando", rota: "saude", sub: "x", milhas: 500, minutos: 10,
    contexto: "pc", contextos: ["pc", "celular"], quem: "Banco", urgente: true, importante: true, alarme: "insistente" }, datas: { lembrete: { dias: -2, hora: "09:00" }, prazo: { dias: 0, hora: "" }, dia: null } });
  const it = m.r(`novaOcorrencia(${J(s)}, "abc", "2027-01-10")`);
  assert.equal(it.id, "r-abc-20270110");
  assert.ok(!it.id.includes("@"));
  assert.deepEqual(it.serie, { id: "abc", data: "2027-01-10" });
  assert.deepEqual([it.titulo, it.nota, it.lista, it.rota, it.sub, it.milhas, it.minutos, it.quem, it.urgente, it.importante, it.alarme],
    ["Pagar boleto", "linha digitavel", "aguardando", "saude", "x", 500, 10, "Banco", true, true, "insistente"]);
  assert.deepEqual([it.contexto, it.contextos], ["pc", ["pc", "celular"]]);
  assert.deepEqual([it.quando, it.prazo, it.dia, it.hoje, it.feitoEm], ["2027-01-08T09:00", "2027-01-10", null, null, null]);
  assert.equal(m.r(`novaOcorrencia(${J(s)}, "abc", "2027-01-10").id`), it.id, "o mesmo id nos dois aparelhos");
});

test("rodar a geracao de novo, ou em outro aparelho com a mesma serie, nao duplica nada", () => {
  const m = carregar();
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ regra: MES(10), inicio: "2026-11-10", geradaAte: "2026-11-10" }))} }`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-12")})`), 2);
  assert.deepEqual(itens(m), ["r-s1-20261210", "r-s1-20270110"]);
  // o outro aparelho ainda tinha a serie velha: cria os mesmos ids, e o Banco nao cria o que ja existe
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ regra: MES(10), inicio: "2026-11-10", geradaAte: "2026-11-10" }))} }; __gravou.length = 0`);
  m.r(`gerarOcorrencias(${meioDia("2026-12-12")})`);
  assert.equal(m.r('__gravou.filter(g => g[0] === "item").length'), 0);
  assert.deepEqual(itens(m), ["r-s1-20261210", "r-s1-20270110"]);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-12")})`), 0, "nada novo: nem grava a configuracao");
});

/* ---------- as datas de cada ocorrencia ---------- */
test("aplicarDatas guarda a distancia ate a ancora: lembrete 2 dias antes as 09:00 e prazo no dia", () => {
  const m = carregar();
  const datas = { lembrete: { dias: -2, hora: "09:00" }, prazo: { dias: 0, hora: "" }, dia: null };
  assert.deepEqual(m.r(`aplicarDatas(${J(datas)}, "2027-01-10")`), { quando: "2027-01-08T09:00", prazo: "2027-01-10" });
  assert.deepEqual(m.r(`aplicarDatas(${J(datas)}, "2027-03-01")`), { quando: "2027-02-27T09:00", prazo: "2027-03-01" }, "atravessa o mes");
  assert.deepEqual(m.r(`aplicarDatas({ lembrete: null, prazo: { dias: 1, hora: "18:00" }, dia: { dias: -1 } }, "2027-01-10")`), { prazo: "2027-01-11T18:00", dia: "2027-01-09" });
  assert.deepEqual(m.r(`aplicarDatas({ lembrete: null, prazo: null, dia: null }, "2027-01-10")`), { dia: "2027-01-10" }, "sem nenhuma data: o dia");
  // e o caminho de volta, a partir da tarefa
  const tarefa = { quando: "2026-12-08T09:00", prazo: "2026-12-10", dia: null };
  assert.deepEqual(m.r(`datasDoModelo(${J(tarefa)}, "2026-12-10")`), datas);
  assert.equal(m.r(`ancoraDe(${J(tarefa)})`), "2026-12-08", "a ancora: o lembrete, depois o dia, depois o prazo");
  assert.equal(m.r(`ancoraDe({ dia: "2026-12-11", prazo: "2026-12-12T10:00" })`), "2026-12-11");
  assert.equal(m.r(`ancoraDe({ prazo: "2026-12-12T10:00" })`), "2026-12-12");
  assert.equal(m.r(`ancoraDe({}, "2026-12-09")`), "2026-12-09");
});

/* ---------- geradaAte e ate ---------- */
test("ate segura a geracao, geradaAte nunca volta, e a ocorrencia excluida nao volta", () => {
  const m = carregar();
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(serie({ inicio: "2026-12-18", geradaAte: "2026-12-19", ate: "2026-12-20" }))}, "2026-12-25")`), ["2026-12-20"]);
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(serie({ geradaAte: "2026-12-10", ate: "2026-12-09" }))}, "2026-12-09")`), []);
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(serie({ geradaAte: "2026-12-10" }))}, "2026-12-09")`), [], "a proxima ja existe");
  // a primeira ocorrencia no futuro: nada antes dela
  assert.deepEqual(m.r(`ocorrenciasAGerar(${J(serie({ inicio: "2026-12-20", geradaAte: "2026-12-20" }))}, "2026-12-09")`), []);
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))} }`);
  m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`);
  assert.deepEqual(itens(m), ["r-s1-20261209", "r-s1-20261210"]);
  paraOLixo(m, "r-s1-20261209");
  m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`);
  assert.deepEqual(itens(m), ["r-s1-20261210"], "a excluida nao volta");
});

test("o texto da regra", () => {
  const m = carregar();
  assert.equal(m.r('textoDaRegra({ tipo: "dia" })'), "↻ todo dia");
  assert.equal(m.r(`textoDaRegra(${J(SEG_QUA)})`), "↻ seg · qua");
  assert.equal(m.r('textoDaRegra({ tipo: "semana", dias: [6, 0] })'), "↻ dom · sáb");
  assert.equal(m.r(`textoDaRegra(${J(MES(10))})`), "↻ todo dia 10");
});

test("so gera depois de ler os dados (na nuvem, depois da primeira leitura do banco nesta sessao)", () => {
  const m = carregar();
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))} }`);
  m.r("PV.pronto = false");
  assert.equal(m.r(`gerarSePuder(${meioDia("2026-12-09")})`), 0);
  m.r("PV.pronto = true; Banco.nuvem = true; PV.leuEm = 0");
  assert.equal(m.r(`gerarSePuder(${meioDia("2026-12-09")})`), 0, "so o que estava guardado no aparelho: espera o banco");
  m.r("PV.leuEm = agora() - 60000");
  assert.equal(m.r(`gerarSePuder(${meioDia("2026-12-09")})`), 0, "lido ha um minuto (o aparelho dormiu): espera ler de novo");
  m.r("PV.leuEm = agora() - 5000");
  assert.equal(m.r(`gerarSePuder(${meioDia("2026-12-09")})`), 2, "lido agora ha pouco");
  m.r("delete Banco.nuvem; PV.leuEm = 0; PV.itens.clear()");
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))} }`);
  assert.equal(m.r(`gerarSePuder(${meioDia("2026-12-09")})`), 2, "sem nuvem (previa): basta estar pronto");
});

test("a pagina gera ao carregar, quando chegam dados e na virada do dia", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("../src/acoes.js", import.meta.url), "utf8");
  const aoMudar = fonte.slice(fonte.indexOf("function aoMudarDados"), fonte.indexOf("/* ---------- o que cada botao faz"));
  assert.match(aoMudar, /gerarSePuder\(agora\(\)\)/);
  assert.match(fonte, /varreuEm !== diaISO\(\)\) \{ varrer\(\); gerarNaViradaDoDia\(agora\(\)\);/);
});

test("na virada do dia, na nuvem, primeiro le o banco; sem nuvem, gera direto", async () => {
  const m = carregar();
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))} }; var __leu = 0; Banco.atualizar = () => { __leu++; return Promise.resolve(true); }`);
  m.r("Banco.nuvem = true; PV.leuEm = agora() - 8 * 3600000");
  assert.equal(m.r(`gerarNaViradaDoDia(${meioDia("2026-12-09")})`), 0);
  assert.deepEqual([m.r("__leu"), itens(m)], [1, []], "nada nasce antes da leitura nova");
  m.r("delete Banco.nuvem");
  assert.equal(m.r(`gerarNaViradaDoDia(${meioDia("2026-12-09")})`), 2);
});

test("o avanco da geracao (gerada.<id>) vale junto com o geradaAte da serie: o maior dos dois", () => {
  const m = carregar();
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))}, "gerada.s1": "2026-12-10" }`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`), 0);
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-09" }))}, "gerada.s1": "2026-12-01" }`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`), 1);
  assert.deepEqual(itens(m), ["r-s1-20261210"]);
  m.r(`PV.cfg = { "serie.s2": null, "gerada.s2": "2026-12-01" }; __cfg.length = 0`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-09")})`), 0, "serie apagada nao gera");
  m.r(`PV.cfg = { "serie.s1": ${J(serie({ geradaAte: "2026-12-08" }))}, "serie.s3": ${J(serie({ geradaAte: "2026-12-08" }))} }; __cfg.length = 0; PV.itens.clear()`);
  assert.equal(m.r(`gerarOcorrencias(${meioDia("2026-12-09")}, "s3")`), 2, "so a serie pedida");
  assert.deepEqual(itens(m), ["r-s3-20261209", "r-s3-20261210"]);
  assert.deepEqual(m.r("__cfg"), [{ "gerada.s3": "2026-12-10" }], "o gerador so grava gerada.<id>");
});

/* ---------- foco 1: dois aparelhos ---------- */
/* o juntar_cfg do banco de verdade: a configuracao se junta chave por chave */
function juntarCfgPorChave(sb) {
  const set0 = sb.tabelas.config.set.bind(sb.tabelas.config);
  sb.tabelas.config.set = (k, linha) => { const antes = sb.tabelas.config.get(k); return set0(k, antes ? Object.assign({}, linha, { dados: Object.assign({}, antes.dados, linha.dados) }) : linha); };
}
const DIA = "2026-12-09", T = meioDia(DIA);
async function aparelho(sb) { const m = carregarNuvem({ sb }); await m.r("Banco.ligar(aoMudarDados)"); await assentar(); return m; }
test("PC e celular gerando a mesma ocorrencia dao um item so; a excluida nao volta com um geradaAte velho", async () => {
  const sb = supabaseFalso(), velha = serie({ geradaAte: "2026-12-08" });
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": velha } });
  const pc = await aparelho(sb), cel = await aparelho(sb);
  pc.r(`gerarSePuder(${T})`); cel.r(`gerarSePuder(${T})`);
  await assentar(12);
  assert.deepEqual([...sb.tabelas.itens.keys()].sort(), ["r-s1-20261209", "r-s1-20261210"]);
  for (const m of [pc, cel]) assert.deepEqual(m.r("[...PV.itens.keys()].sort()"), ["r-s1-20261209", "r-s1-20261210"]);
  // o PC exclui a de hoje
  paraOLixo(pc, "r-s1-20261209");
  await assentar(12);
  assert.equal(sb.tabelas.itens.get("r-s1-20261209").dados.lista, "lixo");
  // o celular le o banco de novo, mas ainda gera com a serie velha (geradaAte de ontem)
  await cel.r("Banco.atualizar()");
  cel.r(`PV.cfg = Object.assign({}, PV.cfg, { "serie.s1": ${J(velha)} })`);
  cel.r(`gerarOcorrencias(${T})`);
  await assentar(20);
  assert.equal(sb.tabelas.itens.get("r-s1-20261209").dados.lista, "lixo", "o banco nao recria o que existe");
  assert.equal(sb.tabelas.itens.size, 2);
  assert.ok(!cel.r('PV.itens.has("r-s1-20261209")'), "o celular adota a do banco, no lixo");
});


/* O celular dorme com a pagina aberta (sem o ao vivo); no PC ele exclui. Na manha seguinte o relogio da virada
   do dia dispara antes de o banco ser lido de novo. */
async function celularQueDormiu(modo) {
  const sb = supabaseFalso(), s = serie({ inicio: "2026-12-08", geradaAte: "2026-12-10" });
  juntarCfgPorChave(sb);
  sb.tabelas.config.set("u1", { dono: "u1", dados: { "serie.s1": s } });
  for (const d of ["2026-12-09", "2026-12-10"]) {
    const id = "r-s1-" + d.replace(/-/g, "");
    sb.tabelas.itens.set(id, { id, dono: "u1", lista: "proximas", dados: { id, titulo: "Remédio", lista: "proximas", dia: d, serie: { id: "s1", data: d }, mudado: 1 } });
  }
  const pc = await aparelho(sb), cel = await aparelho(sb);
  excluirDaSerie(pc, "r-s1-20261210", modo);
  await assentar(20);
  const T11 = meioDia("2026-12-11");
  cel.r("PV.leuEm = agora() - 8 * 3600000");          // a ultima leitura foi ontem a noite
  assert.equal(cel.r(`gerarSePuder(${T11})`), 0, "sem ler o banco de novo, nada nasce");
  cel.r(`gerarNaViradaDoDia(${T11})`);               // a virada do dia rele o banco...
  await assentar(20);
  cel.r(`gerarSePuder(${T11})`);                     // ...e a resposta cai no aoMudarDados, que gera
  await assentar(20);
  return { sb, cel, s, T11 };
}
const novosNoBanco = sb => [...sb.tabelas.itens.keys()].filter(k => k > "r-s1-20261210");
test("o celular que dormiu: a serie apagada (Todas) no outro aparelho nao volta", async () => {
  const { sb, cel, s, T11 } = await celularQueDormiu("todas");
  assert.equal(sb.tabelas.config.get("u1").dados["serie.s1"], null);
  assert.deepEqual(novosNoBanco(sb), []);
  assert.equal(sb.tabelas.itens.get("r-s1-20261210").dados.lista, "lixo");
  // mesmo uma geracao com a serie velha que escapasse nao regrava a serie: o gerador so grava gerada.<id>
  cel.r(`PV.cfg = Object.assign({}, PV.cfg, { "serie.s1": ${J(s)} }); gerarOcorrencias(${T11})`);
  await assentar(20);
  assert.equal(sb.tabelas.config.get("u1").dados["serie.s1"], null);
});
test("o celular que dormiu: Esta e as proximas feita no outro aparelho nao e desfeita", async () => {
  const { sb, cel, s, T11 } = await celularQueDormiu("proximas");
  assert.equal(sb.tabelas.config.get("u1").dados["serie.s1"].ate, "2026-12-09");
  assert.deepEqual(novosNoBanco(sb), []);
  cel.r(`PV.cfg = Object.assign({}, PV.cfg, { "serie.s1": ${J(s)} }); gerarOcorrencias(${T11})`);
  await assentar(20);
  assert.equal(sb.tabelas.config.get("u1").dados["serie.s1"].ate, "2026-12-09", "o ate continua");
});

/* ---------- a etiqueta da serie (vindos de recorrencia-ficha.test.mjs, que saiu na 4.0) ---------- */
/* uma serie todo dia 10 com tres ocorrencias abertas: 10/11, 10/12 e 10/01; hoje e 10/12/2026 */
function comSerieDoDia10() {
  const S1 = serie({ regra: MES(10), modelo: { titulo: "Pagar boleto", nota: "", lista: "proximas", milhas: 250 }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null },
    inicio: "2026-11-10", geradaAte: "2027-01-10" });
  const ocorrencias = ["2026-11-10", "2026-12-10", "2027-01-10"].map(d => ({ id: `r-s1-${d.replace(/-/g, "")}`, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null,
    prazo: d, milhas: 250, serie: { id: "s1", data: d } }));
  const m = carregar({ agoraEm: new Date(2026, 11, 10, 12, 0).getTime(), itens: ocorrencias });
  m.r(`PV.cfg = { "serie.s1": ${J(S1)} }`);
  return m;
}
test("a etiqueta de toda ocorrencia aberta tem o texto da regra", () => {
  const m = comSerieDoDia10();
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes('<span class="etq">↻ todo dia 10</span>'));
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { regra: { tipo: "semana", dias: [1, 3] } })');
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes(">↻ seg · qua<"));
  m.r('PV.cfg["serie.s1"].regra = { tipo: "dia" }');
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes(">↻ todo dia<"));
  m.r('PV.itens.get("r-s1-20261210").feitoEm = 5');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes("↻"), "concluida: sem etiqueta");
  m.r('PV.cfg["serie.s1"] = null');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻"), "serie apagada: sem etiqueta");
});

test("sem etiqueta na ocorrencia em que a serie acabou", () => {
  const m = comSerieDoDia10();
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { ate: "2026-12-10" })');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261210"))').includes("↻"), "acabou nesta");
  assert.ok(m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻ todo dia 10"), "a de antes continua mostrando");
});

test("sem etiqueta na ocorrencia anterior quando nenhuma outra vem depois dela", () => {
  const m = comSerieDoDia10();
  /* "Esta e as proximas" na de 10/12: ate = 09/12, a de 10/11 fica sendo a ultima da serie */
  m.r('PV.cfg["serie.s1"] = Object.assign({}, PV.cfg["serie.s1"], { ate: "2026-12-09" })');
  assert.ok(!m.r('etiquetas(PV.itens.get("r-s1-20261110"))').includes("↻"), "a serie acabou depois dela");
});

/* ---------- criar e mudar a regra (vindos de recorrencia-ficha/-excluir.test.mjs, que sairam na 4.0) ----------
   As regras que a ficha chama antes de gravar a tarefa. A tela (o campo Repetir, a pergunta, a folha Excluir) e
   testada em ficha.test.mjs; aqui, so o que cada regra grava. */
const AGORA_10 = new Date(2026, 11, 10, 12, 0).getTime();  // quinta, 10/12/2026
const tarefaDe = (id, mais = {}) => Object.assign({ id, titulo: "Pagar boleto", lista: "proximas", plano: null, escala: null }, mais);
/* cria a serie a partir da tarefa (o que a ficha faz ao salvar) e roda o "depois" (gerar so a serie nova) */
const criar = (m, id, regra) => m.r(`(() => { const it = PV.itens.get(${J(id)}), depois = criarSerieDoItem(it, ${J(regra)}); Banco.item(it); depois(); return it.serie; })()`);

test("a regra limpa: semana sem dia e dia do mes fora de 1 a 31 nao valem; caiNaRegra no fim do mes", () => {
  const m = carregar();
  assert.deepEqual(m.r('regraValida({ tipo: "semana", dias: [3, "1", 1, 9, -1] })'), { tipo: "semana", dias: [1, 3] });
  for (const ruim of ['{ tipo: "semana", dias: [] }', '{ tipo: "mes", diaDoMes: 0 }', '{ tipo: "mes", diaDoMes: 32 }', '{ tipo: "ano" }', "null"]) assert.equal(m.r(`regraValida(${ruim})`), null, ruim);
  assert.equal(m.r('mesmaRegra({ tipo: "semana", dias: [3, 1] }, { tipo: "semana", dias: [1, 3] })'), true);
  assert.equal(m.r('mesmaRegra({ tipo: "dia" }, null)'), false);
  assert.equal(m.r('caiNaRegra({ tipo: "mes", diaDoMes: 31 }, "2027-04-30")'), true, "31 em abril e o 30");
  assert.equal(m.r('caiNaRegra({ tipo: "mes", diaDoMes: 31 }, "2027-04-29")'), false);
  assert.equal(m.r('caiNaRegra({ tipo: "semana", dias: [4] }, "2026-12-10")'), true);
});

test("criar a serie: Todo mes dia 10 numa tarefa com prazo em 10/12 vira a de 10/12 e a de 10/01 ja nasce", () => {
  const m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { prazo: "2026-12-10", nota: "codigo de barras", minutos: 10, rota: "saude", contexto: "pc", contextos: ["pc", "rua"] })] });
  const serie = criar(m, "a", MES(10)), sid = serie.id;
  assert.deepEqual(serie, { id: sid, data: "2026-12-10" });
  const s = m.r(`PV.cfg["serie.${sid}"]`);
  assert.deepEqual([s.regra, s.inicio, s.ate, s.geradaAte], [MES(10), "2026-12-10", null, "2026-12-10"]);
  assert.deepEqual(s.datas, { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null });
  assert.deepEqual([s.modelo.titulo, s.modelo.nota, s.modelo.lista, s.modelo.minutos, s.modelo.rota, s.modelo.contextos], ["Pagar boleto", "codigo de barras", "proximas", 10, "saude", ["pc", "rua"]]);
  const jan = m.it(`r-${sid}-20270110`);
  assert.deepEqual([jan.prazo, jan.nota, jan.contexto, jan.serie], ["2027-01-10", "codigo de barras", "pc", { id: sid, data: "2027-01-10" }]);
  assert.equal(m.r(`PV.cfg["gerada.${sid}"]`), "2027-01-10");
});

test("criar a serie: a data que cai na regra e a ancora (lembrete 2 dias antes); toda semana comeca na data da regra", () => {
  let m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { quando: "2026-12-08T09:00", prazo: "2026-12-10" })] });
  let sid = criar(m, "a", MES(10)).id;
  assert.deepEqual(m.r(`PV.cfg["serie.${sid}"].datas`), { lembrete: { dias: -2, hora: "09:00" }, prazo: { dias: 0, hora: "" }, dia: null });
  assert.deepEqual([m.it(`r-${sid}-20270110`).quando, m.it(`r-${sid}-20270110`).prazo], ["2027-01-08T09:00", "2027-01-10"]);
  // a terca 08/12 nao e seg nem qua: a tarefa fica como a de quarta 09/12, e a proxima e a segunda 14/12
  m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { dia: "2026-12-08" })] });
  const s = criar(m, "a", SEG_QUA);
  assert.equal(s.data, "2026-12-09");
  assert.equal(m.it(`r-${s.id}-20261214`).dia, "2026-12-14");
  assert.deepEqual(m.r(`inicioDaSerie(${J(SEG_QUA)}, { dia: "2026-12-09" })`), { ancora: "2026-12-09", data: "2026-12-09" });
});

test("criar a serie numa tarefa antiga comeca de hoje; sem nenhuma data, a tarefa ganha o dia da primeira", () => {
  let m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { dia: "2026-09-01" })] });
  const sid = criar(m, "a", { tipo: "dia" }).id;
  assert.deepEqual([m.it("a").serie.data, m.r(`PV.cfg["serie.${sid}"].geradaAte`)], ["2026-09-01", "2026-12-09"]);
  assert.deepEqual(m.r("[...PV.itens.keys()].sort()"), ["a", `r-${sid}-20261210`, `r-${sid}-20261211`], "so a de hoje e a de amanha");
  assert.equal(m.r('geradaAteDaFicha("2026-12-20")'), "2026-12-20");
  m = carregar({ agoraEm: new Date(2026, 11, 9, 12, 0).getTime(), itens: [tarefaDe("a")] });
  const s = criar(m, "a", MES(10));
  assert.deepEqual([s.data, m.it("a").dia], ["2026-12-10", "2026-12-10"]);
  assert.deepEqual(m.r(`PV.cfg["serie.${s.id}"].datas`), { lembrete: null, prazo: null, dia: null });
});

/* uma serie todo dia 10 com tres ocorrencias abertas: 10/11, 10/12 e 10/01 */
const S10 = () => serie({ regra: MES(10), modelo: { titulo: "Pagar boleto", nota: "", lista: "proximas", milhas: 250 }, datas: { lembrete: null, prazo: { dias: 0, hora: "" }, dia: null },
  inicio: "2026-11-10", geradaAte: "2027-01-10" });
function tresOcorrencias(mudar = {}) {
  const its = ["2026-11-10", "2026-12-10", "2027-01-10"].map(d => tarefaDe(`r-s1-${d.replace(/-/g, "")}`, Object.assign({ prazo: d, milhas: 250, serie: { id: "s1", data: d } }, mudar[d] || {})));
  const m = carregar({ agoraEm: AGORA_10, itens: its });
  m.r(`PV.cfg = { "serie.s1": ${J(S10())} }`);
  return m;
}
const mudarRegra = (m, id, regra, conteudo = []) => m.r(`(() => { const it = PV.itens.get(${J(id)}), depois = mudarRegraDaOcorrencia(it, serieDoItem(it), ${J(regra)}, ${J(conteudo)});
  Banco.item(it); if (depois) depois(); return it.serie || null; })()`);

test("mudar a regra numa ocorrencia: a velha acaba nesta, as abertas depois vao para o lixo e nasce a nova com o modelo da velha", () => {
  const m = tresOcorrencias();
  const s = mudarRegra(m, "r-s1-20261210", { tipo: "semana", dias: [4] });
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2026-12-10");
  assert.ok(!m.r('PV.itens.has("r-s1-20270110")'));
  assert.equal(m.r('__gravou.filter(g => g[1].id === "r-s1-20270110").pop()[1].lista'), "lixo");
  assert.equal(m.it("r-s1-20261110").lista, "proximas", "a de antes fica");
  const nova = m.r(`PV.cfg["serie.${s.id}"]`);
  assert.notEqual(s.id, "s1");
  assert.deepEqual([s.data, nova.inicio, nova.ate, nova.regra], ["2026-12-10", "2026-12-10", null, { tipo: "semana", dias: [4] }]);
  assert.deepEqual([nova.modelo, nova.datas], [S10().modelo, S10().datas]);
  assert.equal(m.it(`r-${s.id}-20261217`).prazo, "2026-12-17");
});

test("mudar a regra numa ocorrencia adiada usa o dia planejado; Nao acaba a serie e a tarefa vira comum", () => {
  let m = tresOcorrencias({ "2026-12-10": { prazo: "2026-12-15" } });
  const s = mudarRegra(m, "r-s1-20261210", { tipo: "dia" });
  assert.deepEqual([m.r('PV.cfg["serie.s1"].ate'), s.data, m.it("r-s1-20261210").prazo], ["2026-12-10", "2026-12-10", "2026-12-15"]);
  assert.equal(m.it(`r-${s.id}-20261211`).prazo, "2026-12-11");
  m = tresOcorrencias();
  assert.equal(mudarRegra(m, "r-s1-20261210", null), null);
  assert.equal(m.r('PV.cfg["serie.s1"].ate'), "2026-12-10");
  assert.equal(m.it("r-s1-20261210").serie, undefined);
  assert.ok(!m.r('PV.itens.has("r-s1-20270110")'));
  assert.equal(m.r(`gerarOcorrencias(${new Date(2027, 2, 1, 12).getTime()})`), 0, "nada mais nasce");
});

test("Esta e as proximas: o modelo e as abertas depois desta recebem os campos; as de antes e as datas ficam", () => {
  const m = tresOcorrencias({ "2026-11-10": { prazo: "2026-12-20" } });  // a de novembro adiada para depois desta
  m.r('{ const it = PV.itens.get("r-s1-20261210"); Object.assign(it, { titulo: "Pagar a luz", rota: "saude" }); aplicarNasProximas(it, ["titulo", "rota"]); }');
  const modelo = m.r('PV.cfg["serie.s1"].modelo');
  assert.deepEqual([modelo.titulo, modelo.rota, modelo.milhas], ["Pagar a luz", "saude", 250]);
  assert.deepEqual([m.it("r-s1-20270110").titulo, m.it("r-s1-20270110").rota, m.it("r-s1-20270110").prazo], ["Pagar a luz", "saude", "2027-01-10"]);
  assert.deepEqual([m.it("r-s1-20261110").titulo, m.it("r-s1-20261110").rota], ["Pagar boleto", undefined], "o dia planejado manda, nao o adiado");
  assert.deepEqual(m.r('copiarDoItem({}, { contexto: "pc", contextos: ["pc", "rua"], quem: null }, ["lugares", "quem"])'), { contextos: ["pc", "rua"], contexto: "pc", quem: null });
});

test("lixoDepoisDe usa o dia planejado e nunca toca a concluida nem a excecao", () => {
  const m = tresOcorrencias({ "2026-12-10": { prazo: "2027-01-15" }, "2027-01-10": { feitoEm: 1 } });
  const sairam = m.r('lixoDepoisDe("s1", "2026-11-10", "r-s1-20261210").map(([o, l]) => [o.id, l])');
  assert.deepEqual(sairam, []);
  assert.deepEqual(m.r('lixoDepoisDe("s1", "2026-11-09").map(([o, l]) => [o.id, l])'), [["r-s1-20261110", "proximas"], ["r-s1-20261210", "proximas"]]);
});

test("anotacao ou passo que veio de uma ocorrencia age como item comum; o modelo guarda Aguardando", () => {
  const m = tresOcorrencias();
  m.r('paraAnotacao(PV.itens.get("r-s1-20261210")); Object.assign(PV.itens.get("r-s1-20261110"), { lista: "passo", plano: "p" })');
  for (const id of ["r-s1-20261210", "r-s1-20261110"]) {
    assert.equal(m.r(`serieDoItem(PV.itens.get(${J(id)}))`), null, id);
    assert.ok(!m.r(`etiquetas(PV.itens.get(${J(id)}))`).includes("↻"), id);
  }
  assert.equal(m.r('ehOcorrencia(Object.assign({}, PV.itens.get("r-s1-20270110"), { lista: "feito" }))'), true, "a concluida continua da serie");
  assert.equal(m.r('modeloDe({ titulo: "x", lista: "aguardando", quem: "Ana" }).lista'), "aguardando");
  assert.equal(m.r('modeloDe({ titulo: "x", lista: "umdia" }).lista'), "proximas");
});

/* ---------- avisos antes da tarefa ---------- */
test("nova ocorrencia copia avisarAntes", () => {
  const m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { prazo: "2026-12-10", avisarAntes: [5, 1] })] });
  const sid = criar(m, "a", MES(10)).id;
  assert.deepEqual(m.r(`PV.cfg["serie.${sid}"].modelo.avisarAntes`), [5, 1]);
  assert.deepEqual(m.it(`r-${sid}-20270110`).avisarAntes, [5, 1]);
});

test("aplicarNasProximas leva avisarAntes", () => {
  const m = carregar({ agoraEm: AGORA_10, itens: [tarefaDe("a", { prazo: "2026-12-10" })] });
  const sid = criar(m, "a", MES(10)).id;
  m.r(`(() => { const it = PV.itens.get("a"); it.avisarAntes = [10]; Banco.item(it); aplicarNasProximas(it, ["avisarAntes"]); })()`);
  assert.deepEqual(m.r(`PV.cfg["serie.${sid}"].modelo.avisarAntes`), [10]);
  assert.deepEqual(m.it(`r-${sid}-20270110`).avisarAntes, [10]);
});
