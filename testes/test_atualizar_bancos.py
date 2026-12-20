"""atualizar_bancos.py atualiza todos os bancos antes de publicar, sem rede (api simulada, pasta temporaria)."""
import io
import sys
import tempfile
import urllib.error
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
TOKEN_V = "sbp_token_falso_ana"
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

    def pessoa(self, nome, ref=REF_V, completo=True, pronto=True, token=True):
        self.pasta.mkdir(parents=True, exist_ok=True)
        linhas = [f"PESSOA={nome}", "EMAIL_APP=a@exemplo.com"]
        if token:
            linhas.append(f"SUPABASE_ACCESS_TOKEN={TOKEN_V}")
        if completo:
            linhas += [f"SUPABASE_REF={ref}", f"SUPABASE_URL=https://{ref}.supabase.co", "SUPABASE_ANON=anon.falsa"]
        if pronto:
            linhas.append("PRONTO=1")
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
        self.pessoa("ana")
        self.pessoa("bia", ref="aaaaaaaaaaaaaaaaaaaa")
        self.pessoa("zeca", completo=False)
        self.pessoa("meio", ref="bbbbbbbbbbbbbbbbbbbb", pronto=False)  # tem REF mas o setup nao terminou
        (self.pasta / "ana-mensagem.txt").write_text("oi", encoding="utf-8")
        (self.pasta / "remetente.txt").write_text("SMTP_USUARIO=r@exemplo.com\nSMTP_SENHA=abcdefghijklmnop\n", encoding="utf-8")  # o remetente comum nao e banco
        nomes = [n for n, _ in atualizar_bancos.bancos()]
        self.assertEqual(nomes, ["carlos", "ana", "bia"])
        ana = dict(atualizar_bancos.bancos())["ana"]
        self.assertEqual((ana.ref, ana.token), (REF_V, TOKEN_V))

    def test_banco_sem_token_diz_para_pedir_outro_e_nao_usa_o_do_carlos(self):
        self.pessoa("ana", token=False)
        api = ApiFalsa()
        codigo, saida = self.roda(api)
        self.assertEqual(codigo, 1)
        self.assertIn("ana: sem token: peça um token novo", saida)
        self.assertIn("ok carlos", saida)
        self.assertNotIn(("esquema", REF_V), api.chamadas)

    def test_token_recusado_diz_para_pedir_outro(self):
        self.pessoa("ana")
        for codigo_http in (401, 403):
            api = ApiFalsa()
            api.estado = lambda alvo, c=codigo_http: (_ for _ in ()).throw(urllib.error.HTTPError("u", c, "x", {}, None)) if alvo.ref == REF_V else "ACTIVE_HEALTHY"
            codigo, saida = self.roda(api)
            self.assertEqual(codigo, 1)
            self.assertIn("ana: token recusado: peça um token novo", saida)
            self.assertIn("ok carlos", saida)

    def test_recusa_no_banco_do_carlos_continua_igual(self):
        api = ApiFalsa()
        api.estado = lambda alvo: (_ for _ in ()).throw(urllib.error.HTTPError("u", 401, "x", {}, None))
        _, saida = self.roda(api)
        self.assertIn("carlos: o Supabase recusou (HTTP 401)", saida)

    def test_todos_ok_retorna_zero(self):
        self.pessoa("ana")
        api = ApiFalsa()
        codigo, saida = self.roda(api)
        self.assertEqual(codigo, 0)
        self.assertIn("ok carlos", saida)
        self.assertIn("ok ana", saida)
        self.assertNotIn(TOKEN_V, saida)

    def test_banco_pausado_para_a_publicacao_e_diz_qual(self):
        self.pessoa("ana")
        api = ApiFalsa(estados={REF_V: "INACTIVE"})
        codigo, saida = self.roda(api)
        self.assertEqual(codigo, 1)
        self.assertIn("ok carlos", saida)
        self.assertIn("ana: banco INACTIVE (pausado ou parado). Religue em supabase.com > projeto plano-de-voo > Resume project.", saida)
        self.assertIn(("esquema", REF_C), api.chamadas)
        self.assertNotIn(("esquema", REF_V), api.chamadas)

    def test_conferir_falso_e_falha(self):
        self.pessoa("ana")
        codigo, saida = self.roda(ApiFalsa(conferem={REF_V: False}))
        self.assertEqual(codigo, 1)
        self.assertIn("ana: conferir falhou", saida)

    def test_erro_de_rede_nao_esconde_os_outros_nem_vaza_texto(self):
        self.pessoa("ana")
        codigo, saida = self.roda(ApiFalsa(quebra=(REF_C,)))
        self.assertEqual(codigo, 1)
        self.assertIn("carlos:", saida)
        self.assertIn("OSError", saida)
        self.assertNotIn("sbp_segredo", saida)
        self.assertIn("ok ana", saida)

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
