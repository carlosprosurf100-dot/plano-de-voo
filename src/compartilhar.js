"use strict";
/* compartilhar.js: as regras das listas compartilhadas. De quem e cada lista e cada item, a partir do que a camada de
   rede poe em PV.compartilhamentos, PV.pessoas e PV.donoDe. So contas, sem tela e sem banco (nao le o Banco). */

const CP_SO_DONO = "Só quem criou a lista muda isso.";
const CP_SO_NOVOS = "Essa lista é de outra pessoa: nela só dá para guardar itens novos.";
const CP_ITEM_ALHEIO = "Esse item é da lista de outra pessoa: ele não muda de lista.";
const CP_SO_TAREFA = "Na lista de outra pessoa, o item só vira tarefa sua.";

const euSou = () => PV.eu || null;
const nomeDaPessoa = id => { const p = PV.pessoas.get(id); return p && p.nome ? p.nome : "alguém"; };

/* As listas de outras pessoas que aceitei, no formato de listasCompletas + { dono, deOutro: true }. O que e meu (id igual)
   vale; "umdia" nunca vem de fora. relembrar e ordem sao meus: cfg["listaDeOutro.<id>"]. */
function listasDeOutros(minhasListas) {
  const eu = euSou();
  if (!eu || !(PV.compartilhamentos || []).length) return [];
  const minhas = new Set((minhasListas || listasCompletas()).map(l => l.id)), vistas = new Set(), cfg = PV.cfg || {}, saida = [];
  for (const c of PV.compartilhamentos || []) {
    if (c.convidado !== eu || c.estado !== "aceito" || c.lista === LISTA_UMDIA || minhas.has(c.lista) || vistas.has(c.lista)) continue;
    vistas.add(c.lista);
    const meu = ehObjetoSolto(cfg["listaDeOutro." + c.lista]) ? cfg["listaDeOutro." + c.lista] : {};
    saida.push({ id: c.lista, nome: listaTextoOuVazio(c.nome_lista).slice(0, LISTA_NOME_MAX) || "Sem nome", ordem: Number.isFinite(meu.ordem) ? meu.ordem : 100,
      ver: LISTA_FORMATOS.includes(c.ver) ? c.ver : "tick", relembrar: typeof meu.relembrar === "boolean" ? meu.relembrar : false,
      colunas: listaColunasValidas(c.colunas), criada: 0, dono: c.dono, deOutro: true });
  }
  return saida;
}
function listasVisiveis() {
  const minhas = listasCompletas();
  return [...minhas, ...listasDeOutros(minhas)].sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
}
const ehListaDeOutro = id => listasDeOutros().some(l => l.id === id);
function donoDaLista(id) { const l = listasDeOutros().find(x => x.id === id); return l ? l.dono : null; }

/* So o item comum e compartilhado: o de lista, ou o que foi para o lixo sendo so item. Sempre com a lista (colecao) escrita. */
const itemComum = it => !!it && typeof it.colecao === "string" && it.colecao !== "" && (it.lista === "colecao" || (it.lista === "lixo" && it.eraItem === true));

/* Quem esta na lista: sendo o dono, os convidados (convite e aceito); sendo convidado aceito, o dono e os outros aceitos. */
function membrosDaLista(listaId) {
  const eu = euSou(), todos = PV.compartilhamentos || [];
  if (!eu || !listaId) return [];
  const doDono = todos.filter(c => c.dono === eu && c.lista === listaId && (c.estado === "convite" || c.estado === "aceito"));
  if (doDono.length) return doDono.map(c => ({ id: c.convidado, nome: nomeDaPessoa(c.convidado), estado: c.estado }));
  const meu = todos.find(c => c.convidado === eu && c.lista === listaId && c.estado === "aceito" && !minhaListaComId(listaId));
  if (!meu) return [];
  return [{ id: meu.dono, nome: nomeDaPessoa(meu.dono), estado: "dono" },
    ...todos.filter(c => c.dono === meu.dono && c.lista === listaId && c.estado === "aceito" && c.convidado !== eu)
      .map(c => ({ id: c.convidado, nome: nomeDaPessoa(c.convidado), estado: "aceito" }))];
}
const minhaListaComId = id => listasCompletas().some(l => l.id === id);

const convitesParaMim = () => (euSou() ? (PV.compartilhamentos || []).filter(c => c.convidado === euSou() && c.estado === "convite")
  .map(c => ({ dono: c.dono, lista: c.lista, nome: listaTextoOuVazio(c.nome_lista).slice(0, LISTA_NOME_MAX) || "Sem nome", deNome: nomeDaPessoa(c.dono) })) : []);

/* Tira da memoria o item de outra pessoa cuja lista nao esta mais comigo. Devolve quantos saíram. */
function esquecerListasQueSairam() {
  const vivas = listasDeOutros(), tira = [];
  for (const [id, dono] of PV.donoDe) {
    const it = PV.itens.get(id);
    if (!it || !vivas.some(l => l.id === it.colecao && l.dono === dono)) tira.push(id);
  }
  for (const id of tira) { PV.itens.delete(id); PV.donoDe.delete(id); }
  return tira.length;
}
