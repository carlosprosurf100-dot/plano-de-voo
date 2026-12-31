// O Atalho do iPhone nos Ajustes (src/ajustes.js): gerar a chave (mostrada uma vez), copiar o endereco, a chave publica e a
// sua chave, os 5 passos para montar o atalho, gerar outra ou desligar. So com a nuvem.
import assert from "node:assert/strict";
import test from "node:test";
import { carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const REF = "abcdefghijklmnopqrst";
const ENDERECO = `https://${REF}.supabase.co/rest/v1/rpc/guardar_na_entrada`;
const PUBLICA = "chave-publica-de-teste";
const CHAVE = "a".repeat(64);
const SEM_REDE = "Sem internet: tente de novo com conexão.";
const EXPLICA = "Guarde na caixa de entrada o link ou texto que você compartilhar de outro app do iPhone.";

/* respostas: o que cada metodo do Banco responde (globais.compartilhar do apoio: texto = rejeita, funcao = ela decide) */
function abrirCom(respostas = {}, { nuvem = true } = {}) {
  const guarda = { dados: {}, setItem(k, v) { this.dados[k] = String(v); }, getItem(k) { return k in this.dados ? this.dados[k] : null; }, removeItem(k) { delete this.dados[k]; } };
  const copiados = [];
  const m = carregar({ agoraEm: AGORA, globais: { compartilhar: Object.assign({ estadoChaveEntrada: () => null, gerarChaveEntrada: () => CHAVE }, respostas),
    localStorage: guarda, navigator: { clipboard: { writeText: t => { copiados.push(t); return Promise.resolve(); } } } } });
  m.r(`Banco.nuvem = ${nuvem}; Conexao.atual = { ref: "${REF}", url: "https://${REF}.supabase.co", chave: "${PUBLICA}", padrao: true }`);
  m.copiados = copiados;
  return m;
}
const toque = async (m, nome, d = {}) => { m.semTrava(); m.r(`ACOES[${J(nome)}](${J(d)})`); await m.esperar(); };
const chamadas = (m, nome) => m.r(`__gravou.filter(g => g[0] === ${J(nome)})`).length;
const bloco = m => { const h = m.html(), i = h.indexOf(">Atalho do iPhone<"); return i < 0 ? "" : h.slice(i, h.indexOf("</section>", i)); };

test("a parte do atalho so aparece com a nuvem, depois de IA e antes de Conta, com o seu ?", async () => {
  const m = abrirCom();
  await toque(m, "ajustes");
  const h = m.html(), ia = h.indexOf(">IA<"), at = h.indexOf(">Atalho do iPhone<"), conta = h.indexOf(">Conta<");
  assert.ok(ia >= 0 && at > ia && conta > at, "IA, Atalho do iPhone, Conta");
  assert.match(bloco(m), /data-ajuda="atalho"/);
  assert.equal(m.r("AJUDA.atalho[0]"), "Atalho do iPhone");
  assert.equal(m.r("AJUDA.atalho[1]"), "O atalho do iPhone guarda na sua caixa de entrada o link ou o texto que você compartilhar de outro app. A sua chave só serve para isso: não lê nem muda nada do que é seu. Gerar uma chave nova faz a antiga parar de funcionar; Desligar apaga a chave. Sem internet o atalho avisa e não guarda; fotos e arquivos não entram.");
  const local = abrirCom({}, { nuvem: false });
  await toque(local, "ajustes");
  assert.ok(!local.html().includes("Atalho do iPhone"));
  assert.equal(chamadas(local, "estadoChaveEntrada"), 0, "sem nuvem: nem pergunta");
});

test("sem chave: explica e oferece Gerar chave", async () => {
  const m = abrirCom();
  m.semTrava(); m.r('ACOES.ajustes()');
  assert.match(bloco(m), /Conferindo o atalho…/, "antes da resposta");
  await m.esperar();
  assert.ok(bloco(m).includes(EXPLICA));
  assert.match(bloco(m), /<button type="button" class="bt forte" data-acao="aj-atalho-gerar">Gerar chave<\/button>/);
});

test("gerar mostra a chave uma vez, com os tres campos para copiar e os passos", async () => {
  const m = abrirCom();
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-gerar");
  const b = bloco(m);
  for (const [v, rotulo, valor] of [["endereco", "Endereço", ENDERECO], ["publica", "Chave pública", PUBLICA], ["chave", "Sua chave", CHAVE]]) {
    assert.ok(b.includes(`<div class="aj-copiar"><label for="aj-at-${v}">${rotulo}</label><input id="aj-at-${v}" class="mono" readonly value="${valor}"><button type="button" class="bt" data-acao="aj-atalho-copiar" data-v="${v}">Copiar</button></div>`), v);
  }
  assert.equal(b.split('data-acao="aj-atalho-copiar"').length - 1, 3);
  assert.ok(b.includes('<div class="aviso"><span>Copie agora: <b>a sua chave só aparece esta vez.</b> Se ela sumir antes de terminar, gere outra.</span></div>'));
  const passos = /<ol class="aj-passos">(.*?)<\/ol>/s.exec(b)[1];
  assert.deepEqual([...passos.matchAll(/<li>(.*?)<\/li>/gs)].map(x => x[1]), [
    "No app Atalhos, toque em + e adicione a ação <b>Obter conteúdo do URL</b>. No endereço, cole o <b>Endereço</b>.",
    "Toque na seta da ação: Método <b>POST</b>. Em Cabeçalhos, adicione <b>apikey</b> com a <b>Chave pública</b>. Em Corpo da Solicitação, escolha <b>JSON</b> e adicione dois campos de texto: <b>chave</b>, com a <b>Sua chave</b>, e <b>texto</b>, com a variável <b>Entrada do Atalho</b>.",
    "Adicione <b>Obter Valor do Dicionário</b> com a chave <b>message</b> e depois <b>Mostrar Notificação</b> com o <b>Valor do Dicionário</b>.",
    "Nos detalhes do atalho (o ⓘ), ligue <b>Mostrar na Planilha de Compartilhamento</b> e dê o nome <b>Plano de Voo</b>.",
    "Teste: no Safari, toque em Compartilhar e escolha <b>Plano de Voo</b>. Na primeira vez, toque em <b>Sempre Permitir</b>.",
  ]);
  assert.match(b, /data-acao="aj-atalho-pronto">Pronto<\/button>/);
  assert.equal(m.r("__brindes").pop(), "Chave gerada. Copie agora.");
});

test("a chave nunca e guardada", async () => {
  const m = abrirCom();
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-gerar");
  assert.ok(m.html().includes(CHAVE));
  const guardado = () => m.r("JSON.stringify(localStorage) + JSON.stringify(__cfg) + JSON.stringify(PV, (k, v) => v instanceof Map ? [...v] : v)");
  assert.ok(!guardado().includes(CHAVE));
  await toque(m, "aj-atalho-pronto");
  assert.ok(!m.html().includes(CHAVE), "depois de Pronto");
  assert.match(bloco(m), /Chave criada em .*ainda não usada\./);
  await toque(m, "fechar-folha");
  await toque(m, "ajustes");
  assert.ok(bloco(m) && !m.html().includes(CHAVE));
  assert.ok(!guardado().includes(CHAVE));
  /* sem tocar em Pronto: abrir os Ajustes de novo tambem esquece */
  await toque(m, "aj-atalho-gerar");
  assert.ok(m.html().includes(CHAVE));
  await toque(m, "fechar-folha");
  await toque(m, "ajustes");
  assert.ok(!m.html().includes(CHAVE));
});

test("com chave: criada, ultimo uso, Gerar nova confirma, Desligar confirma e apaga", async () => {
  let estado = { criada: AGORA, usada: null };
  const m = abrirCom({ estadoChaveEntrada: () => estado });
  await toque(m, "ajustes");
  const dia = m.r(`dataCurta(diaISO(new Date(${AGORA})))`);
  let b = bloco(m);
  assert.ok(b.includes(`Chave criada em ${dia} · ainda não usada.`), b);
  assert.ok(b.includes(`value="${ENDERECO}"`) && b.includes(`value="${PUBLICA}"`));
  assert.equal(b.split('data-acao="aj-atalho-copiar"').length - 1, 2, "sem a chave pessoal: ela nao volta");
  assert.match(b, />Gerar nova chave<\/button>/);
  assert.match(b, /class="bt perigo" data-acao="aj-atalho-desligar">Desligar o atalho<\/button>/);
  await toque(m, "fechar-folha");
  estado = { criada: AGORA - 5 * 864e5, usada: AGORA };
  await toque(m, "ajustes");
  assert.ok(bloco(m).includes(`· último uso ${dia}.`), bloco(m));

  await toque(m, "aj-atalho-gerar");
  assert.ok(m.html().includes("Gerar uma chave nova? A chave de agora para de funcionar, e o atalho do iPhone precisa da nova."));
  assert.match(m.html(), /data-acao="confirmar-ok">Gerar<\/button>/);
  assert.equal(chamadas(m, "gerarChaveEntrada"), 0, "so depois de confirmar");
  await toque(m, "confirmar-ok");
  assert.equal(chamadas(m, "gerarChaveEntrada"), 1);
  assert.ok(m.html().includes(CHAVE));
  await toque(m, "aj-atalho-pronto");

  await toque(m, "aj-atalho-desligar");
  assert.ok(m.html().includes("Desligar o atalho do iPhone? A chave é apagada e o atalho para de guardar."));
  assert.match(m.html(), /data-acao="confirmar-ok">Desligar<\/button>/);
  assert.equal(chamadas(m, "apagarChaveEntrada"), 0);
  await toque(m, "confirmar-ok");
  assert.equal(chamadas(m, "apagarChaveEntrada"), 1);
  assert.equal(m.r("__brindes").pop(), "Atalho desligado.");
  assert.match(bloco(m), />Gerar chave<\/button>/);
});

test("copiar usa iaCopiar com o texto certo", async () => {
  const m = abrirCom();
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-gerar");
  for (const v of ["endereco", "publica", "chave"]) await toque(m, "aj-atalho-copiar", { v });
  assert.deepEqual(m.copiados, [ENDERECO, PUBLICA, CHAVE]);
  assert.equal(m.r("__brindes").pop(), "Copiado.");
});

test("sem internet: o brinde diz por que e nada muda", async () => {
  const m = abrirCom({ gerarChaveEntrada: SEM_REDE });
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-gerar");
  assert.equal(m.r("__brindes").pop(), SEM_REDE);
  assert.ok(!m.html().includes("aj-at-chave"));
  assert.match(bloco(m), />Gerar chave<\/button>/);

  const c = abrirCom({ estadoChaveEntrada: () => ({ criada: AGORA, usada: null }), apagarChaveEntrada: SEM_REDE });
  await toque(c, "ajustes");
  await toque(c, "aj-atalho-desligar");
  await toque(c, "confirmar-ok");
  assert.equal(c.r("__brindes").pop(), SEM_REDE);
  assert.ok(!c.r("__brindes").includes("Atalho desligado."));
  assert.match(bloco(c), /Chave criada em .*Desligar o atalho/s);
});

test("erro ao ler o estado: mostra o porque e Tentar de novo", async () => {
  let falha = true;
  const m = abrirCom({ estadoChaveEntrada: () => { if (falha) throw new Error(SEM_REDE); return null; } });
  await toque(m, "ajustes");
  assert.ok(bloco(m).includes(SEM_REDE));
  assert.match(bloco(m), /data-acao="aj-atalho-ler">Tentar de novo<\/button>/);
  falha = false;
  await toque(m, "aj-atalho-ler");
  assert.equal(chamadas(m, "estadoChaveEntrada"), 2);
  assert.ok(!bloco(m).includes(SEM_REDE));
  assert.match(bloco(m), />Gerar chave<\/button>/);
});

test("toque duplo", async () => {
  let soltar;
  const m = abrirCom({ gerarChaveEntrada: () => new Promise(ok => { soltar = ok; }) });
  await toque(m, "ajustes");
  m.semTrava();
  m.r('ACOES["aj-atalho-gerar"]({}); ACOES["aj-atalho-gerar"]({})');
  await m.esperar();
  assert.equal(chamadas(m, "gerarChaveEntrada"), 1, "o segundo toque do mesmo dedo nao vale");
  await toque(m, "aj-atalho-gerar");
  assert.equal(chamadas(m, "gerarChaveEntrada"), 1, "com o pedido ainda no ar, nem um toque mais tarde");
  soltar(CHAVE);
  await m.esperar();
  assert.ok(m.html().includes(CHAVE));
});

test("uma leitura atrasada nao desfaz a chave recem gerada", async () => {
  let soltarChave, soltarLeitura, leituras = 0;
  const m = abrirCom({ gerarChaveEntrada: () => new Promise(ok => { soltarChave = ok; }),
    estadoChaveEntrada: () => (++leituras === 1 ? null : new Promise(ok => { soltarLeitura = ok; })) });
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-gerar");
  await toque(m, "fechar-folha");
  await toque(m, "ajustes");  // a segunda leitura sai antes de a chave chegar
  soltarChave(CHAVE);
  await m.esperar();
  assert.ok(m.html().includes(CHAVE));
  soltarLeitura(null);  // e so agora responde, com o que havia antes
  await m.esperar();
  await toque(m, "aj-atalho-pronto");
  assert.match(bloco(m), /Chave criada em .*ainda não usada\./);
  assert.ok(!bloco(m).includes(">Gerar chave<"));
});

test("uma leitura atrasada nao volta a chave depois de desligar", async () => {
  let soltarLeitura, leituras = 0;
  const antiga = { criada: AGORA, usada: null };
  const m = abrirCom({ estadoChaveEntrada: () => (++leituras === 1 ? antiga : new Promise(ok => { soltarLeitura = ok; })) });
  await toque(m, "ajustes");
  await toque(m, "aj-atalho-desligar");
  m.r("ajAtLer()");
  await toque(m, "confirmar-ok");
  soltarLeitura(antiga);
  await m.esperar();
  assert.match(bloco(m), />Gerar chave</);
});
