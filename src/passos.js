"use strict";
/* passos.js (4.3): cada passo de uma tarefa e uma tarefa de verdade, na lista "proximas". `pai` guarda o id da
   tarefa-mae e `ordem` a posicao; os dois moram nos dados do item (nada de lista nova nem coluna nova no banco). O passo
   tem tudo o que uma tarefa tem (prazo, lembrete, Fazer no dia, milhas, nota e fotos) e nao leva plano nem escala: ele
   pertence ao plano pela mae.
   - Hoje (deHoje, dados.js): a mae com passo aberto sai; o passo da vez (o primeiro aberto) aparece quando a mae e de
     hoje, e o passo com data propria aparece no dia dele, como qualquer tarefa.
   - Concluir: a mae aberta sem passo aberto se conclui sozinha, e reabrir um passo reabre a mae (maesParaAcertar; a
     pagina aplica a cada mudanca de dados, com o banco lido agora ha pouco: acertarPassos, chamado no aoMudarDados).
   - Os passos antigos (item.subtarefas, subtarefas.js) viram itens na primeira abertura do 4.3 (migrarPassos), com id
     fixo "p-<mae>-<passo>": converter de novo nao cria nada.
   As leituras recebem `itens` (qualquer iteravel de itens, lido uma vez so); o padrao e PV.itens.
   ("passo" de plano de voo e outra coisa: a lista "passo", planos.js. Por isso passosAbertosDe, e nao passosAbertos.) */

/* A posicao do passo; sem ordem valida, ele vai para o fim. */
const ordemDoPasso = i => (typeof i.ordem === "number" && isFinite(i.ordem) ? i.ordem : Infinity);

/* Os passos de uma mae, menos os do lixo, pela ordem e, no empate, pelo mais antigo. */
function filhosDe(maeId, itens = PV.itens.values()) {
  const l = [];
  if (maeId) for (const i of itens) if (i && i.pai === maeId && i.lista !== "lixo") l.push(i);
  return l.sort((a, b) => (ordemDoPasso(a) - ordemDoPasso(b)) || ((a.criado || 0) - (b.criado || 0)));
}
const passosAbertosDe = (maeId, itens = PV.itens.values()) => filhosDe(maeId, itens).filter(i => !i.feitoEm);
const temPassoAberto = (i, itens = PV.itens.values()) => !!i && passosAbertosDe(i.id, itens).length > 0;
const ehMae = (i, itens = PV.itens.values()) => !!i && filhosDe(i.id, itens).length > 0;
/* O passo que aparece no Hoje no lugar da mae: o primeiro aberto. Sem passo aberto, null. */
const passoDaVez = (maeId, itens = PV.itens.values()) => passosAbertosDe(maeId, itens)[0] || null;
/* Os ids das maes entre `itens` (quem tem passo fora do lixo): montado uma vez por tela, serve a muitas contas. */
function idsDeMaes(itens = PV.itens.values()) {
  const s = new Set();
  for (const i of itens) if (i && i.pai && i.lista !== "lixo") s.add(i.pai);
  return s;
}
/* A mae de um passo. null quando o item nao e passo, ou quando a mae sumiu ou foi para o lixo: ai o passo vale sozinho. */
function maeDe(i) {
  const m = i && i.pai ? acharItem(i.pai) : null;
  return m && m.lista !== "lixo" ? m : null;
}

/* Um passo novo, no fim da fila da mae. Sem plano e sem escala: o passo pertence ao plano pela mae. */
function novoPasso(mae, titulo, itens = PV.itens.values()) {
  const ordens = filhosDe(mae.id, itens).map(f => f.ordem).filter(o => typeof o === "number" && isFinite(o));
  return novoItem({ titulo: String(titulo == null ? "" : titulo).trim(), lista: "proximas", pai: mae.id,
    ordem: ordens.length ? Math.max(...ordens) + 1 : 0, rota: mae.rota });
}

/* O que a mae tem de ser, pelos passos: a aberta sem passo aberto se conclui (na hora do ultimo passo concluido: em dois
   aparelhos, a mesma conta da a mesma hora), e a concluida com passo aberto reabre. So as maes das listas ativas; o
   passo no lixo nao conta. Devolve copias: quem grava e acertarMaes. */
function maesParaAcertar(itens = PV.itens.values(), agoraMs = agora()) {
  const todos = [...itens], porMae = new Map(), fechar = [], reabrir = [];
  for (const f of todos) if (f && f.pai && f.lista !== "lixo") { if (!porMae.has(f.pai)) porMae.set(f.pai, []); porMae.get(f.pai).push(f); }
  for (const m of todos) {
    const filhos = m && porMae.get(m.id);
    if (!filhos || !ATIVAS.includes(m.lista)) continue;
    const aberto = filhos.some(f => !f.feitoEm);
    if (!m.feitoEm && !aberto) {
      const ultimo = Math.max(...filhos.map(f => Number(f.feitoEm) || 0));
      fechar.push(Object.assign(copia(m), { feitoEm: ultimo > 0 ? ultimo : agoraMs }));
    } else if (m.feitoEm && aberto) reabrir.push(Object.assign(copia(m), { feitoEm: null }));
  }
  return { fechar, reabrir };
}
/* Grava so as maes que o acerto muda, sem brinde (quem concluiu o ultimo passo ja ganhou o dele). Devolve quantas. */
function acertarMaes(agoraMs = agora()) {
  const { fechar, reabrir } = maesParaAcertar(PV.itens.values(), agoraMs);
  for (const m of [...fechar, ...reabrir]) Banco.item(m);
  return fechar.length + reabrir.length;
}
/* O acerto de uma mae so: a tela que acabou de concluir, reabrir ou criar um passo dela (o dado e daqui e acabou de ser
   gravado). As outras maes esperam o acerto da pagina, com o banco lido agora ha pouco (acertarPassos). */
function acertarMae(maeId, agoraMs = agora()) {
  const mae = maeId ? acharItem(maeId) : null;
  if (!mae) return 0;
  const { fechar, reabrir } = maesParaAcertar([mae, ...filhosDe(maeId)], agoraMs);
  for (const m of [...fechar, ...reabrir]) Banco.item(m);
  return fechar.length + reabrir.length;
}

/* ---------- a conversao dos passos antigos ---------- */
/* Pura: cada passo antigo vira um item, com id fixo, a ordem da lista, o texto, a nota, as fotos e o feito dele. A mae
   volta sem os passos antigos. */
function passosParaTarefas(mae, agoraMs = agora()) {
  const filhos = subtarefasDe(mae).map((s, k) => novoItem({ id: "p-" + mae.id + "-" + s.id, titulo: s.texto, lista: "proximas", pai: mae.id, ordem: k,
    nota: s.nota || "", fotos: copia(s.fotos) || [], feitoEm: s.feito || null, rota: mae.rota, criado: mae.criado, mudado: agoraMs }));
  return { filhos, mae: Object.assign(copia(mae), { subtarefas: [] }) };
}
/* Converte as tarefas abertas das listas ativas que ainda tem passos antigos: cria os passos que faltam (Banco.criarItem
   nao mexe no que ja existe, aqui ou no banco) e grava a mae sem os passos antigos. Ficam como estao, com os passos
   antigos: a tarefa concluida (convertida, um passo que ficou aberto a reabriria sozinha) e a aberta com todos os passos
   feitos (convertida, o acerto a concluiria com a data do ultimo passo, e a arrumacao do dia a guardaria sem ele ter
   concluido). Devolve quantas maes converteu. */
function migrarPassos(agoraMs = agora()) {
  let n = 0;
  for (const it of [...PV.itens.values()]) {
    const subs = subtarefasDe(it);
    if (!subs.length || !ATIVAS.includes(it.lista) || it.feitoEm || subs.every(s => s.feito)) continue;
    const { filhos, mae } = passosParaTarefas(it, agoraMs);
    for (const f of filhos) Banco.criarItem(f);
    Banco.item(mae);
    n++;
  }
  return n;
}

/* ---------- na pagina: a cada mudanca de dados (aoMudarDados, acoes.js) ---------- */
let migrouPassos = false;
/* Com os dados prontos, a conta aberta e o banco lido agora ha pouco (podeGerarOcorrencias, a mesma condicao das
   repeticoes): o cache, uma aba parada ou sem o ao vivo podem trazer a tarefa velha, e gravar a mae dela desfaria o que
   mudou em outro aparelho. A conversao dos passos antigos roda uma vez por pagina; o acerto das maes, a cada mudanca,
   grava so o que mudou, sem brinde. Quem conclui ou reabre um passo na tela chama acertarMaes direto. */
function acertarPassos() {
  if (!podeGerarOcorrencias()) return;
  if (!migrouPassos) { migrouPassos = true; migrarPassos(); }
  acertarMaes();
}

/* ---------- nas telas (4.3): listas, torre, Hoje, concluir e reabrir, a ordem ---------- */
/* As maes com passo aberto, numa passada so (as listas de Acoes, a Matriz e a torre tiram essas). */
function maesComPassoAberto(itens = PV.itens.values()) {
  const s = new Set();
  for (const i of itens) if (i && i.pai && !i.feitoEm && i.lista !== "lixo") s.add(i.pai);
  return s;
}
/* "1/2" na linha e na ficha da mae: passos feitos / total. Sem passos, os passos antigos (dados de antes do 4.3). */
function contagemDePassos(i, itens = PV.itens.values()) {
  const f = i ? filhosDe(i.id, itens) : [];
  return f.length ? f.filter(x => x.feitoEm).length + "/" + f.length : contagemDeSubtarefas(i);
}
/* "Mae › passo", o titulo do timer de um passo; sem mae, o titulo dele. */
function tituloComMae(i) {
  const mae = maeDe(i);
  return mae ? `${mae.titulo} › ${i.titulo}` : i.titulo;
}
/* O passo que pode ser feito agora (a torre e o cartao Agora): o da vez, ou o que e de hoje por si (data propria). Quem
   nao e passo de uma mae aberta, sempre. */
function passoLiberado(i, itens = PV.itens.values()) {
  const mae = maeDe(i);
  if (!mae || mae.feitoEm || i.feitoEm) return true;
  return (passoDaVez(mae.id, itens) || {}).id === i.id || deHojePorSi(i);
}
/* "Vence hoje" no Hoje: o prazo dele, ou o da mae para o passo da vez (o prazo e da mae; o passo da vez a representa). */
function venceHojeComPassos(i, agoraMs = agora(), itens = PV.itens.values()) {
  if (venceHoje(i, agoraMs)) return true;
  const mae = !i.feitoEm && maeDe(i);
  return !!mae && venceHoje(mae, agoraMs) && (passoDaVez(mae.id, itens) || {}).id === i.id;
}

/* Concluir: os passos abertos (se ela e mae) se concluem antes, com a mesma hora, e depois ela (mae feita <=> todos os
   passos feitos). Grava tudo e devolve os ids dos passos que concluiu: o Desfazer os reabre junto. */
function concluirComPassos(it, agoraMs = agora()) {
  const passos = passosAbertosDe(it.id);
  for (const p of passos) Banco.item(Object.assign(copia(p), { feitoEm: agoraMs }));
  it.feitoEm = agoraMs;
  Banco.item(it);
  return passos.map(p => p.id);
}
/* Reabrir: a mae que tem passos e nenhum aberto reabre junto o ultimo concluido (os concluidos na mesma hora voltam
   juntos: o Concluir da mae fecha os abertos de uma vez). Grava e devolve os ids dos passos reabertos. */
function reabrirComPassos(it) {
  const filhos = filhosDe(it.id), hora = f => Number(f.feitoEm) || 0;
  let voltam = [];
  if (filhos.length && filhos.every(f => f.feitoEm)) {
    const ultima = Math.max(...filhos.map(hora));
    voltam = filhos.filter(f => hora(f) === ultima);
  }
  for (const p of voltam) Banco.item(Object.assign(copia(p), { feitoEm: null }));
  it.feitoEm = null;
  Banco.item(it);
  return voltam.map(p => p.id);
}

/* Poe o item da posicao k na posicao j (fora do intervalo, vai para a ponta). Nunca perde nem repete item. */
function colocarPasso(lista, k, j) {
  if (k < 0 || !isFinite(j)) return lista;
  const alvo = Math.max(0, Math.min(lista.length - 1, Math.trunc(j)));
  if (alvo === k) return lista;
  const [s] = lista.splice(k, 1);
  lista.splice(alvo, 0, s);
  return lista;
}
/* Mudar ordem: o passo `id` vai para a posicao `pos` (0 = primeiro) e os passos da mae ficam com ordem 0, 1, 2... Devolve
   copias so dos que mudaram de ordem (quem grava e a tela); nada mudou de lugar, nada. */
function ordemNovaDosPassos(maeId, id, pos, itens = PV.itens.values()) {
  const l = filhosDe(maeId, itens), antes = l.map(f => f.id).join("\n");
  colocarPasso(l, l.findIndex(f => f.id === id), Number(pos));
  if (l.map(f => f.id).join("\n") === antes) return [];
  return l.map((f, n) => (f.ordem === n ? null : Object.assign(copia(f), { ordem: n }))).filter(Boolean);
}

/* O passo concluido de uma mae aberta (das listas ativas) fica com ela: a arrumacao do dia nao o guarda, a lista e a
   conta "1/3" dela continuam inteiras e reabrir a mae acha o ultimo passo. Vai para o arquivo com ela, na primeira
   arrumacao depois que ela se concluir (guardarConcluidas, dados.js). */
function esperaAMae(i) {
  const mae = i && i.pai ? maeDe(i) : null;
  return !!mae && !mae.feitoEm && ATIVAS.includes(mae.lista);
}
/* O passo concluido antes de hoje que ainda esta numa lista ativa (esperando a mae): o Concluidos da Memoria o mostra,
   como mostraria se ele ja estivesse no arquivo. */
const passoConcluidoAntes = (i, inicioMs = inicioDoDia()) => !!i && !!i.pai && !!i.feitoEm && i.feitoEm < inicioMs && ATIVAS.includes(i.lista);

/* Onde a mae ainda apareceria (Vencidos, Montar o dia): a mae com passo aberto da o lugar ao passo da vez, que entra
   onde ela estava. soLiberados: o passo que nao e o da vez (e nao e de hoje por si) espera a vez dele (Montar o dia, como
   a torre). Sem repetir. */
function trocarMaesPelaVez(lista, itens = PV.itens.values(), { soLiberados = false } = {}) {
  const l = Array.isArray(itens) ? itens : [...itens], maes = maesComPassoAberto(l), vistos = new Set(), saida = [];
  for (const i of lista) {
    const x = maes.has(i.id) ? passoDaVez(i.id, l) : i;
    if (!x || vistos.has(x.id) || (soLiberados && !passoLiberado(x, l))) continue;
    vistos.add(x.id);
    saida.push(x);
  }
  return saida;
}
/* De quem e o prazo que venceu (Vencidos): o dele; para o passo da vez sem prazo vencido, o da mae. */
function donoDoPrazo(i, agoraMs = agora(), itens = PV.itens.values()) {
  if (prazoVencido(i, agoraMs)) return i;
  const mae = maeDe(i);
  return mae && !mae.feitoEm && prazoVencido(mae, agoraMs) && (passoDaVez(mae.id, itens) || {}).id === i.id ? mae : i;
}

/* ---------- o lixo ---------- */
/* A mae que vai para o lixo leva os passos abertos dela, marcados lixoCom: <mae> (voltam com ela). Os concluidos ficam
   como estao. Grava; devolve [passo gravado, lista de antes], para o Desfazer. */
function passosParaOLixo(mae) {
  return passosAbertosDe(mae.id).map(p => {
    const x = Object.assign(copia(p), { lista: "lixo", lixoCom: mae.id });
    Banco.item(x);
    return [x, p.lista];
  });
}
/* O Desfazer: cada passo volta para a lista de antes, sem a marca. */
function devolverPassos(pares) {
  for (const [p, lista] of pares) Banco.item(Object.assign(copia(acharItem(p.id) || p), { lista, lixoCom: null }));
}
/* Restaurar a mae do lixo traz os passos que foram com ela (lixoCom), para Proximas acoes, sem a marca: os do aparelho e
   os do arquivo (o lixo da Memoria). O passo jogado fora sozinho fica no lixo. Grava; devolve os ids. */
function passosDoLixo(maeId) {
  const vistos = new Set(), voltam = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.lista === "lixo" && i.lixoCom === maeId) voltam.push(i);
  }
  for (const p of voltam) Banco.item(Object.assign(copia(p), { lista: "proximas", lixoCom: null }));
  const ids = voltam.map(p => p.id);
  PV.arquivo = PV.arquivo.filter(i => !ids.includes(i.id));
  return ids;
}

/* ---------- Restaurar (Memoria: Concluidos e Lixo), sem quebrar "mae concluida <=> todos os passos concluidos" ---------- */
/* Os passos de uma mae onde quer que estejam: no aparelho e no arquivo (o arquivo vem da Memoria; no modo local, o
   concluido fica no aparelho), sem repetir; o do aparelho vale mais. */
function passosGuardadosDe(maeId) {
  const vistos = new Set(), l = [];
  for (const i of [...PV.itens.values(), ...PV.arquivo]) {
    if (!i || vistos.has(i.id)) continue;
    vistos.add(i.id);
    if (i.pai === maeId) l.push(i);
  }
  return l;
}
/* Os passos arquivados (Concluidos) de uma mae aberta voltam para a lista ativa, concluidos: o passo concluido espera a
   mae aberta nas listas (esperaAMae), e a conta dela fica inteira. reabrir: os ids que voltam abertos. Grava. */
function passosDoArquivo(maeId, reabrir = []) {
  const ids = [];
  for (const f of passosGuardadosDe(maeId)) {
    const arquivado = f.lista === "feito", reabre = reabrir.includes(f.id);
    if (!arquivado && !reabre) continue;
    Banco.item(Object.assign(copia(f), arquivado ? { lista: "proximas" } : {}, reabre ? { feitoEm: null } : {}));
    ids.push(f.id);
  }
  PV.arquivo = PV.arquivo.filter(i => !ids.includes(i.id));
}
/* A mae que volta (Restaurar, ela ja aberta): os passos que foram com ela para o lixo voltam (passosDoLixo, sempre: a
   segunda tentativa tambem os acha), os do arquivo voltam para a lista, e, sem nenhum aberto, o ultimo concluido reabre
   (os da mesma hora, juntos), como no Reabrir. O passo jogado fora sozinho fica no lixo. Devolve quantos vieram do lixo. */
function restaurarPassosDaMae(maeId) {
  const doLixo = passosDoLixo(maeId).length;
  const filhos = passosGuardadosDe(maeId).filter(f => f.lista !== "lixo"), hora = f => Number(f.feitoEm) || 0;
  if (!filhos.length) return doLixo;
  const ultima = filhos.some(f => !f.feitoEm) ? null : Math.max(...filhos.map(hora));
  passosDoArquivo(maeId, ultima === null ? [] : filhos.filter(f => hora(f) === ultima).map(f => f.id));
  return doLixo;
}
/* O passo que volta (Restaurar) volta aberto: a mae dele, concluida ou arquivada, volta aberta para uma lista ativa, com
   os outros passos guardados dela (mae aberta <=> algum passo aberto). A mae no lixo fica la: o passo vale sozinho. */
function restaurarMaeDoPasso(passo) {
  const mae = passo && passo.pai ? acharItem(passo.pai) : null;
  if (!mae || mae.lista === "lixo") return;
  if (mae.feitoEm || !ATIVAS.includes(mae.lista)) {
    Banco.item(Object.assign(copia(mae), { feitoEm: null }, ATIVAS.includes(mae.lista) ? {} : { lista: "proximas" }));
    PV.arquivo = PV.arquivo.filter(i => i.id !== mae.id);
  }
  passosDoArquivo(mae.id);
}

/* Um link ou um timer do 4.2 que aponta um passo antigo (item + sub): o passo convertido ("p-<mae>-<passo>") se ele
   existe; senao, a tarefa. */
function idDoPassoAntigo(itemId, subId) {
  const convertido = "p-" + itemId + "-" + subId;
  return subId && acharItem(convertido) ? convertido : itemId;
}
