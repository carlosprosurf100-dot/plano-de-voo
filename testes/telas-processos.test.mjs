// Os processos na aba Planos (src/telas-processos.js): a lista por estado, a tela do processo (protocolos, linha do
// tempo com anexos e o gravador, proxima acao, resolver e arquivar), a folha de juntar (triagem e ficha) e os
// ganchos na ficha e nas etiquetas.
import assert from "node:assert/strict";
import test from "node:test";
import { RUIM, carregar } from "./apoio-telas.mjs";

const J = JSON.stringify;
const AGORA = new Date(2026, 11, 11, 12, 0).getTime();  // 11/12/2026, meio-dia
const DIA = 864e5;
const iso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const toque = (m, nome, dados = {}) => { m.semTrava(); return m.r(`ACOES[${J(nome)}](${J(dados)})`); };
const form = (m, nome) => { m.semTrava(); return m.r(`FORMS[${J(nome)}]({})`); };
const item = (id, mais = {}) => Object.assign({ id, titulo: "Item " + id, lista: "proximas", plano: null, escala: null }, mais);
const proc = (id, mais = {}) => Object.assign({ id, titulo: "Processo " + id, com: "", estado: "andamento", rota: null, sub: null, prazoResposta: null, nota: "",
  protocolos: [], eventos: [], resolvidoEm: null }, mais);
const abrir = (m, id) => { toque(m, "proc-abrir", { id }); return m.r("telaPlanos()"); };
const lista = m => m.r('T.processoAberto = null; T.planoAberto = null; T.subs.planos = "processos"; telaPlanos()');
const espiar = m => m.r('var __celebrou = []; celebrar = (n, o) => { __celebrou.push([n, (o && o.texto) || "", __gravou.length]); }');
const gravados = (m, tipo) => m.r(`__gravou.filter(g => g[0] === ${J(tipo)}).map(g => g[1])`);
const emOrdem = (h, textos) => { let i = -1; for (const t of textos) { const k = h.indexOf(t, i + 1); assert.ok(k > i, "fora de ordem ou faltando: " + t); i = k; } };

/* ---------- a lista ---------- */
test("lista por estado: Em andamento, Esperando resposta, Resolvidos e Arquivados (recolhidos); Novo processo", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Conta no banco", mudado: 5 }), proc("b", { titulo: "Guia do convênio", estado: "esperando", mudado: 6 }),
    proc("c", { titulo: "Reembolso", estado: "resolvido", resolvidoEm: AGORA - DIA, mudado: 7 }), proc("d", { titulo: "Velho", estado: "arquivado", mudado: 8 }),
    proc("e", { titulo: "Matrícula", mudado: 9 })] });
  const h = lista(m);
  assert.match(h, /data-acao="planos-sub" data-v="processos" aria-pressed="true"/, "dentro da aba Planos, na sub Processos");
  emOrdem(h, ['data-acao="proc-novo"', "Em andamento", "Matrícula", "Conta no banco", "Esperando resposta", "Guia do convênio", "Resolvidos", "Reembolso", "Arquivados", "Velho"]);
  assert.match(h, /<details class="dobra" id="proc-resolvidos">/);
  assert.match(h, /<details class="dobra" id="proc-arquivados">/);
  assert.match(h, /data-acao="proc-abrir" data-id="e"/);
  assert.match(h, /<span class="etq ver">resolvido ontem<\/span>/);
  const vazio = lista(carregar());
  assert.match(vazio, /data-acao="proc-novo"/);
  assert.match(vazio, /class="vazio"><b>Nenhum processo<\/b>/);
});

test("cartao: titulo, com quem, ultimo acontecimento, proxima acao e a etiqueta do prazo (ambar perto, vermelho vencido)", () => {
  const m = carregar({ agoraEm: AGORA, processos: [
    proc("perto", { titulo: "Reclamação da entrega", com: "Transportadora Rápida", prazoResposta: iso(AGORA + DIA),
      eventos: [{ id: "e1", t: AGORA - 2 * DIA, texto: "Abri a reclamação", anexos: [] }, { id: "e2", t: AGORA - 3600e3, texto: "Liguei de novo\nsegunda linha", anexos: [] }] }),
    proc("venceu", { titulo: "Guia", prazoResposta: iso(AGORA - DIA), eventos: [{ id: "x", t: AGORA, texto: "", anexos: [{ caminho: "d/a.webm", tipo: "audio/webm", nome: "Gravação" }] }] }),
    proc("longe", { titulo: "Longe", prazoResposta: iso(AGORA + 10 * DIA) })],
    itens: [item("acao", { titulo: "Cobrar o protocolo", processo: "perto" }), item("feita", { titulo: "Feita", processo: "perto", feitoEm: 1, milhas: 500 })] });
  const c = m.r('procCartao(PV.processos.get("perto"))');
  assert.match(c, /^<button type="button" class="proc-cartao" data-acao="proc-abrir" data-id="perto">/);
  assert.match(c, /<svg[^>]*aria-hidden="true">[\s\S]*?<\/svg><span>Reclamação da entrega<\/span>/, "o icone e SVG, nunca emoji");
  assert.match(c, /com Transportadora Rápida/);
  assert.match(c, /<span class="etq amb">resposta até amanhã<\/span>/);
  assert.match(c, /Último acontecimento<\/span><span>Hoje · Liguei de novo<\/span>/, "o mais novo, so a primeira linha");
  assert.match(c, /Próxima ação<\/span><span>Cobrar o protocolo<\/span>/);
  const v = m.r('procCartao(PV.processos.get("venceu"))');
  assert.match(v, /<span class="etq vermelho">resposta venceu ontem<\/span>/);
  assert.match(v, /Hoje · 1 anexo/, "acontecimento so com anexo");
  assert.match(v, /<span class="etq amb">sem próxima ação<\/span>/, "processo aberto sem acao pede uma");
  assert.match(m.r('procCartao(PV.processos.get("longe"))'), /<span class="etq">resposta até /);
  assert.ok(!/\p{Extended_Pictographic}/u.test(c + v));
});

/* ---------- a tela do processo ---------- */
test("abrir o processo: a tela dele dentro da aba Planos; Processos volta para a lista; sair da aba fecha", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Conta no banco" })] });
  m.r('T.rota = "hoje"');
  const h = abrir(m, "a");
  assert.deepEqual([m.r("T.rota"), m.r("T.subs.planos"), m.r("T.processoAberto"), m.r("folhaAtual")], ["planos", "processos", "a", null]);
  assert.match(h, /<h2 class="pl-destino">Conta no banco<\/h2>/);
  assert.ok(!h.includes('data-acao="planos-sub"'), "um titulo por tela, como o plano aberto");
  toque(m, "proc-fechar");
  assert.equal(m.r("T.processoAberto"), null);
  assert.match(m.r("telaPlanos()"), /data-acao="proc-abrir" data-id="a"/);
  abrir(m, "a");
  m.r('navegar("hoje")');
  assert.equal(m.r("T.processoAberto"), null);
  abrir(m, "a");
  toque(m, "planos-sub", { v: "voos" });
  assert.equal(m.r("T.processoAberto"), null, "trocar de sub fecha o processo");
  toque(m, "proc-abrir", { id: "sumiu" });
  assert.equal(m.r("__brindes").pop(), "Este processo não existe mais.");
});

test("tela: cabecalho, Proxima acao, Protocolos (Copiar), Linha do tempo com blocoAnexos (audio vira <audio>), Resolver e Arquivar", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Reclamação", com: "Loja X", rota: "saude", sub: "ex-sub", prazoResposta: iso(AGORA - DIA), nota: "Pedido 555",
    protocolos: [{ id: "p1", codigo: "2026-0001", descricao: "SAC", em: AGORA - DIA }],
    eventos: [{ id: "e1", t: AGORA - DIA, texto: "Mandei e-mail", anexos: [{ caminho: "d/print.png", tipo: "image/png", nome: "print" }] },
      { id: "e2", t: AGORA - 3600e3, texto: "Liguei", anexos: [{ caminho: "d/ligacao.webm", tipo: "audio/webm", nome: "Gravação 11/12" }, { caminho: "d/c.pdf", tipo: "application/pdf", nome: "contrato.pdf" }] }] })],
    itens: [item("acao", { titulo: "Ligar de novo", processo: "a" })] });
  m.r('PV.cfg = Object.assign({}, PV.cfg, { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex-sub", nome: "Exames" }] } })');
  const h = abrir(m, "a");
  emOrdem(h, ['data-acao="proc-fechar"', 'data-acao="proc-editar"', "Reclamação", "com <b>Loja X</b>", "Saúde › Exames", "resposta venceu ontem", 'data-acao="proc-estado"', "Pedido 555",
    "Próxima ação", "Ligar de novo", 'data-form="proc-acao"', "Protocolos", "2026-0001", 'data-acao="proc-copiar" data-id="p1"', 'data-form="proc-protocolo"',
    "Linha do tempo", 'data-form="proc-evento"', "Liguei", "<audio controls", "Abrir contrato.pdf", "Mandei e-mail", 'data-foto="d/print.png"',
    'data-acao="proc-resolver"', 'data-acao="proc-arquivar"']);
  assert.match(h, /data-acao="proc-estado" data-v="andamento" aria-pressed="true"/);
  assert.match(h, /<label class="rotulo" for="proc-ev-t">Novo acontecimento<\/label>/, "rotulo visivel no campo");
  assert.match(h, /<label class="rotulo" for="proc-pr-codigo">Protocolo<\/label>/);
  assert.match(h, /<label class="rotulo" for="proc-acao-t">Nova ação<\/label>/);
  assert.match(h, /Esperando resposta de Loja X/);
  assert.ok(!/\p{Extended_Pictographic}/u.test(h));
  for (const k of new Set([...h.matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]))) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), "ajuda " + k);
});

test("Gravar so quando o aparelho tem microfone na pagina (navigator.mediaDevices); senao o texto explica o Compartilhar", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  let h = abrir(m, "a");
  assert.ok(!h.includes('data-acao="proc-gravar"'));
  assert.match(h, /Gravar: use o Compartilhar do celular/);
  assert.match(h, /data-ajuda="gravar"/);
  m.r("var navigator = { mediaDevices: { getUserMedia() {} } }; Cap.fotos = { upload: async () => ({ id: 'd/x' }) }");
  h = m.r("telaPlanos()");
  assert.match(h, /<button type="button" class="bt" data-acao="proc-gravar">[\s\S]*?Gravar<\/button>/);
  assert.match(h, /data-acao="proc-anexar"/);
  assert.ok(!h.includes("Gravar: use o Compartilhar"));
});

test("RUIM vira texto: titulo, com quem, protocolo, descricao, acontecimento, anexo e nota", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: RUIM, com: RUIM, nota: RUIM, protocolos: [{ id: "p1", codigo: RUIM, descricao: RUIM, em: AGORA }],
    eventos: [{ id: "e1", t: AGORA, texto: RUIM, anexos: [{ caminho: "d/x.pdf", tipo: "application/pdf", nome: RUIM }] }] })], itens: [item("i", { titulo: RUIM, processo: "a" })] });
  for (const h of [abrir(m, "a"), lista(m), m.r('procCartao(PV.processos.get("a"))')]) {
    assert.ok(!h.includes("<img src=x"), "nada de HTML solto");
    assert.ok(h.includes("&quot;&gt;&lt;img src=x"));
  }
});

test("proc-resolver grava primeiro e so depois celebra (nivel 4, RESOLVIDO), com um brinde so; trava do toque duplo", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  espiar(m);
  abrir(m, "a");
  const antes = m.r("__brindes.length");
  toque(m, "proc-resolver");
  const g = gravados(m, "processo").pop();
  assert.deepEqual([g.estado, g.resolvidoEm], ["resolvido", AGORA]);
  assert.deepEqual(m.r("__celebrou"), [[4, "RESOLVIDO", 1]], "a celebracao veio depois da gravacao");
  assert.equal(m.r("__brindes.length") - antes, 1);
  assert.equal(m.r("NIVEIS.processo"), 4);
  const h = m.r("telaPlanos()");
  assert.match(h, /data-acao="proc-reabrir"/);
  assert.ok(!h.includes('data-acao="proc-resolver"'));
  m.r("botoesMudaram()");
  m.r('ACOES["proc-reabrir"]({})');
  assert.equal(m.pr("a").estado, "resolvido", "o eco do toque duplo nao reabre");
  toque(m, "proc-reabrir");
  assert.deepEqual([m.pr("a").estado, m.pr("a").resolvidoEm], ["andamento", null]);
  m.r("botoesMudaram()");
  m.r('ACOES["proc-resolver"]({})');
  assert.equal(m.pr("a").estado, "andamento");
});

test("arquivar (com Desfazer) e as pilulas Em andamento / Esperando resposta gravam a partir do processo vivo", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Antigo" })] });
  abrir(m, "a");
  m.r('PV.processos.get("a").titulo = "Mudado em outro aparelho"');
  toque(m, "proc-estado", { v: "esperando" });
  assert.deepEqual([m.pr("a").estado, m.pr("a").titulo], ["esperando", "Mudado em outro aparelho"]);
  toque(m, "proc-arquivar");
  assert.equal(m.pr("a").estado, "arquivado");
  assert.equal(m.r("__brindes.at(-1)"), "Processo arquivado.");
  m.r("__desfazer()");
  assert.equal(m.pr("a").estado, "esperando");
});

/* ---------- escrever na tela ---------- */
test("proc-evento: o texto e os anexos do rascunho viram um acontecimento; vazio nao grava; esperando envio, espera", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  abrir(m, "a");
  m.preencher({ "proc-ev-t": "  " });
  form(m, "proc-evento");
  assert.equal(gravados(m, "processo").length, 0);
  assert.match(m.r("__brindes.at(-1)"), /Escreva o que aconteceu/);
  m.r('procRascunho("a").anexos.push({ caminho: "d/g.webm", tipo: "audio/webm", nome: "Gravação 11/12/2026 11:00" })');
  m.r('procRascunho("a").enviando = 1');
  m.preencher({ "proc-ev-t": "Liguei para o SAC" });
  form(m, "proc-evento");
  assert.equal(gravados(m, "processo").length, 0);
  assert.match(m.r("__brindes.at(-1)"), /terminar de subir/);
  m.r('procRascunho("a").enviando = 0');
  form(m, "proc-evento");
  const ev = m.pr("a").eventos;
  assert.equal(ev.length, 1);
  assert.deepEqual([ev[0].texto, ev[0].t, ev[0].anexos], ["Liguei para o SAC", AGORA, [{ caminho: "d/g.webm", tipo: "audio/webm", nome: "Gravação 11/12/2026 11:00" }]]);
  assert.deepEqual([m.r('procRascunho("a").texto'), m.r('procRascunho("a").anexos.length'), m.r('document.querySelector("#proc-ev-t").value')], ["", 0, ""], "o rascunho e o campo ficam limpos");
  assert.match(m.r("telaPlanos()"), /<audio controls preload="none" data-anexo="d\/g.webm"/);
});

test("o rascunho sobrevive ao redesenho: o que esta escrito e os anexos enviados voltam na tela", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a"), proc("b")] });
  abrir(m, "a");
  m.r('procRascunho("a").texto = "Escrevendo ' + "<b>" + '"; procRascunho("a").codigo = "123"; procRascunho("a").anexos.push({ caminho: "d/f.png", tipo: "image/png", nome: "foto" })');
  const h = m.r("telaPlanos()");
  assert.match(h, /<textarea id="proc-ev-t"[^>]*>Escrevendo &lt;b&gt;<\/textarea>/);
  assert.match(h, /id="proc-pr-codigo" value="123"/);
  assert.match(h, /data-acao="proc-tirar" data-k="0"/);
  toque(m, "proc-tirar", { k: "0" });
  assert.equal(m.r('procRascunho("a").anexos.length'), 0);
  assert.ok(!abrir(m, "b").includes("Escrevendo"), "cada processo tem o seu rascunho");
});

test("proc-protocolo guarda o codigo com a descricao; proc-copiar copia o codigo; apagar tem Desfazer", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  abrir(m, "a");
  m.preencher({ "proc-pr-codigo": "  ", "proc-pr-desc": "SAC" });
  form(m, "proc-protocolo");
  assert.equal(gravados(m, "processo").length, 0);
  m.preencher({ "proc-pr-codigo": " 2026-77 ", "proc-pr-desc": " Ouvidoria " });
  form(m, "proc-protocolo");
  const pr = m.pr("a").protocolos;
  assert.deepEqual([pr.length, pr[0].codigo, pr[0].descricao, pr[0].em], [1, "2026-77", "Ouvidoria", AGORA]);
  assert.equal(m.r('document.querySelector("#proc-pr-codigo").value'), "");
  toque(m, "proc-copiar", { id: pr[0].id });  // sem area de transferencia (o teste): a folha mostra o codigo para copiar
  assert.match(m.html(), /<textarea id="ia-copia" rows="8" readonly>2026-77<\/textarea>/);
  m.r("fecharFolha()");
  m.r('var __copiado = []; var navigator = { clipboard: { writeText: t => { __copiado.push(t); return Promise.resolve(); } } }');
  toque(m, "proc-copiar", { id: pr[0].id });
  assert.deepEqual(m.r("__copiado"), ["2026-77"]);
  toque(m, "proc-protocolo-tirar", { id: pr[0].id });
  assert.equal(m.pr("a").protocolos.length, 0);
  m.r("__desfazer()");
  assert.equal(m.pr("a").protocolos[0].codigo, "2026-77");
});

test("proc-acao: esperando resposta cria em Aguardando, de quem e o processo, e o processo passa a esperar; sem marcar vai para Proximas", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { com: "Convênio", rota: "saude" })] });
  abrir(m, "a");
  m.preencher({ "proc-acao-t": "Esperar a autorização", "proc-acao-esperar": true });
  form(m, "proc-acao");
  const it = gravados(m, "item").pop();
  assert.deepEqual([it.titulo, it.lista, it.quem, it.processo, it.rota], ["Esperar a autorização", "aguardando", "Convênio", "a", "saude"]);
  assert.equal(m.pr("a").estado, "esperando");
  assert.equal(m.r('document.querySelector("#proc-acao-t").value'), "");
  const n = gravados(m, "processo").length;
  m.preencher({ "proc-acao-t": "Levar o pedido médico" });
  form(m, "proc-acao");
  assert.deepEqual([gravados(m, "item").pop().lista, gravados(m, "item").pop().quem], ["proximas", ""]);
  assert.equal(gravados(m, "processo").length, n, "o processo so e gravado quando o estado muda");
  assert.match(m.r("telaPlanos()"), /Esperar a autorização[\s\S]*Levar o pedido médico|Levar o pedido médico[\s\S]*Esperar a autorização/);
});

test("editar: nome, com quem, prazo de resposta, rota e anotacoes; grava so o que mudou, no processo vivo", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Velho", com: "X" })] });
  m.r('PV.cfg = Object.assign({}, PV.cfg, { "rota.saude": { nome: "Saúde", peso: 2, ordem: 3, subs: [{ id: "ex-sub", nome: "Exames" }] } })');
  abrir(m, "a");
  toque(m, "proc-editar");
  const h = m.html();
  for (const id of ["proc-e-titulo", "proc-e-com", "proc-e-prazo", "proc-e-nota"]) assert.match(h, new RegExp(`<label class="rotulo" for="${id}">`), id);
  assert.match(h, /data-acao="proc-ed-rota" data-rota="saude"/);
  m.preencher({ "proc-e-titulo": "Novo nome", "proc-e-com": "X", "proc-e-prazo": "2026-12-20", "proc-e-nota": "" });
  toque(m, "proc-ed-rota", { rota: "saude", sub: "" });
  assert.match(m.html(), /data-acao="proc-ed-rota" data-rota="saude" data-sub="ex-sub"/, "com a rota, as subcategorias");
  toque(m, "proc-ed-rota", { rota: "saude", sub: "ex-sub" });
  m.r('PV.processos.get("a").eventos = [{ id: "z", t: 1, texto: "chegou de outro aparelho", anexos: [] }]');
  toque(m, "proc-salvar");
  const p = m.pr("a");
  assert.deepEqual([p.titulo, p.com, p.prazoResposta, p.rota, p.sub, p.eventos.length], ["Novo nome", "X", "2026-12-20", "saude", "ex-sub", 1]);
  assert.equal(m.r("folhaAtual"), null);
});

/* ---------- chegar ao processo: o +, a triagem e a ficha ---------- */
test("Novo processo: a folha pede nome, com quem e prazo; criar abre a tela do processo", () => {
  const m = carregar({ agoraEm: AGORA });
  lista(m);
  toque(m, "proc-novo");
  const h = m.html();
  assert.match(h, /<h2>Novo processo<\/h2>/);
  assert.ok(!h.includes('data-acao="proc-juntar"'));
  m.preencher({ "proc-n-titulo": "  ", "proc-n-com": "", "proc-n-prazo": "" });
  toque(m, "proc-criar");
  assert.match(m.r("__brindes.at(-1)"), /Dê um nome/);
  m.preencher({ "proc-n-titulo": "Abrir conta PJ", "proc-n-com": " Banco Y ", "proc-n-prazo": "2026-12-15" });
  toque(m, "proc-criar");
  const p = gravados(m, "processo").pop();
  assert.deepEqual([p.titulo, p.com, p.prazoResposta, p.estado, p.eventos], ["Abrir conta PJ", "Banco Y", "2026-12-15", "andamento", []]);
  assert.deepEqual([m.r("T.processoAberto"), m.r("folhaAtual"), m.r("T.rota")], [p.id, null, "planos"]);
});

test("procTriar: a folha mostra os abertos e o novo; juntar leva o texto, as fotos e os anexos; a triagem segue", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("ab", { titulo: "Reclamação aberta", com: "Loja" }), proc("fim", { titulo: "Já resolvido", estado: "resolvido" })],
    itens: [item("a", { titulo: "Áudio da ligação", lista: "entrada", criado: AGORA - 600e3, fotos: ["d/f.png"], anexos: [{ caminho: "d/l.m4a", tipo: "audio/mp4", nome: "ligação.m4a" }] }),
      item("b", { lista: "entrada" })] });
  m.r("abrirTriagem()");
  m.semTrava();
  m.r('triar("processo", "a")');
  const h = m.html();
  assert.match(h, /<h2>Juntar a um processo<\/h2>/);
  assert.match(h, /data-acao="proc-juntar" data-id="ab"/);
  assert.ok(!h.includes('data-id="fim"'), "so os abertos");
  assert.match(h, /data-acao="proc-criar"/);
  toque(m, "proc-juntar", { id: "ab" });
  const p = m.pr("ab"), it = m.it("a");
  assert.equal(p.eventos.length, 1);
  assert.deepEqual([p.eventos[0].texto, p.eventos[0].anexos.map(a => a.caminho)], ["Áudio da ligação", ["d/f.png", "d/l.m4a"]]);
  assert.deepEqual([it.lista, it.processo], ["origem", "ab"]);
  assert.equal(m.r("folhaAtual.Tr ? 1 : 0"), 1, "a triagem continua embaixo");
  assert.match(m.html(), /Item b/);
  assert.equal(m.r("T.processoAberto"), null, "da triagem, nao abre o processo");
  assert.match(m.r("__brindes.at(-1)"), /Juntado ao processo “Reclamação aberta”/);
});

test("procTriar com processo novo: o nome vem do item, com quem do quem; a caixa vazia celebra", () => {
  const m = carregar({ agoraEm: AGORA, itens: [item("a", { titulo: "Guia do exame", lista: "entrada", quem: "Convênio", nota: "pedido 9" })] });
  espiar(m);
  m.r("abrirTriagem()");
  m.semTrava();
  m.r('triar("processo", "a")');
  assert.match(m.html(), /id="proc-n-titulo"[^>]*value="Guia do exame"/);
  assert.match(m.html(), /id="proc-n-com"[^>]*value="Convênio"/);
  m.preencher({ "proc-n-titulo": "Guia do exame", "proc-n-com": "Convênio", "proc-n-prazo": "" });
  toque(m, "proc-criar");
  const p = gravados(m, "processo").pop();
  assert.deepEqual([p.titulo, p.com, p.eventos[0].texto], ["Guia do exame", "Convênio", "Guia do exame\n\npedido 9"]);
  assert.deepEqual([m.it("a").lista, m.it("a").processo], ["origem", p.id]);
  assert.deepEqual(m.r("__celebrou").map(c => c.slice(0, 2)), [[3, "Caixa vazia, mente limpa"]]);
});

test("procTriar: item que mudou em outro aparelho nao vai para o processo", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("ab")], itens: [item("a", { lista: "entrada" })] });
  m.r('procTriar("a")');
  m.r('PV.itens.get("a").lista = "proximas"');
  toque(m, "proc-juntar", { id: "ab" });
  assert.equal(m.pr("ab").eventos.length, 0);
  assert.equal(m.it("a").lista, "proximas");
  assert.match(m.r("__brindes.at(-1)"), /mudou/);
});

test("ficha: Virar processo salva, junta e abre o processo; na Ligacoes, o botao abre o processo", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("ab", { titulo: "Conta PJ" })], itens: [item("a", { titulo: "Levar contrato social" })] });
  m.r('abrirEdicao("a")');
  m.semTrava();
  m.r('ACOES["ficha-mais"]({ id: "a" })');
  assert.match(m.html(), /data-acao="virar-processo" data-id="a"/);
  m.preencher({});
  m.semTrava();
  await m.r('ACOES["virar-processo"]({ id: "a" })');
  assert.match(m.html(), /<h2>Juntar a um processo<\/h2>/);
  toque(m, "proc-juntar", { id: "ab" });
  assert.deepEqual([m.r("T.processoAberto"), m.r("T.rota"), m.r("folhaAtual"), m.it("a").processo], ["ab", "planos", null, "ab"]);
  const m2 = carregar({ agoraEm: AGORA, processos: [proc("ab", { titulo: "Conta PJ " + RUIM })], itens: [item("t", { titulo: "Ligar", processo: "ab" })] });
  m2.r('abrirEdicao("t")');
  const h = m2.html();
  assert.match(h, /data-acao="ficha-abrir-processo" data-id="t"/);
  assert.ok(!h.includes("<img src=x"));
  m2.preencher({});
  m2.semTrava();
  await m2.r('ACOES["ficha-abrir-processo"]({ id: "t" })');
  assert.deepEqual([m2.r("T.processoAberto"), m2.r("folhaAtual")], ["ab", null]);
  assert.match(m2.r("telaPlanos()"), /<h2 class="pl-destino">Conta PJ &quot;&gt;/);
});

/* ---------- o gravador ---------- */
function comGravador(m, { tipos = ["audio/webm;codecs=opus", "audio/mp4"], falhaUpload = false } = {}) {
  m.r(`var __tracks = [], __subiu = [], __rec = null, __falha = ${falhaUpload};
    var Blob = class { constructor(partes, o) { this.size = partes.length; this.type = o.type; } };
    var navigator = { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { __tracks.push("parou"); } }] }) } };
    var MediaRecorder = class { constructor(s, o) { this.mimeType = o.mimeType; this.state = "inactive"; __rec = this; }
      static isTypeSupported(t) { return ${J(tipos)}.includes(t); }
      start() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable({ data: { size: 9 } }); this.onstop(); } };
    Cap.fotos = { upload: async b => { if (__falha) throw new Error("x"); __subiu.push(b.type); return { id: "dono/gravacao." + b.type.split("/")[1] }; } };`);
}
test("procGravarAudio: webm/opus; parar solta o microfone, sobe o audio e grava na hora o acontecimento com ele", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Reclamação" })] });
  comGravador(m);
  abrir(m, "a");
  await m.r("procGravarAudio()");
  assert.equal(m.r("__rec.mimeType"), "audio/webm;codecs=opus");
  assert.match(m.r("telaPlanos()"), /data-acao="proc-gravar">[\s\S]*?Parar/);
  m.r("__agora += 65000");  // 1 min 5 s de ligacao
  await m.r("procGravarAudio()");
  await m.esperar();
  assert.deepEqual(m.r("__tracks"), ["parou"], "o microfone foi solto");
  assert.deepEqual(m.r("__subiu"), ["audio/webm"]);
  const ev = m.pr("a").eventos;
  assert.equal(ev.length, 1, "o acontecimento foi gravado sem esperar o Anotar");
  assert.deepEqual([ev[0].texto, ev[0].t, ev[0].anexos], ["Gravação de 01:05", AGORA,
    [{ caminho: "dono/gravacao.webm", tipo: "audio/webm", nome: "Gravação 11/12/2026 12:00" }]], "com a hora em que a gravacao comecou");
  assert.equal(gravados(m, "processo").length, 1);
  assert.equal(m.r('procRascunho("a").anexos.length'), 0, "nada fica so na memoria da pagina");
  assert.equal(m.r("__brindes.at(-1)"), "Gravação guardada em “Reclamação”.");
  assert.equal(m.r("procGravacao"), null);
  assert.match(m.r("telaPlanos()"), /<audio controls preload="none" data-anexo="dono\/gravacao.webm"/);
});

test("procGravarAudio: sem webm usa audio/mp4; sem nenhum dos dois, explica; upload que falha avisa e nao grava acontecimento", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m, { tipos: ["audio/mp4"] });
  abrir(m, "a");
  await m.r("procGravarAudio()");
  assert.equal(m.r("__rec.mimeType"), "audio/mp4");
  await m.r("procGravarAudio()");
  await m.esperar();
  assert.deepEqual(m.r("__subiu"), ["audio/mp4"]);
  assert.equal(m.pr("a").eventos[0].anexos[0].tipo, "audio/mp4");
  const m2 = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m2, { tipos: [] });
  abrir(m2, "a");
  await m2.r("procGravarAudio()");
  assert.equal(m2.r("__rec"), null);
  assert.match(m2.r("__brindes.at(-1)"), /Compartilhar/);
  const m3 = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m3, { falhaUpload: true });
  abrir(m3, "a");
  await m3.r("procGravarAudio()");
  await m3.r("procGravarAudio()");
  await m3.esperar();
  assert.equal(m3.r("__brindes.at(-1)"), "A gravação ficou guardada aqui. Vou tentar de novo quando a internet voltar.");
  assert.deepEqual([m3.r('procRascunho("a").anexos.length'), m3.pr("a").eventos.length, gravados(m3, "processo").length], [0, 0, 0]);
});

/* Internet fraca na hora de parar: a gravacao nao pode se perder. O audio fica no rascunho do processo, aparece como
   "Gravacao nao enviada" com Tentar enviar de novo, e sobe sozinho quando a internet volta. */
test("gravacao que nao subiu fica guardada no rascunho; Tentar enviar de novo e a internet que volta a mandam uma vez so", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a", { titulo: "Reclamação" })] });
  comGravador(m, { falhaUpload: true });
  abrir(m, "a");
  await m.r("procGravarAudio()");
  m.r("__agora += 65000");
  await m.r("procGravarAudio()");
  await m.esperar();
  const R = 'procRascunho("a")';
  assert.deepEqual(m.r(`${R}.gravacoes.map(g => [g.nome, g.tipo, g.blob.type, g.duracao])`), [["Gravação 11/12/2026 12:00", "audio/webm", "audio/webm", "01:05"]]);
  assert.deepEqual([m.pr("a").eventos.length, m.r("__brindes").filter(b => /Não consegui/.test(b)).length], [0, 0], "um aviso so: o que diz que ficou guardada");
  const h = m.r("telaPlanos()"), gid = m.r(`${R}.gravacoes[0].id`);
  assert.match(h, /<b>Gravação não enviada<\/b><small>Gravação 11\/12\/2026 12:00 · 01:05<\/small>/);
  assert.match(h, new RegExp(`<button type="button" class="bt" data-acao="proc-reenviar" data-g="${gid}">Tentar enviar de novo</button><button type="button" class="ajuda" data-ajuda="procreenviar"`));
  assert.ok(m.r("AJUDA.procreenviar[1].length > 0"));
  // ainda sem internet: continua guardada e diz isso
  toque(m, "proc-reenviar", { g: gid });
  await m.esperar();
  assert.deepEqual([m.r(`${R}.gravacoes.length`), m.r("__brindes.at(-1)")], [1, "Ainda sem internet. A gravação continua guardada aqui."]);
  // a internet voltou: sobe sozinha, vira acontecimento (com a hora em que comecou) e sai do rascunho
  m.r("__falha = false");
  m.disparar("online");
  await m.esperar();
  const ev = m.pr("a").eventos;
  assert.deepEqual([ev.length, ev[0].texto, ev[0].t, ev[0].anexos], [1, "Gravação de 01:05", AGORA,
    [{ caminho: "dono/gravacao.webm", tipo: "audio/webm", nome: "Gravação 11/12/2026 12:00" }]]);
  assert.deepEqual([m.r(`${R}.gravacoes.length`), m.r("__brindes.at(-1)")], [0, "Gravação guardada em “Reclamação”."]);
  assert.doesNotMatch(m.r("telaPlanos()"), /Gravação não enviada/);
  m.disparar("online");
  toque(m, "proc-reenviar", { g: gid });
  await m.esperar();
  assert.equal(m.pr("a").eventos.length, 1, "nada sobe duas vezes");
});

test("Tentar enviar de novo: dois toques seguidos mandam uma vez so", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m, { falhaUpload: true });
  abrir(m, "a");
  await m.r("procGravarAudio()");
  await m.r("procGravarAudio()");
  await m.esperar();
  m.r("__falha = false; __subiu.length = 0");
  const gid = m.r('procRascunho("a").gravacoes[0].id');
  toque(m, "proc-reenviar", { g: gid });
  toque(m, "proc-reenviar", { g: gid });
  await m.esperar();
  assert.deepEqual([m.r("__subiu.length"), m.pr("a").eventos.length, m.r('procRascunho("a").gravacoes.length')], [1, 1, 0]);
});

test("sair da tela do processo para a gravacao (Processos, outra aba, outro processo, outra sub, um plano) e o audio vai para o processo dela", async () => {
  const saidas = { "Processos": 'ACOES["proc-fechar"]({})', "outra aba": 'navegar("hoje")', "outro processo": 'abrirProcesso("b")',
    "outra sub": 'ACOES["planos-sub"]({ v: "voos" })', "um plano": 'abrirPlano("pl")' };
  for (const [nome, sair] of Object.entries(saidas)) {
    const m = carregar({ agoraEm: AGORA, processos: [proc("a"), proc("b")], planos: [{ id: "pl", destino: "Plano", escalas: [] }] });
    comGravador(m);
    abrir(m, "a");
    await m.r("procGravarAudio()");
    m.semTrava();
    m.r(sair);
    await m.esperar();
    assert.deepEqual([m.r("__tracks"), m.r("procGravacao"), m.r("__rec.state")], [["parou"], null, "inactive"], nome);
    assert.deepEqual([m.pr("a").eventos.length, m.pr("b").eventos.length], [1, 0], nome + ": o audio e do processo onde comecou");
  }
});

test("outro processo nunca mostra Parar; reabrir o mesmo processo nao para a gravacao", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a"), proc("b")] });
  comGravador(m);
  abrir(m, "a");
  await m.r("procGravarAudio()");
  assert.ok(!m.r('procTela(PV.processos.get("b"))').includes("Parar"), "o Parar e so da tela onde a gravacao comecou");
  assert.match(m.r('procTela(PV.processos.get("b"))'), /data-acao="proc-gravar">[\s\S]*?Gravar<\/button>/);
  abrir(m, "a");
  assert.equal(m.r("__rec.state"), "recording", "abrir o mesmo processo de novo nao para");
  assert.match(m.r("telaPlanos()"), /Parar/);
});

test("sair enquanto o aparelho ainda pergunta pelo microfone cancela: o microfone e solto e nada comeca a gravar", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m);
  m.r('var __liberar = null; navigator.mediaDevices.getUserMedia = () => new Promise(ok => { __liberar = () => ok({ getTracks: () => [{ stop() { __tracks.push("parou"); } }] }); })');
  abrir(m, "a");
  const gravando = m.r("procGravarAudio()");
  m.semTrava();
  m.r('ACOES["proc-fechar"]({})');
  assert.equal(m.r("procGravacao"), null);
  m.r("__liberar()");
  await gravando;
  assert.deepEqual([m.r("__rec"), m.r("__tracks"), m.r("procGravacao")], [null, ["parou"], null]);
});

test("o processo sumiu durante o envio: a gravacao vira um item da Caixa de entrada, nada se perde", async () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("a")] });
  comGravador(m);
  abrir(m, "a");
  await m.r("procGravarAudio()");
  m.r('PV.processos.delete("a")');
  await m.r("procGravarAudio()");
  await m.esperar();
  const it = gravados(m, "item").pop();
  assert.deepEqual([it.lista, it.titulo, it.anexos], ["entrada", "Gravação 11/12/2026 12:00", [{ caminho: "dono/gravacao.webm", tipo: "audio/webm", nome: "Gravação 11/12/2026 12:00" }]]);
  assert.match(m.r("__brindes.at(-1)"), /Caixa de entrada/);
});

/* ---------- etiqueta e ajuda ---------- */
test("a etiqueta do processo aparece na ficha da tarefa ligada; toda ajuda dos processos existe", () => {
  const m = carregar({ agoraEm: AGORA, processos: [proc("ab", { titulo: "Conta PJ" })], itens: [item("t", { processo: "ab" })] });
  assert.match(m.r('etiquetas(PV.itens.get("t"))'), /<span class="etq ceu"><svg[\s\S]*?<\/svg>Conta PJ<\/span>/);
  for (const k of ["processos", "processo", "protocolo", "acontecimento", "anexos", "gravar", "proximaacao", "resolver", "procesperando", "procestado", "prazoresposta", "comquem", "juntarprocesso"])
    assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), k);
  toque(m, "proc-novo");
  for (const k of new Set([...m.html().matchAll(/data-ajuda="([^"]+)"/g)].map(x => x[1]))) assert.ok(m.r(`Array.isArray(AJUDA[${J(k)}])`), k);
});
