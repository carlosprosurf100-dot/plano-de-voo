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


class BancoFalso:
    """Responde as consultas do testar_juncao.py. `respostas` diz o que cada arquivo de teste devolve."""

    def __init__(self, respostas=None, compart_antes=False, compart_depois=None, sobra=0,
                 pag_antes=False, pag_depois=None):
        self.respostas = respostas or {}
        self.compart = [compart_antes, compart_antes if compart_depois is None else compart_depois]
        self.pag = [pag_antes, pag_antes if pag_depois is None else pag_depois]
        self.sobra = sobra
        self.consultas = []
        self.rodou = False

    def __call__(self, consulta):
        self.consultas.append(consulta)
        if consulta.startswith("begin;"):
            self.rodou = True
            nome = next(n for n in testar_juncao.ARQUIVOS
                        if (testar_juncao.PASTA / n).read_text(encoding="utf-8") in consulta)
            corpo = self.respostas.get(nome, '{"message": "ERROR: P0001: TUDO_OK"}').encode()
            raise urllib.error.HTTPError("http://x", 400, "erro", {}, io.BytesIO(corpo))
        if "to_regclass('public.compartilhamentos')" in consulta:
            return [{"tem": self.compart[1] if self.rodou else self.compart[0]}]
        if "to_regclass('public.pagamentos')" in consulta:
            return [{"tem": self.pag[1] if self.rodou else self.pag[0]}]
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
                                                   "testes_pagamentos.sql"))
        transacoes = [c for c in banco.consultas if c.startswith("begin;")]
        self.assertEqual(len(transacoes), 3)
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


if __name__ == "__main__":
    unittest.main()
