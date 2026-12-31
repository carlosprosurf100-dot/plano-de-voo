"""testar_juncao.py roda cada arquivo de teste na sua transacao e confere que nada ficou, sem rede (banco simulado)."""
import io
import sys
import unittest
import urllib.error
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "supabase"))
import testar_juncao  # noqa: E402


def antes_e_depois(antes, depois):
    return [antes, antes if depois is None else depois]


class BancoFalso:
    """Responde as consultas do testar_juncao.py. `respostas` diz o que cada arquivo de teste devolve."""

    def __init__(self, respostas=None, compart_antes=False, compart_depois=None, sobra=0,
                 pag_antes=False, pag_depois=None, atalho_antes=0, atalho_depois=None,
                 tem_chaves_antes=False, tem_chaves_depois=None, chaves_antes=None, chaves_depois=None):
        self.respostas = respostas or {}
        self.compart = antes_e_depois(compart_antes, compart_depois)
        self.pag = antes_e_depois(pag_antes, pag_depois)
        self.atalho = antes_e_depois(atalho_antes, atalho_depois)
        self.tem_chaves = antes_e_depois(tem_chaves_antes, tem_chaves_depois)
        self.chaves = antes_e_depois(chaves_antes or [], chaves_depois)
        self.sobra = sobra
        self.consultas = []
        self.rodou = False

    def agora(self, par):
        return par[1] if self.rodou else par[0]

    def __call__(self, consulta):
        self.consultas.append(consulta)
        if consulta.startswith("begin;"):
            self.rodou = True
            nome = next(n for n in testar_juncao.ARQUIVOS
                        if (testar_juncao.PASTA / n).read_text(encoding="utf-8") in consulta)
            corpo = self.respostas.get(nome, '{"message": "ERROR: P0001: TUDO_OK"}').encode()
            raise urllib.error.HTTPError("http://x", 400, "erro", {}, io.BytesIO(corpo))
        if "to_regclass('public.compartilhamentos')" in consulta:
            return [{"tem": self.agora(self.compart)}]
        if "to_regclass('public.pagamentos')" in consulta:
            return [{"tem": self.agora(self.pag)}]
        if "to_regclass('public.chaves_entrada')" in consulta:
            return [{"tem": self.agora(self.tem_chaves)}]
        if consulta.startswith("select dono, hash from public.chaves_entrada"):
            return [dict(c) for c in self.agora(self.chaves)]
        if "public.itens where id like 'atalho-%'" in consulta:
            return [{"n": self.agora(self.atalho)}]
        if "to_regclass" in consulta:
            return [{"tem": True}]
        if consulta.startswith("select dados from public.config"):
            return [{"dados": {}}]
        return [{"n": self.sobra}]


def rodar(banco):
    saida = io.StringIO()
    with mock.patch.object(testar_juncao, "sql", banco), redirect_stdout(saida):
        codigo = testar_juncao.main()
    return codigo, saida.getvalue()


class TestTestarJuncao(unittest.TestCase):
    def test_cada_arquivo_na_sua_transacao(self):
        banco = BancoFalso()
        codigo, saida = rodar(banco)
        self.assertEqual(testar_juncao.ARQUIVOS, ("testes_juncao.sql", "testes_compartilhar.sql",
                                                   "testes_pagamentos.sql", "testes_atalho.sql"))
        transacoes = [c for c in banco.consultas if c.startswith("begin;")]
        self.assertEqual(len(transacoes), 4)
        esquema = (testar_juncao.PASTA / "esquema.sql").read_text(encoding="utf-8")
        for consulta, nome in zip(transacoes, testar_juncao.ARQUIVOS):
            self.assertIn(esquema, consulta)
            self.assertIn((testar_juncao.PASTA / nome).read_text(encoding="utf-8"), consulta)
            for outro in (n for n in testar_juncao.ARQUIVOS if n != nome):
                self.assertNotIn((testar_juncao.PASTA / outro).read_text(encoding="utf-8"), consulta)
            self.assertTrue(consulta.rstrip().endswith("rollback;"))
        self.assertIn("OK    testes_juncao.sql (TUDO_OK)", saida)
        self.assertIn("OK    testes_compartilhar.sql (TUDO_OK)", saida)
        self.assertIn("OK    testes_pagamentos.sql (TUDO_OK)", saida)
        self.assertIn("OK    testes_atalho.sql (TUDO_OK)", saida)
        self.assertIn("OK    atalho desfeito (itens do atalho: antes 0, depois 0; "
                      "chaves_entrada existe: antes False, depois False; chaves iguais: antes 0, depois 0)", saida)
        self.assertEqual(codigo, 0, saida)

    def test_um_arquivo_falha(self):
        banco = BancoFalso({"testes_compartilhar.sql": '{"message": "function public.convidar does not exist"}'})
        codigo, saida = rodar(banco)
        self.assertIn("OK    testes_juncao.sql (TUDO_OK)", saida)
        self.assertIn("FALHA testes_compartilhar.sql", saida)
        self.assertIn("convidar does not exist", saida)
        self.assertEqual(codigo, 1)

    def test_sobra_so_conta_compartilhamentos_quando_existe(self):
        for existe in (False, True):
            banco = BancoFalso(compart_antes=existe)
            codigo, _ = rodar(banco)
            sobra = [c for c in banco.consultas if c.endswith("::int n")]
            self.assertEqual(len(sobra), 1)
            self.assertIn("public.itens where id like 'teste-%'", sobra[0])
            self.assertIn("public.planos where id like 'teste-%'", sobra[0])
            self.assertEqual("public.compartilhamentos where lista like 'teste-%'" in sobra[0], existe)
            self.assertEqual(codigo, 0)

    def test_sobra_so_conta_pagamentos_quando_existe(self):
        for existe in (False, True):
            banco = BancoFalso(pag_antes=existe)
            codigo, _ = rodar(banco)
            sobra = [c for c in banco.consultas if c.endswith("::int n")]
            self.assertEqual("public.pagamentos where id like 'teste-%'" in sobra[0], existe)
            self.assertEqual(codigo, 0)

    def test_pagamentos_que_ficou_reprova(self):
        codigo, saida = rodar(BancoFalso(pag_antes=False, pag_depois=True))
        self.assertIn("FALHA esquema desfeito", saida)
        self.assertIn("pagamentos existe: antes False, depois True", saida)
        self.assertEqual(codigo, 1)

    def test_sobra_reprova(self):
        codigo, saida = rodar(BancoFalso(sobra=2))
        self.assertIn("FALHA 2 linhas de teste no banco", saida)
        self.assertEqual(codigo, 1)

    def test_compartilhamentos_que_ficou_reprova(self):
        codigo, saida = rodar(BancoFalso(compart_antes=False, compart_depois=True))
        self.assertIn("FALHA esquema desfeito", saida)
        self.assertIn("compartilhamentos existe: antes False, depois True", saida)
        self.assertEqual(codigo, 1)


    def test_item_do_atalho_que_ficou_reprova(self):
        codigo, saida = rodar(BancoFalso(atalho_antes=3, atalho_depois=4))
        self.assertIn("FALHA atalho desfeito (itens do atalho: antes 3, depois 4;", saida)
        self.assertEqual(codigo, 1)

    def test_chave_mudada_reprova_sem_imprimir_a_chave(self):
        antes = [{"dono": "dono-da-ana", "hash": "a" * 64}, {"dono": "dono-da-bia", "hash": "b" * 64}]
        for depois in ([antes[0], {"dono": "dono-da-bia", "hash": "c" * 64}], antes[:1]):
            banco = BancoFalso(tem_chaves_antes=True, chaves_antes=antes, chaves_depois=depois)
            codigo, saida = rodar(banco)
            self.assertIn(f"FALHA atalho desfeito (itens do atalho: antes 0, depois 0; "
                          f"chaves_entrada existe: antes True, depois True; chaves mudaram: antes 2, depois {len(depois)})", saida)
            self.assertEqual(codigo, 1)
            for segredo in ("dono-da-", "a" * 64, "b" * 64, "c" * 64):
                self.assertNotIn(segredo, saida)

    def test_chaves_iguais_passam(self):
        chaves = [{"dono": "dono-da-ana", "hash": "a" * 64}]
        banco = BancoFalso(tem_chaves_antes=True, chaves_antes=chaves, atalho_antes=5)
        codigo, saida = rodar(banco)
        self.assertIn("OK    atalho desfeito (itens do atalho: antes 5, depois 5; "
                      "chaves_entrada existe: antes True, depois True; chaves iguais: antes 1, depois 1)", saida)
        self.assertNotIn("a" * 64, saida)
        self.assertEqual(codigo, 0, saida)

    def test_chaves_entrada_que_ficou_reprova(self):
        codigo, saida = rodar(BancoFalso(tem_chaves_antes=False, tem_chaves_depois=True))
        self.assertIn("FALHA atalho desfeito", saida)
        self.assertIn("chaves_entrada existe: antes False, depois True", saida)
        self.assertEqual(codigo, 1)

    def test_chaves_so_lidas_quando_a_tabela_existe(self):
        for existe in (False, True):
            banco = BancoFalso(tem_chaves_antes=existe)
            rodar(banco)
            lidas = [c for c in banco.consultas if c.startswith("select dono, hash from public.chaves_entrada")]
            self.assertEqual(len(lidas), 2 if existe else 0)
            atalho = [c for c in banco.consultas if "public.itens where id like 'atalho-%'" in c]
            self.assertEqual(len(atalho), 2)  # antes e depois


if __name__ == "__main__":
    unittest.main()
