"""novo_banco.py monta o banco de uma pessoa, sem rede (api simulada, pasta temporaria)."""
import base64
import io
import json
import sys
import urllib.error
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


def _b64(o):
    return base64.urlsafe_b64encode(json.dumps(o, separators=(",", ":")).encode()).decode().rstrip("=")


ANON = f'{_b64({"alg": "HS256"})}.{_b64({"iss": "supabase", "ref": "abcdefghijklmnopqrst", "role": "anon"})}.assinatura'  # o link so vale com anon de verdade
SERVICE = "service.chave.falsa"
EMAIL = "pessoa@exemplo.com"
SENHA_SMTP = "qwer tyui opas dfgh"  # como o Google mostra: com espacos
ORG = {"id": "orgfalsa", "name": "Minha org"}
PROJETO = {"id": REF, "name": "plano-de-voo", "organization_id": "orgfalsa", "status": "ACTIVE_HEALTHY"}
ESCRITAS = ("criar_organizacao", "criar_projeto", "restaurar", "aplicar_esquema", "configurar_remetente", "configurar_login", "criar_usuario", "conferir")


def http(codigo, corpo):
    return urllib.error.HTTPError("https://api.exemplo", codigo, "x", {}, io.BytesIO(corpo.encode()))


class ApiFalsa:
    def __init__(self, orgs=(), projetos=(), usuarios=(), membros=(EMAIL,), estados=("ACTIVE_HEALTHY",), chaves=None, conferiu=True, falha=None):
        self.falha = falha or {}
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

    def restaurar(self, ref):
        self._r("restaurar", ref)

    def aplicar_esquema(self, alvo):
        self._r("aplicar_esquema", alvo.ref)
        if "aplicar_esquema" in self.falha:
            raise self.falha["aplicar_esquema"]

    def configurar_remetente(self, alvo, email, senha):
        self._r("configurar_remetente", email, senha)
        if "configurar_remetente" in self.falha:
            raise self.falha["configurar_remetente"]

    def configurar_login(self, alvo):
        self._r("configurar_login", alvo.ref)
        if "configurar_login" in self.falha:
            raise self.falha["configurar_login"]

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
        (self.pasta / "ana.env").write_text(f"# nota\nPESSOA=ana\nEMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\nSMTP_SENHA={SENHA_SMTP}\n", encoding="utf-8")

    def rodar(self, api, **kw):
        saida = io.StringIO()
        with redirect_stdout(saida):
            try:
                link = novo_banco.montar("ana", api=api, **kw)
            finally:
                self.saida = saida.getvalue()
        return link


class TestMontar(Base):
    def test_conta_vazia_cria_tudo(self):
        api = ApiFalsa()
        link = self.rodar(api)
        e = api.escritas()
        self.assertEqual([c[0] for c in e], ["criar_organizacao", "criar_projeto", "aplicar_esquema", "configurar_remetente", "configurar_login", "criar_usuario", "conferir"])
        self.assertEqual(e[0], ("criar_organizacao", "Plano de Voo"))
        nome, regiao, senha = e[1][2], e[1][3], e[1][4]
        self.assertEqual((e[1][1], nome, regiao), ("orgfalsa", "plano-de-voo", "sa-east-1"))
        self.assertEqual(len(senha), 32)
        self.assertEqual(e[5], ("criar_usuario", f"https://{REF}.supabase.co", EMAIL))
        env = novo_banco.ler_pessoa("ana")
        self.assertEqual((env["SUPABASE_REF"], env["SUPABASE_URL"], env["SUPABASE_ANON"]), (REF, f"https://{REF}.supabase.co", ANON))
        self.assertEqual(env["SUPABASE_ACCESS_TOKEN"], TOKEN)
        self.assertEqual(env["PRONTO"], "1")
        self.assertEqual(link, conexao.link_de_conexao(REF, ANON, "Ana"))
        texto = (self.pasta / "ana-mensagem.txt").read_text(encoding="utf-8")
        self.assertIn(link, texto)
        self.assertIn("Oi, Ana!", texto)
        for segredo in (TOKEN, ANON, SERVICE, senha, link):
            self.assertNotIn(segredo, self.saida)
        self.assertIn(REF, self.saida)

    def test_pronto_so_no_fim_e_continua_depois_de_rodar_de_novo(self):
        with self.assertRaises(SystemExit):
            self.rodar(ApiFalsa(conferiu=False))
        env = novo_banco.ler_pessoa("ana")
        self.assertIn("SUPABASE_REF", env)
        self.assertNotIn("PRONTO", env)
        self.rodar(ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL]))
        self.assertEqual(novo_banco.ler_pessoa("ana")["PRONTO"], "1")
        self.rodar(ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL]))
        self.assertEqual(novo_banco.ler_pessoa("ana")["PRONTO"], "1")

    def test_estado_parcial_nao_duplica_e_termina_pronto(self):
        novo_banco.gravar_pessoa("ana", {"SUPABASE_REF": REF})
        api = ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[])
        self.rodar(api)
        nomes = [c[0] for c in api.escritas()]
        self.assertNotIn("criar_organizacao", nomes)
        self.assertNotIn("criar_projeto", nomes)
        self.assertEqual(nomes.count("criar_usuario"), 1)
        self.assertEqual(novo_banco.ler_pessoa("ana")["PRONTO"], "1")

    def test_projeto_achado_pelo_nome_mesmo_com_outro_campo_de_org(self):
        api = ApiFalsa(orgs=[ORG], projetos=[{"id": REF, "name": "plano-de-voo", "status": "ACTIVE_HEALTHY"}])
        self.rodar(api)
        self.assertNotIn("criar_projeto", [c[0] for c in api.escritas()])

    def test_nome_visivel_vem_do_argumento(self):
        api = ApiFalsa()
        link = self.rodar(api, nome="Ana Lúcia")
        self.assertEqual(link, conexao.link_de_conexao(REF, ANON, "Ana Lúcia"))

    def test_nome_do_arquivo_so_ganha_a_inicial_maiuscula(self):
        (self.pasta / "ana.env").write_text(f"PESSOA=ana MARIA da Silva\nEMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\nSMTP_SENHA={SENHA_SMTP}\n", encoding="utf-8")
        link = self.rodar(ApiFalsa())
        self.assertEqual(conexao.conexao_do_link(link)["nome"], "Ana MARIA da Silva")

    def test_sem_pessoa_no_env_usa_o_nome_do_arquivo(self):
        (self.pasta / "ana.env").write_text(f"EMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\nSMTP_SENHA={SENHA_SMTP}\n", encoding="utf-8")
        link = self.rodar(ApiFalsa())
        self.assertEqual(conexao.conexao_do_link(link)["nome"], "Ana")

    def test_nome_invalido_para_antes_de_escrever_a_mensagem(self):
        for ruim in ("x" * 41, "Ana\nMaria", "😀" * 21):
            (self.pasta / "ana-mensagem.txt").unlink(missing_ok=True)
            with self.assertRaises(SystemExit) as c:
                self.rodar(ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL]), nome=ruim)
            self.assertIn("--nome", str(c.exception))
            self.assertFalse((self.pasta / "ana-mensagem.txt").exists())
            self.assertNotIn("PRONTO", novo_banco.ler_pessoa("ana"))
        self.rodar(ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL]), nome="😀" * 20)

    def test_falha_no_login_diz_o_passo_e_o_motivo(self):
        corpo = '{"message":"Your plan does not allow this","code":"entitlement_required"}'
        api = ApiFalsa(falha={"configurar_login": http(400, corpo)})
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        msg = str(c.exception)
        self.assertIn("configurar o login", msg)
        self.assertIn("HTTP 400", msg)
        self.assertIn("entitlement_required", msg)
        self.assertNotIn(TOKEN, msg)
        self.assertNotIn("criar_usuario", [c[0] for c in api.escritas()])
        self.assertFalse((self.pasta / "ana-mensagem.txt").exists())

    def test_falha_no_esquema_corta_o_corpo_longo(self):
        api = ApiFalsa(falha={"aplicar_esquema": http(500, "x" * 900)})
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("aplicar o esquema", str(c.exception))
        self.assertLess(len(str(c.exception)), 300)

    def test_falha_da_api_real_nomeia_o_passo(self):
        def quebra(*a, **k):
            raise http(401, '{"message":"Unauthorized"}')
        with mock.patch.object(novo_banco, "chamar", quebra):
            with self.assertRaises(SystemExit) as c:
                novo_banco.ApiReal(TOKEN).projetos()
        self.assertEqual(str(c.exception), "falhou em listar projetos: HTTP 401. Unauthorized")

    def test_projeto_pausado_e_religado_uma_vez(self):
        pausado = dict(PROJETO, status="INACTIVE")
        api = ApiFalsa(orgs=[ORG], projetos=[pausado], usuarios=[EMAIL], estados=("INACTIVE", "RESTORING", "ACTIVE_HEALTHY"))
        self.rodar(api)
        self.assertEqual([c for c in api.chamadas if c[0] == "restaurar"], [("restaurar", REF)])
        self.assertIn("projeto pausado: religando", self.saida)
        self.assertEqual(novo_banco.ler_pessoa("ana")["PRONTO"], "1")

    def test_projeto_pausando_so_espera(self):
        api = ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL], estados=("PAUSING", "ACTIVE_HEALTHY"))
        self.rodar(api)
        self.assertNotIn("restaurar", [c[0] for c in api.chamadas])

    def test_projeto_morto_para_logo_dizendo_o_estado(self):
        api = ApiFalsa(orgs=[ORG], projetos=[PROJETO], estados=("INIT_FAILED",))
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("INIT_FAILED", str(c.exception))

    def test_rodar_de_novo_nao_duplica_nada(self):
        api = ApiFalsa(orgs=[ORG], projetos=[PROJETO], usuarios=[EMAIL.upper()])
        self.rodar(api)
        self.assertEqual([c[0] for c in api.escritas()], ["aplicar_esquema", "configurar_remetente", "configurar_login", "conferir"])
        self.assertIn("ja existia", self.saida)

    def test_email_fora_da_equipe_nao_bloqueia(self):
        api = ApiFalsa(orgs=[ORG], membros=["outra@exemplo.com"])
        self.rodar(api)
        self.assertIn("criar_usuario", [c[0] for c in api.escritas()])
        self.assertNotIn("membros", [c[0] for c in api.chamadas])
        self.assertNotIn("e-mail na equipe", self.saida)

    def test_remetente_antes_do_login(self):
        api = ApiFalsa()
        self.rodar(api)
        nomes = [c[0] for c in api.chamadas]
        self.assertEqual(nomes.index("configurar_remetente") + 1, nomes.index("configurar_login"))
        self.assertEqual([c for c in api.chamadas if c[0] == "configurar_remetente"], [("configurar_remetente", EMAIL, "qwertyuiopasdfgh")])

    def test_sem_senha_smtp_para_antes_de_tudo(self):
        (self.pasta / "ana.env").write_text(f"PESSOA=ana\nEMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\n", encoding="utf-8")
        api = ApiFalsa()
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("SMTP_SENHA", str(c.exception))
        self.assertIn("senha de app", str(c.exception))
        self.assertEqual(api.chamadas, [])

    def test_senha_smtp_nunca_aparece(self):
        import contextlib
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.rodar(ApiFalsa())
        for saida in (self.saida, err.getvalue()):
            self.assertNotIn(SENHA_SMTP, saida)
            self.assertNotIn(SENHA_SMTP.replace(" ", ""), saida)

    def test_falha_no_remetente_nomeia_o_passo_sem_a_senha(self):
        api = ApiFalsa(falha={"configurar_remetente": http(400, '{"message":"smtp invalido"}')})
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("configurar o remetente", str(c.exception))
        self.assertNotIn(SENHA_SMTP.replace(" ", ""), str(c.exception))
        self.assertNotIn("configurar_login", [x[0] for x in api.chamadas])

    def _sem_senha_propria(self):
        (self.pasta / "ana.env").write_text(f"PESSOA=ana\nEMAIL_APP={EMAIL}\nSUPABASE_ACCESS_TOKEN={TOKEN}\n", encoding="utf-8")

    def test_remetente_comum_quando_a_pessoa_nao_tem_senha(self):
        self._sem_senha_propria()
        (self.pasta / "remetente.txt").write_text("# o Gmail de quem compartilha\nSMTP_USUARIO=remetente@exemplo.com\nSMTP_SENHA=zxcv bnma sdfg hjkl\n", encoding="utf-8")
        api = ApiFalsa()
        self.rodar(api)
        self.assertEqual([c for c in api.chamadas if c[0] == "configurar_remetente"], [("configurar_remetente", "remetente@exemplo.com", "zxcvbnmasdfghjkl")])
        self.assertEqual([c[2] for c in api.chamadas if c[0] == "criar_usuario"], [EMAIL])  # quem entra continua sendo a pessoa
        self.assertNotIn("zxcvbnmasdfghjkl", self.saida)
        self.assertNotIn("zxcv bnma sdfg hjkl", self.saida)

    def test_senha_da_pessoa_vence_o_remetente_comum(self):
        (self.pasta / "remetente.txt").write_text("SMTP_USUARIO=remetente@exemplo.com\nSMTP_SENHA=zxcvbnmasdfghjkl\n", encoding="utf-8")
        api = ApiFalsa()
        self.rodar(api)
        self.assertEqual([c for c in api.chamadas if c[0] == "configurar_remetente"], [("configurar_remetente", EMAIL, "qwertyuiopasdfgh")])

    def test_remetente_comum_sem_usuario_para_antes_de_tudo(self):
        self._sem_senha_propria()
        (self.pasta / "remetente.txt").write_text("SMTP_SENHA=zxcvbnmasdfghjkl\n", encoding="utf-8")
        api = ApiFalsa()
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("SMTP_USUARIO", str(c.exception))
        self.assertNotIn("zxcvbnmasdfghjkl", str(c.exception))
        self.assertEqual(api.chamadas, [])

    def test_sem_senha_nenhuma_explica_os_dois_jeitos(self):
        self._sem_senha_propria()
        api = ApiFalsa()
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertIn("SMTP_SENHA", str(c.exception))
        self.assertIn("remetente.txt", str(c.exception))
        self.assertEqual(api.chamadas, [])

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
        self.assertNotIn("SUPABASE_REF", novo_banco.ler_pessoa("ana"))

    def test_conferir_falhou_sai_com_erro(self):
        api = ApiFalsa(conferiu=False)
        with self.assertRaises(SystemExit) as c:
            self.rodar(api)
        self.assertEqual(c.exception.code, 1)
        self.assertFalse((self.pasta / "ana-mensagem.txt").exists())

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
        (self.pasta / "ana.env").write_text("PESSOA=ana\n", encoding="utf-8")
        with self.assertRaises(SystemExit) as c:
            self.rodar(ApiFalsa())
        self.assertIn("SUPABASE_ACCESS_TOKEN", str(c.exception))
        self.assertIn("EMAIL_APP", str(c.exception))

    def test_nome_de_pessoa_nao_sai_da_pasta(self):
        with self.assertRaises(SystemExit):
            novo_banco.montar("../x", api=ApiFalsa())


class TestPessoa(Base):
    def test_gravar_pessoa_preserva_linhas(self):
        novo_banco.gravar_pessoa("ana", {"SUPABASE_REF": REF, "EMAIL_APP": "nova@exemplo.com"})
        texto = (self.pasta / "ana.env").read_text(encoding="utf-8")
        self.assertIn(f"SUPABASE_ACCESS_TOKEN={TOKEN}", texto)
        self.assertIn("# nota", texto)
        self.assertEqual(texto.count("EMAIL_APP="), 1)
        env = novo_banco.ler_pessoa("ana")
        self.assertEqual((env["EMAIL_APP"], env["SUPABASE_REF"], env["PESSOA"]), ("nova@exemplo.com", REF, "ana"))

    def test_mensagem_tem_o_link_e_o_nome(self):
        m = novo_banco.mensagem("Ana", "https://exemplo/#conectar=xyz")
        self.assertTrue(m.startswith("Oi, Ana! Seu Plano de Voo está pronto.\n\nNo computador:"))
        self.assertIn("\nhttps://exemplo/#conectar=xyz\n", m)
        self.assertIn("Cole este mesmo link e toque em \"Conectar\".", m)
        self.assertTrue(m.rstrip().endswith("me avise que eu religo."))


HOJE = (
    "Oi, Ana! Seu Plano de Voo est\u00e1 pronto.\n\n"
    "No computador: abra este link e entre com o seu e-mail (chega um c\u00f3digo de 6 n\u00fameros):\nLINK\n\n"
    "No celular (Android):\n"
    "1. Instale o app pelo arquivo que vou te mandar (o celular pede para permitir \"instalar apps desta fonte\").\n"
    "2. Abra o app e toque em \"Usar outro banco\".\n"
    "3. Cole este mesmo link e toque em \"Conectar\".\n"
    "4. Entre com o seu e-mail e o c\u00f3digo.\n\n"
    "Entre primeiro no celular e s\u00f3 depois no computador: o c\u00f3digo por e-mail tem limite por hora.\n\n"
    "Seus dados ficam num banco s\u00f3 seu, no Supabase. Eu tenho acesso de administrador a ele para instalar as atualiza\u00e7\u00f5es.\n"
    "Se um dia aparecer \"banco pausado\", \u00e9 porque ficou uma semana sem uso: me avise que eu religo.\n"
)
DITADO = "https://exemplo.invalid/Instalar-Ditado.exe"


class TestMensagemDitado(Base):
    def test_mensagem_sem_ditado_igual(self):
        self.assertEqual(novo_banco.mensagem("Ana", "LINK"), HOJE)

    def test_mensagem_com_ditado(self):
        m = novo_banco.mensagem("Ana", "LINK", DITADO)
        self.assertIn(f"1. Baixe o instalador: {DITADO}\n"
                      "   Se o navegador avisar que o arquivo n\u00e3o \u00e9 baixado com frequ\u00eancia, escolha \"Manter\".\n"
                      "2. Abra o arquivo", m)
        self.assertIn("Executar assim mesmo", m)
        self.assertIn("e no Ditado: o c\u00f3digo por e-mail tem limite por hora.", m)
        self.assertLess(m.index("No computador, para ditar por voz"), m.index("Entre primeiro no celular"))
        self.assertIn("4. Escolha um nome de chamada", m)

    def _pessoa_pronta(self, **extra):
        novo_banco.gravar_pessoa("ana", {"SUPABASE_REF": REF, "SUPABASE_URL": f"https://{REF}.supabase.co", "SUPABASE_ANON": ANON, "PRONTO": "1", **extra})

    def test_so_mensagem_nao_chama_api(self):
        self._pessoa_pronta()
        antes = (self.pasta / "ana.env").read_text(encoding="utf-8")
        with mock.patch.object(novo_banco.urllib.request, "urlopen") as abrir, mock.patch.object(novo_banco, "chamar") as chamar:
            novo_banco.so_mensagem("ana", DITADO)
        abrir.assert_not_called()
        chamar.assert_not_called()
        texto = (self.pasta / "ana-mensagem.txt").read_text(encoding="utf-8")
        self.assertIn(DITADO, texto)
        self.assertIn(conexao.link_de_conexao(REF, ANON, "Ana"), texto)
        self.assertEqual((self.pasta / "ana.env").read_text(encoding="utf-8"), antes)

    def test_so_mensagem_usa_o_nome_dado(self):
        self._pessoa_pronta()
        novo_banco.so_mensagem("ana", DITADO, nome="Aninha")
        self.assertIn("Oi, Aninha!", (self.pasta / "ana-mensagem.txt").read_text(encoding="utf-8"))

    def test_so_mensagem_sem_valores_ou_sem_pronto_para_sem_escrever(self):
        novo_banco.gravar_pessoa("ana", {"PRONTO": "1"})  # falta URL/ANON
        with self.assertRaises(SystemExit):
            novo_banco.so_mensagem("ana", DITADO)
        self._pessoa_pronta()
        novo_banco.gravar_pessoa("ana", {"PRONTO": "0"})
        with self.assertRaises(SystemExit):
            novo_banco.so_mensagem("ana", DITADO)
        self.assertFalse((self.pasta / "ana-mensagem.txt").exists())

    def test_ditado_sem_so_mensagem_e_erro(self):
        with mock.patch.object(sys, "argv", ["novo_banco.py", "ana", "--ditado", DITADO]), redirect_stdout(io.StringIO()), mock.patch("sys.stderr", io.StringIO()):
            with self.assertRaises(SystemExit) as e:
                novo_banco.main()
        self.assertEqual(e.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
