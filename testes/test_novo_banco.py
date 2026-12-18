"""novo_banco.py monta o banco de uma pessoa, sem rede (api simulada, pasta temporaria)."""
import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "supabase"))
import conexao  # noqa: E402
import novo_banco  # noqa: E402

REF = "abcdefghijklmnopqrst"
TOKEN = "sbp_token_falso_0123456789"
ANON = "anon.chave.falsa"
SERVICE = "service.chave.falsa"
EMAIL = "pessoa@exemplo.com"
ORG = {"id": "orgfalsa", "name": "Minha org"}
PROJETO = {"id": REF, "name": "plano-de-voo", "organization_id": "orgfalsa", "status": "ACTIVE_HEALTHY"}
ESCRITAS = ("criar_organizacao", "criar_projeto", "aplicar_esquema", "configurar_login", "criar_usuario", "conferir")


class ApiFalsa:
    def __init__(self, orgs=(), projetos=(), usuarios=(), membros=(EMAIL,), estados=("ACTIVE_HEALTHY",), chaves=None, conferiu=True):
        self.orgs, self.projs, self.users = list(orgs), list(projetos), list(usuarios)
        self.emails, self.estados, self.ok = list(membros), list(estados), conferiu
        self.keys = {"anon": ANON, "service_role": SERVICE} if chaves is None else chaves
        self.chamadas = []

    def _r(self, nome, *args):
        self.chamadas.append((nome,) + args)

    def escritas(self):
        return [c for c in self.chamadas if c[0] in ESCRITAS]

    def organizacoes(self):
        self._r("organizacoes")
        return self.orgs

    def criar_organizacao(self, nome):
        self._r("criar_organizacao", nome)
        self.orgs.append({"id": "orgfalsa", "name": nome})
        return self.orgs[-1]

    def membros(self, slug):
        self._r("membros", slug)
        return self.emails

    def projetos(self):
        self._r("projetos")
        return self.projs

    def criar_projeto(self, org_id, nome, regiao, senha):
        self._r("criar_projeto", org_id, nome, regiao, senha)
        self.projs.append({"id": REF, "name": nome, "organization_id": org_id, "status": "COMING_UP"})
        return self.projs[-1]

    def estado(self, ref):
        self._r("estado", ref)
        return self.estados.pop(0) if len(self.estados) > 1 else self.estados[0]

    def chaves(self, ref):
        self._r("chaves", ref)
        return self.keys

    def usuarios(self, url, service):
        self._r("usuarios", url)
        return self.users

    def criar_usuario(self, url, service, email):
        self._r("criar_usuario", url, email)
        self.users.append(email)

    def aplicar_esquema(self, alvo):
        self._r("aplicar_esquema", alvo.ref)

    def configurar_login(self, alvo):
        self._r("configurar_login", alvo.ref)

    def conferir(self, alvo):
        self._r("conferir", alvo.ref)
        return self.ok


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.pasta = Path(self.tmp.name)
        p = mock.patch.object(novo_banco, "PASTA", self.pasta)
        p.start()
        self.addCleanup(p.stop)
        s = mock.patch.object(novo_banco.time, "sleep")
        s.start()
        self.addCleanup(s.stop)
        (self.pasta / "vera.env").write_text(f"# nota\nPESSOA=vera\nEMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\n", encoding="utf-8")

    def rodar(self, api, **kw):
        saida = io.StringIO()
        with redirect_stdout(saida):
            try:
                link = novo_banco.montar("vera", api=api, **kw)
            finally:
                self.saida = saida.getvalue()
        return link


class TestMontar(Base):
    def test_conta_vazia_cria_tudo(self):
        api = ApiFalsa()
        link = self.rodar(api)
        e = api.escritas()
        self.assertEqual([c[0] for c in e], ["criar_organizacao", "criar_projeto", "aplicar_esquema", "configurar_login", "criar_usuario", "conferir"])
        self.assertEqual(e[0], ("criar_organizacao", "Plano de Voo"))
        nome, regiao, senha = e[1][2], e[1][3], e[1][4]
        self.assertEqual((e[1][1], nome, regiao), ("orgfalsa", "plano-de-voo", "sa-east-1"))
        self.assertEqual(len(senha), 32)
        self.assertEqual(e[4], ("criar_usuario", f"https://{REF}.supabase.co", EMAIL))
        env = novo_banco.ler_pessoa("vera")
        self.assertEqual((env["SUPABASE_REF"], env["SUPABASE_URL"], env["SUPABASE_ANON"]), (REF, f"https://{REF}.supabase.co", ANON))
        self.assertEqual(env["SUPABASE_ACCESS_TOKEN"], TOKEN)
        self.assertEqual(link, conexao.link_de_conexao(REF, ANON, "Vera"))
        texto = (self.pasta / "vera-mensagem.txt").read_text(encoding="utf-8")
        self.assertIn(link, texto)
        self.assertIn("Oi, Vera!", texto)
        for segredo in (TOKEN, ANON, SERVICE, senha, link):
            self.assertNotIn(segredo, self.saida)
        self.assertIn(REF, self.saida)

    def test_nome_visivel_vem_do_argumento(self):
        api = ApiFalsa()
        link = self.rodar(api, nome="Vera Lúcia")
        self.assertEqual(link, conexao.link_de_conexao(REF, ANON, "Vera Lúcia"))

    def test_rodar_de_novo_nao_duplica_nada(self):
        api = ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL.upper()])
        self.rodar(api)
        self.assertEqual([c[0] for c in api.escritas()], ["aplicar_esquema", "configurar_login", "conferir"])
        self.assertIn("ja existia", self.saida)

    def test_email_fora_da_equipe_para_antes_de_criar_o_usuario(self):
        api = ApiFalsa(orgs=[ORG], membros=["outra@exemplo.com"])
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertEqual(str(c.exception), f"O e-mail {EMAIL} não é membro da organização do Supabase: o Supabase só manda o código para membros. "
                                           "Use o e-mail da conta Supabase ou convide este e-mail na equipe.")
        self.assertEqual(api.escritas(), [])

    def test_email_membro_ignora_maiusculas(self):
        api = ApiFalsa(orgs=[ORG], membros=[EMAIL.upper()])
        self.rodar(api)
        self.assertIn("criar_usuario", [c[0] for c in api.escritas()])

    def test_duas_organizacoes_para(self):
        api = ApiFalsa(orgs=[ORG, {"id": "outra", "name": "Segunda org"}])
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("Minha org", str(c.exception))
        self.assertIn("Segunda org", str(c.exception))
        self.assertEqual(api.escritas(), [])

    def test_sem_anon_para(self):
        api = ApiFalsa(chaves={"service_role": SERVICE})
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertEqual(str(c.exception), "O projeto não tem a chave anon antiga; o app precisa dela.")
        self.assertNotIn("criar_usuario", [x[0] for x in api.escritas()])
        self.assertNotIn("SUPABASE_REF", novo_banco.ler_pessoa("vera"))

    def test_conferir_falhou_sai_com_erro(self):
        api = ApiFalsa(conferiu=False)
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertEqual(c.exception.code, 1)
        self.assertFalse((self.pasta / "vera-mensagem.txt").exists())

    def test_projeto_nao_fica_pronto(self):
        api = ApiFalsa(estados=("COMING_UP",))
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("COMING_UP", str(c.exception))
        self.assertNotIn("aplicar_esquema", [x[0] for x in api.escritas()])

    def test_projeto_demora_e_depois_fica_pronto(self):
        api = ApiFalsa(estados=("COMING_UP", "COMING_UP", "ACTIVE_HEALTHY"))
        self.rodar(api)
        self.assertIn("conferir", [c[0] for c in api.escritas()])

    def test_falta_token_ou_email_para(self):
        (self.pasta / "vera.env").write_text("PESSOA=vera\n", encoding="utf-8")
        with self.assertRaises(SystemExit) as c:
            self.rodar(ApiFalsa())
        self.assertIn("SUPABASE_ACCESS_TOKEN", str(c.exception))
        self.assertIn("EMAIL_APP", str(c.exception))

    def test_nome_de_pessoa_nao_sai_da_pasta(self):
        with self.assertRaises(SystemExit):
            novo_banco.montar("../x", api=ApiFalsa())


class TestPessoa(Base):
    def test_gravar_pessoa_preserva_linhas(self):
        novo_banco.gravar_pessoa("vera", {"SUPABASE_REF": REF, "EMAIL_APP": "nova@exemplo.com"})
        texto = (self.pasta / "vera.env").read_text(encoding="utf-8")
        self.assertIn(f"SUPABASE_ACCESS_TOKEN={TOKEN}", texto)
        self.assertIn("# nota", texto)
        self.assertEqual(texto.count("EMAIL_APP="), 1)
        env = novo_banco.ler_pessoa("vera")
        self.assertEqual((env["EMAIL_APP"], env["SUPABASE_REF"], env["PESSOA"]), ("nova@exemplo.com", REF, "vera"))

    def test_mensagem_tem_o_link_e_o_nome(self):
        m = novo_banco.mensagem("Vera", "https://exemplo/#conectar=xyz")
        self.assertTrue(m.startswith("Oi, Vera! Seu Plano de Voo está pronto.\n\nNo computador:"))
        self.assertIn("\nhttps://exemplo/#conectar=xyz\n", m)
        self.assertIn("Cole este mesmo link e toque em \"Conectar\".", m)
        self.assertTrue(m.rstrip().endswith("me avise que eu religo."))


if __name__ == "__main__":
    unittest.main()
