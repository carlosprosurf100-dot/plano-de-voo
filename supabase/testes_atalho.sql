-- Prova do atalho do iPhone (31/12/2026). Roda DENTRO de uma transacao que sempre se desfaz
-- (testar_juncao.py): no fim, "TUDO_OK" e um erro de proposito.
-- A e B sao os dois primeiros usuarios do banco. As chaves e os itens criados aqui somem no fim com o
-- resto, e as chaves que ja existiam voltam como estavam (testar_juncao.py confere). Para contar como o
-- proprio papel da conexao (sem RLS), o teste volta com set_config('role', 'none').
-- Nenhuma mensagem leva e-mail, id ou chave: o repositorio e publico e o teste imprime o erro.
do $$
declare
  a uuid;
  b uuid;
  ka text;
  kb text;
  ka2 text;
  ruim text;
  na int;  -- itens de A antes do caso, contados pelo papel da conexao
  nb int;
  n int;
  nr int;
  t text;
  erro text;
  e jsonb;
  volta jsonb;
  r record;
  rc record;
  invalida constant text := 'Chave não reconhecida. Gere uma nova em Ajustes, Atalho do iPhone.';
  guardado constant jsonb := jsonb_build_object('message', 'Guardado na caixa de entrada.');
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select u.id into a from auth.users u order by u.created_at limit 1;
  select u.id into b from auth.users u order by u.created_at offset 1 limit 1;
  assert a is not null and b is not null, 'precisa de dois usuarios';

  -- anon_nao_gera: a chave publica, sem login, nao gera chave
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.gerar_chave_entrada();
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'anon_nao_gera: ' || erro;

  -- sem_login: logado mas sem pessoa (auth.uid() vazio), as tres da tela de Ajustes pedem para entrar
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
  foreach t in array array['gerar', 'estado', 'apagar'] loop
    begin
      case t
        when 'gerar' then perform public.gerar_chave_entrada();
        when 'estado' then perform public.estado_chave_entrada();
        else perform public.apagar_chave_entrada();
      end case;
      erro := 'sem erro';
    exception when others then
      erro := sqlerrm;
    end;
    assert erro = 'Entre na sua conta para usar o atalho.', 'sem_login, ' || t || ': ' || erro;
  end loop;

  -- gera_formato: 64 letras de 0-9a-f
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  ka := public.gerar_chave_entrada();
  assert ka ~ '^[0-9a-f]{64}$', 'gera_formato: ' || coalesce(char_length(ka)::text, 'null') || ' letras';

  -- so_o_hash: a tabela guarda o resumo (SHA-256) da chave, nunca a chave
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.chaves_entrada c
   where c.dono = a and c.hash = encode(sha256(convert_to(ka, 'UTF8')), 'hex');
  assert n = 1, 'so_o_hash: ' || n;
  select count(*) into n from public.chaves_entrada c where c.hash = ka or strpos(c::text, ka) > 0;
  assert n = 0, 'so_o_hash, chave crua guardada: ' || n;

  -- tabela_fechada: ninguem le a tabela direto, nem logado nem com a chave publica
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    select count(*) into n from public.chaves_entrada;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'tabela_fechada, logado: ' || erro;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.chaves_entrada;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'tabela_fechada, anon: ' || erro;

  -- estado: criada agora, ainda nao usada; a chave publica nao le o estado
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  e := public.estado_chave_entrada();
  assert jsonb_typeof(e -> 'criada') = 'number' and jsonb_typeof(e -> 'usada') = 'null'
     and e - 'criada' - 'usada' = '{}'::jsonb
     and (e ->> 'criada')::bigint = floor(extract(epoch from now()) * 1000)::bigint,
    'estado: ' || coalesce(e::text, 'null');
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.estado_chave_entrada();
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'estado, anon: ' || erro;

  -- chave_errada_nao_grava: ausente, vazia, curta, de ninguem, ou a de A com a ultima letra trocada: a
  -- mesma resposta, e nada entra na caixa de ninguem
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into na from public.itens where dono = a;
  select count(*) into nb from public.itens where dono = b;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  nr := 0;
  foreach ruim in array array[null, '', 'abc', repeat('0', 64),
                              left(ka, 63) || case when right(ka, 1) = '0' then '1' else '0' end] loop
    nr := nr + 1;
    begin
      perform public.guardar_na_entrada(ruim, 'teste-chave errada');
      erro := 'sem erro';
    exception when others then
      erro := sqlerrm;
    end;
    assert erro = invalida, 'chave_errada_nao_grava, caso ' || nr || ': ' || erro;
  end loop;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens where dono = a;
  assert n = na, 'chave_errada_nao_grava, itens de A: ' || (n - na);
  select count(*) into n from public.itens where dono = b;
  assert n = nb, 'chave_errada_nao_grava, itens de B: ' || (n - nb);
  select count(*) into n from public.itens i where i.dados ->> 'titulo' = 'teste-chave errada';
  assert n = 0, 'chave_errada_nao_grava, em alguma caixa: ' || n;

  -- grava_na_caixa_do_dono: o dono vem da chave; \r\n (de outros apps) separa titulo e nota como \n
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    volta := public.guardar_na_entrada(ka, 'teste-atalho Leite' || chr(13) || chr(10) || 'teste-nota');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro' and volta = guardado,
    'grava_na_caixa_do_dono: ' || erro || ', ' || coalesce(volta::text, 'null');
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens where dono = a;
  assert n = na + 1, 'grava_na_caixa_do_dono, itens de A: ' || (n - na);
  select count(*) into n from public.itens i where i.dados ->> 'titulo' = 'teste-atalho Leite';
  assert n = 1, 'grava_na_caixa_do_dono, linhas: ' || n;
  select i.id, i.dono, i.lista, i.dados into r from public.itens i where i.dados ->> 'titulo' = 'teste-atalho Leite';
  assert r.dono = a, 'grava_na_caixa_do_dono: foi para a caixa de outra pessoa';
  assert r.lista = 'entrada' and r.id like 'atalho-%' and r.dados ->> 'id' = r.id,
    'grava_na_caixa_do_dono, lista e id: ' || r.lista;
  assert r.dados ? 'contextos'
     and r.dados - 'id' - 'criado' - 'mudado' = '{"titulo": "teste-atalho Leite", "nota": "teste-nota", "lista": "entrada",
           "hoje": null, "sapo": false, "contexto": "", "contextos": [], "urgente": false, "importante": false,
           "minutos": null, "dia": null, "quando": null, "quem": "", "plano": null, "escala": null, "fotos": [],
           "anexos": [], "feitoEm": null, "agenda": "", "origem": "atalho"}'::jsonb
     and jsonb_typeof(r.dados -> 'criado') = 'number' and r.dados -> 'criado' = r.dados -> 'mudado'
     and (r.dados ->> 'criado')::bigint = floor(extract(epoch from now()) * 1000)::bigint,
    'grava_na_caixa_do_dono, dados: ' || (r.dados - 'id')::text;

  -- uma_pessoa_nao_escreve_na_caixa_de_outra: cada chave so poe na caixa do proprio dono
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  kb := public.gerar_chave_entrada();
  assert kb ~ '^[0-9a-f]{64}$' and kb <> ka, 'uma_pessoa_nao_escreve_na_caixa_de_outra, chave de B';
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into na from public.itens where dono = a;
  select count(*) into nb from public.itens where dono = b;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada(ka, 'teste-de A');
    perform public.guardar_na_entrada(kb, 'teste-de B');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'uma_pessoa_nao_escreve_na_caixa_de_outra: ' || erro;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens where dono = a;
  assert n = na + 1, 'uma_pessoa_nao_escreve_na_caixa_de_outra, itens de A: ' || (n - na);
  select count(*) into n from public.itens where dono = b;
  assert n = nb + 1, 'uma_pessoa_nao_escreve_na_caixa_de_outra, itens de B: ' || (n - nb);
  select count(*) into n from public.itens i
   where (i.dados ->> 'titulo' = 'teste-de A' and i.dono = a) or (i.dados ->> 'titulo' = 'teste-de B' and i.dono = b);
  assert n = 2, 'uma_pessoa_nao_escreve_na_caixa_de_outra, cada um na sua caixa: ' || n;
  -- A, logada, nao ve o item novo de B (e ve o seu)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.itens i where i.dados ->> 'titulo' = 'teste-de B';
  assert n = 0, 'uma_pessoa_nao_escreve_na_caixa_de_outra, A ve o de B: ' || n;
  select count(*) into n from public.itens i where i.dados ->> 'titulo' = 'teste-de A';
  assert n = 1, 'uma_pessoa_nao_escreve_na_caixa_de_outra, A ve o seu: ' || n;
  -- B, logada, nao chama a funcao do atalho: o atalho nao passa por sessao
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.guardar_na_entrada(kb, 'teste-x');
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'uma_pessoa_nao_escreve_na_caixa_de_outra, logada chama: ' || erro;

  -- chave_com_espacos_e_maiusculas: colada do iPhone com espacos, maiusculas e quebra de linha. Uma
  -- linha so (o Safari manda so o link) vira o titulo, com a nota vazia
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada('  ' || upper(ka) || E'\n', 'teste-maiusculas');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'chave_com_espacos_e_maiusculas: ' || erro;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens i
   where i.dados ->> 'titulo' = 'teste-maiusculas' and i.dados ->> 'nota' = '' and i.dono = a;
  assert n = 1, 'chave_com_espacos_e_maiusculas, na caixa de A: ' || n;

  -- vazio: so espacos, so quebras ou nada
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  nr := 0;
  foreach t in array array['   ', E' \r\n\t ', null] loop
    nr := nr + 1;
    begin
      perform public.guardar_na_entrada(ka, t);
      erro := 'sem erro';
    exception when others then
      erro := sqlerrm;
    end;
    assert erro = 'Nada para guardar: o texto veio vazio.', 'vazio, caso ' || nr || ': ' || erro;
  end loop;

  -- grande_demais (ainda com a chave publica): 20.001 letras nao passam; 20 mil passam, contadas sem os
  -- espacos e quebras das pontas
  begin
    perform public.guardar_na_entrada(ka, 'teste-' || repeat('a', 19995));
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Texto grande demais: o máximo é 20 mil letras.', 'grande_demais, 20001: ' || erro;
  t := '  teste-' || repeat('a', 19994) || E' \n';
  begin
    perform public.guardar_na_entrada(ka, t);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'grande_demais, 20000: ' || erro;

  -- titulo_longo (ainda com a chave publica): primeira linha com mais de 280 letras: titulo = as 280
  -- primeiras, nota = o texto todo
  t := 'teste-' || repeat('b', 294) || E'\nteste-fim';
  begin
    perform public.guardar_na_entrada(ka, t);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'titulo_longo: ' || erro;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens i
   where i.dono = a and i.dados ->> 'nota' = t and i.dados ->> 'titulo' = left(t, 280)
     and char_length(i.dados ->> 'titulo') = 280;
  assert n = 1, 'titulo_longo: ' || n;

  -- limite_do_dia: 200 envios por chave no dia de Sao Paulo; no dia seguinte a conta recomeca
  update public.chaves_entrada set usos = 200, dia = hoje where dono = a;
  get diagnostics n = row_count;
  assert n = 1, 'limite_do_dia, chave de A: ' || n;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada(ka, 'teste-limite');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Limite de 200 envios por dia. Amanhã volta.', 'limite_do_dia: ' || erro;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.itens i where i.dados ->> 'titulo' = 'teste-limite';
  assert n = 0, 'limite_do_dia, gravou mesmo assim: ' || n;
  update public.chaves_entrada set dia = hoje - 1 where dono = a;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada(ka, 'teste-outro dia');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'limite_do_dia, outro dia: ' || erro;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select c.usos, c.dia into rc from public.chaves_entrada c where c.dono = a;
  assert rc.usos = 1 and rc.dia = hoje, 'limite_do_dia, contagem: ' || coalesce(rc.usos::text, 'null');

  -- nova_chave_cancela_a_antiga: gerar outra faz a de antes parar na hora, e a conta do dia recomeca
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  ka2 := public.gerar_chave_entrada();
  assert ka2 ~ '^[0-9a-f]{64}$' and ka2 <> ka, 'nova_chave_cancela_a_antiga, chave nova';
  e := public.estado_chave_entrada();
  assert jsonb_typeof(e -> 'usada') = 'null', 'nova_chave_cancela_a_antiga, estado antes: ' || coalesce(e::text, 'null');
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada(ka, 'teste-chave velha');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = invalida, 'nova_chave_cancela_a_antiga, a velha: ' || erro;
  begin
    perform public.guardar_na_entrada(ka2, 'teste-chave nova');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'nova_chave_cancela_a_antiga, a nova: ' || erro;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  e := public.estado_chave_entrada();
  assert jsonb_typeof(e -> 'usada') = 'number', 'nova_chave_cancela_a_antiga, estado depois: ' || coalesce(e::text, 'null');
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select c.usos into n from public.chaves_entrada c where c.dono = a;
  assert n = 1, 'nova_chave_cancela_a_antiga, contagem: ' || coalesce(n::text, 'null');

  -- apagar: desligar apaga a chave de quem chama; a chave publica nao desliga nada; a de B continua
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.apagar_chave_entrada();
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'apagar, anon: ' || erro;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.apagar_chave_entrada();
  e := public.estado_chave_entrada();
  assert e is null, 'apagar, estado: ' || coalesce(e::text, 'null');
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    perform public.guardar_na_entrada(ka2, 'teste-apagada');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = invalida, 'apagar: ' || erro;
  begin
    perform public.guardar_na_entrada(kb, 'teste-de B depois');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'apagar, a de B continua: ' || erro;

  raise exception 'TUDO_OK';
end $$;
