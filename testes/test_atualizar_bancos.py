"""atualizar_bancos.py atualiza todos os bancos antes de publicar, sem rede (api simulada, pasta temporaria)."""
import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "supabase"))
sys.path.insert(0, str(RAIZ))
import atualizar_bancos  # noqa: E402
import novo_banco  # noqa: E402
import publicar_site  # noqa: E402
from conferir import Alvo  # noqa: E402

REF_V = "abcdefghijklmnopqrst"
REF_C = "tsrqponmlkjihgfedcba"
TOKEN_V = "sbp_token_falso_vera"
ALVO_C = Alvo(REF_C, f"https://{REF_C}.supabase.co", "anon.carlos.falsa", None)


class ApiFalsa:
    def __init__(self, estados=None, conferem=None, quebra=()):
        self.estados, self.conferem, self.quebra = estados or {}, conferem or {}, quebra
        self.chamadas = []

    def estado(self, alvo):
        if alvo.ref in self.quebra:
            raise OSError("boom sbp_segredo")
        return self.estados.get(alvo.ref, "ACTIVE_HEALTHY")

    def aplicar_esquema(self, alvo):
        self.chamadas.append(("esquema", alvo.ref))

    def conferir(self, alvo):
        self.chamadas.append(("conferir", alvo.ref))
        return self.conferem.get(alvo.ref, True)


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.pasta = Path(tmp.name) / "bancos"
        p = mock.patch.object(novo_banco, "PASTA", self.pasta)
        p.start()
        self.addCleanup(p.stop)
        c = mock.patch.object(atualizar_bancos, "alvo_do_carlos", lambda: ALVO_C)
        c.start()
        self.addCleanup(c.stop)

    def pessoa(self, nome, ref=REF_V, completo=True):
        self.pasta.mkdir(parents=True, exist_ok=True)
        linhas = [f"PESSOA={nome}", "EMAIL_APP=a@exemplo.com", f"SUPABASE_ACCESS_TOKEN={TOKEN_V}"]
        if completo:
            linhas += [f"SUPABASE_REF={ref}", f"SUPABASE_URL=https://{ref}.supabase.co", "SUPABASE_ANON=anon.falsa"]
        (self.pasta / f"{nome}.env").write_text("\n".join(linhas) + "\n", encoding="utf-8")

    def roda(self, api):
        saida = io.StringIO()
        with redirect_stdout(saida):
            codigo = atualizar_bancos.main(api)
        return codigo, saida.getvalue()


class TestAtualizarBancos(Base):
    def test_pasta_vazia_so_o_carlos(self):
        self.assertEqual(atualizar_bancos.bancos(), [("carlos", ALVO_C)])

    def test_ignora_env_incompleto_e_mensagem(self):
        self.pessoa("vera")
        self.pessoa("ana", ref="aaaaaaaaaaaaaaaaaaaa")
        self.pessoa("zeca", completo=False)
        (self.pasta / "vera-mensagem.txt").write_text("oi", encoding="utf-8")
        nomes = [n for n, _ in atualizar_bancos.bancos()]
        self.assertEqual(nomes, ["carlos", "ana", "vera"])
        vera = dict(atualizar_bancos.bancos())["vera"]
        self.assertEqual((vera.ref, vera.token), (REF_V, TOKEN_V))

    def test_todos_ok_retorna_zero(self):
        self.pessoa("vera")
        api = ApiFalsa()
        codigo, saida = self.roda(api)
        self.assertEqual(codigo, 0)
        self.assertIn("ok carlos", saida)
        self.assertIn("ok vera", saida)
        self.assertNotIn(TOKEN_V, saida)

    def test_banco_pausado_para_a_publicacao_e_diz_qual(self):
        self.pessoa("vera")
        api = ApiFalsa(estados={REF_V: "INACTIVE"})
        codigo, saida = self.roda(api)
        self.assertEqual(codigo, 1)
        self.assertIn("ok carlos", saida)
        self.assertIn("vera: banco INACTIVE (pausado ou parado). Religue em supabase.com > projeto plano-de-voo > Resume project.", saida)
        self.assertIn(("esquema", REF_C), api.chamadas)
        self.assertNotIn(("esquema", REF_V), api.chamadas)

    def test_conferir_falso_e_falha(self):
        self.pessoa("vera")
        codigo, saida = self.roda(ApiFalsa(conferem={REF_V: False}))
        self.assertEqual(codigo, 1)
        self.assertIn("vera: conferir falhou", saida)

    def test_erro_de_rede_nao_esconde_os_outros_nem_vaza_texto(self):
        self.pessoa("vera")
        codigo, saida = self.roda(ApiFalsa(quebra=(REF_C,)))
        self.assertEqual(codigo, 1)
        self.assertIn("carlos:", saida)
        self.assertIn("OSError", saida)
        self.assertNotIn("sbp_segredo", saida)
        self.assertIn("ok vera", saida)

    def test_publicar_nao_sobe_com_banco_falhando(self):
        chamadas = []
        with mock.patch.object(atualizar_bancos, "main", return_value=1), \
                mock.patch.object(publicar_site, "git", lambda *a, **k: chamadas.append(a)):
            with self.assertRaises(SystemExit) as r:
                publicar_site.main()
        self.assertEqual(chamadas, [])
        self.assertIn("nada foi publicado", str(r.exception))


if __name__ == "__main__":
    unittest.main()
