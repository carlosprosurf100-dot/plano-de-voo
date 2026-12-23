"use strict";
/* telas-compartilhar.js: as telas das listas compartilhadas. O cartao do convite (no topo de Listas), o selo no cabecalho
   da lista, a folha Compartilhar (convidar e tirar) e a saida de uma lista de outra pessoa. As regras moram em
   compartilhar.js e o que vai para a rede, em nuvem.js (Banco.convidar, responderConvite, sairDoCompartilhamento...).
   Toda chamada de rede: os botoes ficam desabilitados enquanto ela corre e o erro vira brinde com o texto do banco.
   Todo texto do usuario (nome de lista, de pessoa, e-mail) passa por esc(). */

/* os convites que estao respondendo agora ("dono|lista"), para o botao nao ser tocado duas vezes */
const cpRespondendo = new Set();
let cpSaindo = false;

const cpNomes = nomes => (nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : nomes[0] || "");
const cpErro = e => (e && e.message ? e.message : "Não deu certo.");
/* o nome da pessoa; sem nome ainda, o e-mail dela; sem nada, "alguém" */
function cpRotulo(id) { const p = PV.pessoas.get(id); return p && p.nome ? p.nome : p && p.email ? p.email : "alguém"; }
/* chama o banco sem deixar a chamada derrubar a tela: um erro sincrono tambem vira rejeicao */
const cpChamar = fn => new Promise((ok, falhou) => { try { ok(fn()); } catch (e) { falhou(e); } });

/* ---------- o selo e o convite ---------- */
/* "com Bia e Ana" (dono, com aceitos), "convite para Bia" (so convite pendente), "de Bia" (lista alheia), senao "" */
function seloDaLista(L) {
  if (!L) return "";
  if (L.deOutro) return "de " + nomeDaPessoa(L.dono);
  const membros = membrosDaLista(L.id), aceitos = membros.filter(m => m.estado === "aceito").map(m => m.nome), convidados = membros.filter(m => m.estado === "convite").map(m => m.nome);
  return aceitos.length ? "com " + cpNomes(aceitos) : convidados.length ? "convite para " + cpNomes(convidados) : "";
}
function blocoConvites() {
  return convitesParaMim().map(c => {
    const par = `data-dono="${esc(c.dono)}" data-lista="${esc(c.lista)}"`, ocupado = cpRespondendo.has(c.dono + "|" + c.lista) ? " disabled" : "";
    return `<div class="cp-convite"><p><b>${esc(c.deNome)}</b> quer compartilhar a lista <b>${esc(c.nome)}</b> com você.</p><div class="cp-convite-botoes">` +
      `<button type="button" class="bt forte" data-acao="cp-aceitar" ${par}${ocupado}>Aceitar</button><button type="button" class="bt leve" data-acao="cp-recusar" ${par}${ocupado}>Recusar</button></div></div>`;
  }).join("");
}
function cpResponder(dono, lista, aceitar) {
  const chave = dono + "|" + lista;
  if (cpRespondendo.has(chave) || !convitesParaMim().some(c => c.dono === dono && c.lista === lista)) return;
  cpRespondendo.add(chave);
  desenhar();
  cpChamar(() => Banco.responderConvite(dono, lista, aceitar)).then(() => { if (aceitar) { lsAbrir(lista); if (T.rota !== "memoria" || memSubAtual() !== "listas") navegar("memoria", "listas"); } }, e => brinde(cpErro(e)))
    .then(() => { cpRespondendo.delete(chave); desenhar(); });
}

/* ---------- depois de mudar uma lista minha que tem gente nela ---------- */
const cpTemGente = listaId => !ehListaDeOutro(listaId) && membrosDaLista(listaId).length > 0;
/* Manda o retrato novo (nome, formato, colunas). O erro e engolido: a proxima leitura completa conserta. */
function cpRetratar(listaId) {
  if (!cpTemGente(listaId) || typeof Banco.retratarLista !== "function") return;
  cpChamar(() => Banco.retratarLista(listaId)).catch(() => {});
}
function cpConferir() {
  if (typeof Banco.conferirCompartilhadas !== "function") return;
  cpChamar(() => Banco.conferirCompartilhadas()).catch(() => {});
}
/* a frase da confirmacao de apagar; "" se a lista nao tem ninguem */
function cpAvisoDeApagar(listaId) {
  const nomes = membrosDaLista(listaId).map(m => cpRotulo(m.id));
  return nomes.length ? `Ela está compartilhada com ${cpNomes(nomes)}; ninguém mais vai vê-la.` : "";
}

/* ---------- a folha Compartilhar ---------- */
function cpAbrirCompartilhar(listaId) {
  const L = listaPorId(listaId);
  if (!L || L.deOutro || L.id === LISTA_UMDIA) return;
  lsFecharMenu();
  botoesMudaram();
  const C = { listaId: L.id, email: "", ocupado: false };
  abrirFolha({ cpFolha: C, classe: "pequena", viva: true, guardar() { if (temCampo("#cp-email")) C.email = valor("#cp-email"); }, desenhar: () => cpDesenhar(C) });
}
function cpDesenhar(C) {
  const L = listaPorId(C.listaId);
  if (!L || L.deOutro) return cabecalhoFolha("Compartilhar") + vazio("Esta lista não existe mais", "Ela foi apagada em outro aparelho.");
  const off = C.ocupado ? " disabled" : "";
  const estado = { aceito: "aceitou", convite: "convite enviado" };
  const membros = membrosDaLista(L.id).map(m => `<div class="cp-membro"><span class="cp-nome">${esc(cpRotulo(m.id))}</span><span class="etq">${estado[m.estado] || ""}</span>` +
    `<button type="button" class="bt leve" data-acao="cp-tirar" data-lista="${esc(L.id)}" data-convidado="${esc(m.id)}"${off}>Tirar</button></div>`).join("");
  return cabecalhoFolha(`Compartilhar “${esc(L.nome)}”`, "compartilhar") + '<form class="col" data-form="cp-convidar" autocomplete="off">' +
    campo("E-mail de quem vai ver a lista", `<input type="email" id="cp-email" value="${esc(C.email)}" placeholder="nome@exemplo.com" inputmode="email" autocapitalize="off" enterkeyhint="send" data-foco>`) +
    `<button class="bt forte" type="submit"${off}>Convidar</button></form>` +
    (membros ? `<div class="cp-membros">${membros}</div>` : '<p class="sub">Ninguém ainda. A pessoa precisa ter conta no Plano de Voo.</p>') +
    rodape('<button type="button" class="bt leve" data-acao="fechar-folha">Fechar</button>');
}
const cpFolhaAberta = () => (folhaAtual && folhaAtual.cpFolha) || null;
/* Roda a chamada com os botoes da folha desabilitados; quando acaba, solta e redesenha (se a folha ainda e a mesma). */
function cpComFolhaOcupada(C, chamada, aoDarCerto) {
  C.ocupado = true;
  redesenharFolha("#nenhum");
  cpChamar(chamada).then(aoDarCerto, e => brinde(cpErro(e))).then(() => {
    C.ocupado = false;
    if (cpFolhaAberta() === C) redesenharFolha("#nenhum");
  });
}
function cpConvidar() {
  const C = cpFolhaAberta();
  if (!C || C.ocupado || toqueRepetido()) return;
  folhaAtual.guardar();
  const email = C.email.trim();
  if (!email) return;
  cpComFolhaOcupada(C, () => Banco.convidar(C.listaId, email), () => {
    C.email = "";
    const p = [...PV.pessoas.values()].find(x => x && String(x.email || "").toLowerCase() === email.toLowerCase());
    brinde(`Convite enviado. A lista aparece para ${p && p.nome ? p.nome : email} quando aceitar.`);
  });
}
/* Confirma antes: um toque errado ao lado do nome acabaria com o compartilhamento, e desfazer pede convite novo e aceite. */
function cpTirar(convidado) {
  const C = cpFolhaAberta(), L = C && listaPorId(C.listaId);
  if (!C || !L || C.ocupado || !convidado || toqueRepetido()) return;
  confirmar(`${cpRotulo(convidado)} deixa de ver a lista ${L.nome}.`, "Tirar", () => {
    if (C.ocupado) return;
    cpComFolhaOcupada(C, () => Banco.sairDoCompartilhamento(euSou(), C.listaId, convidado), () => brinde("Tirou da lista."));
  });
}

/* ---------- sair de uma lista de outra pessoa ---------- */
function cpAbrirSair(listaId) {
  const L = listaPorId(listaId);
  if (!L || !L.deOutro) return;
  lsFecharMenu();
  const dono = nomeDaPessoa(L.dono);
  confirmar(`Você deixa de ver a lista ${L.nome} de ${dono}. Os itens continuam com ${dono}.`, "Sair da lista", () => {
    if (cpSaindo) return;
    cpSaindo = true;
    cpChamar(() => Banco.sairDoCompartilhamento(L.dono, L.id, euSou())).then(() => { lsAbrir(LISTA_UMDIA); lsOrdenando = ""; }, e => brinde(cpErro(e)))
      .then(() => { cpSaindo = false; desenhar(); });
  });
}

registrarAcoes({
  "cp-aceitar"(d) { if (!toqueRepetido()) cpResponder(d.dono, d.lista, true); },
  "cp-recusar"(d) { if (!toqueRepetido()) cpResponder(d.dono, d.lista, false); },
  "cp-compartilhar"(d) { if (!toqueRepetido()) cpAbrirCompartilhar(d.lista); },
  "cp-tirar"(d) { cpTirar(d.convidado); },
  "cp-sair"(d) { if (!toqueRepetido()) cpAbrirSair(d.lista); },
});
registrarForms({
  "cp-convidar"() { cpConvidar(); return "folha"; },
});
