-- Prova das listas compartilhadas (23/12/2026). Roda DENTRO de uma transacao que sempre se desfaz
-- (testar_juncao.py): no fim, "TUDO_OK" e um erro de proposito.
-- A e B sao os dois primeiros usuarios do banco (A, o dono da lista; B, o convidado); C e um estranho
-- que nem existe. Nenhuma mensagem leva e-mail ou id: o repositorio e publico e o teste imprime o erro.
do $$
declare
  a uuid;
  b uuid;
  c uuid := gen_random_uuid();
  ea text;
  eb text;
  nome_a text;  -- o nome de A em `pessoas` antes do teste (null = ainda sem linha)
  nome_b text;
  n int;
  t text;
  ok boolean;
  erro text;
  r record;
  cols jsonb := '["Falta","No carrinho"]';
  item jsonb := '{"titulo":"Leite","lista":"colecao","colecao":"teste-l1","mudado":1000}';
begin
  select u.id, u.email into a, ea from auth.users u order by u.created_at limit 1;
  select u.id, u.email into b, eb from auth.users u order by u.created_at offset 1 limit 1;
  assert a is not null and b is not null, 'precisa de dois usuarios';
  assert coalesce(ea, '') <> '' and coalesce(eb, '') <> '', 'os dois usuarios precisam de e-mail';
  select p.nome into nome_a from public.pessoas p where p.id = a;
  select p.nome into nome_b from public.pessoas p where p.id = b;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- convite_recusa_umdia
  begin
    perform public.convidar('umdia', eb, 'Um dia', 'lista', null);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'A lista Um dia não se compartilha.', 'convite_recusa_umdia: ' || erro;

  -- convite_recusa_proprio (maiusculas e espacos nao enganam)
  begin
    perform public.convidar('teste-l1', ' ' || upper(ea) || ' ', 'Compras', 'tick', null);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Esse e-mail é o seu.', 'convite_recusa_proprio: ' || erro;

  -- convite_recusa_desconhecido
  begin
    perform public.convidar('teste-l1', 'ninguem@exemplo.com', 'Compras', 'tick', null);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Não achei ninguém com esse e-mail no Plano de Voo.', 'convite_recusa_desconhecido: ' || erro;

  -- convite_recusa_lista_sem_config
  begin
    perform public.convidar('teste-l9', eb, 'Sem config', 'tick', null);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Essa lista ainda não chegou ao banco. Tente de novo em instantes.', 'convite_recusa_lista_sem_config: ' || erro;

  -- convite_cria: o e-mail com maiusculas e espacos acha a pessoa
  insert into public.config (dono, dados) values (a, '{"lista.teste-l1":{"nome":"Compras"}}')
  on conflict (dono) do update set dados = excluded.dados;  -- juntar_cfg junta: as outras chaves ficam
  perform public.convidar('teste-l1', '  ' || upper(eb) || ' ', ' Compras ', 'tick', null);
  select count(*) into n from public.compartilhamentos x
   where x.dono = a and x.lista = 'teste-l1' and x.convidado = b and x.estado = 'convite'
     and x.nome_lista = 'Compras' and x.ver = 'tick' and x.id = a::text || ':teste-l1:' || b::text;
  assert n = 1, 'convite_cria: ' || n;
  select count(*) into n from public.pessoas p
   where (p.id = a and p.nome = coalesce(nome_a, left(split_part(ea, '@', 1), 40)))
      or (p.id = b and p.nome = coalesce(nome_b, left(split_part(eb, '@', 1), 40)));
  assert n = 2, 'convite_cria, pessoas: ' || n;

  -- convidado_nao_ve_antes: convite em aberto ainda nao abre a lista
  insert into public.itens (id, dono, lista, dados) values ('teste-i1', a, 'colecao', item);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.itens where id = 'teste-i1';
  assert n = 0, 'convidado_nao_ve_antes: ' || n;

  -- aceitar
  perform public.responder_convite(a, 'teste-l1', true);
  select x.estado into t from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert t = 'aceito', 'aceitar: ' || coalesce(t, 'null');
  select count(*) into n from public.itens where id = 'teste-i1';
  assert n = 1, 'aceitar, ve o item: ' || n;

  -- convidado_nao_ve_o_resto: tarefa e linha de origem dentro da lista, item de outra lista, plano,
  -- config, registro e processos de A continuam so de A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.itens (id, dono, lista, dados) values
    ('teste-t1', a, 'proximas', '{"titulo":"Tarefa","lista":"proximas","colecao":"teste-l1"}'),
    ('teste-x1', a, 'origem', '{"titulo":"Origem","lista":"origem","colecao":"teste-l1"}'),
    ('teste-o1', a, 'colecao', '{"titulo":"Outra","lista":"colecao","colecao":"teste-l2"}');
  insert into public.planos (id, dono, dados) values ('teste-p1', a, '{"destino":"Plano","colecao":"teste-l1"}');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  foreach t in array array['teste-t1', 'teste-x1', 'teste-o1'] loop
    select count(*) into n from public.itens where id = t;
    assert n = 0, 'convidado_nao_ve_o_resto, ' || t || ': ' || n;
  end loop;
  select count(*) into n from public.planos where id = 'teste-p1';
  assert n = 0, 'convidado_nao_ve_o_resto, plano: ' || n;
  select count(*) into n from public.config where dono = a;
  assert n = 0, 'convidado_nao_ve_o_resto, config: ' || n;
  select count(*) into n from public.historico where dono = a;
  assert n = 0, 'convidado_nao_ve_o_resto, historico: ' || n;
  select count(*) into n from public.processos where dono = a;
  assert n = 0, 'convidado_nao_ve_o_resto, processos: ' || n;

  -- convidado_cria_na_linha_do_dono: como o app, com o dono da lista e formato 2; formato 1 no fim
  -- prova que o arrumar_item_novo (que roda como B) passou pela RLS
  insert into public.itens (id, dono, lista, dados, formato)
  values ('teste-i2', a, 'colecao', item || '{"titulo":"Pão"}', 2);
  select i.dono, i.formato into r from public.itens i where i.id = 'teste-i2';
  assert r.dono = a and r.formato = 1,
    'convidado_cria_na_linha_do_dono: formato ' || coalesce(r.formato::text, 'null') || case when r.dono = a then '' else ', dono errado' end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.itens where id = 'teste-i2';
  assert n = 1, 'convidado_cria_na_linha_do_dono, A ve: ' || n;

  -- dono_errado_vai_para_o_dono: sem `dono`, o padrao e B; o banco poe na linha do dono da lista
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.itens (id, lista, dados) values ('teste-i3', 'colecao', item || '{"titulo":"Café"}');
  select i.dono = a into ok from public.itens i where i.id = 'teste-i3';
  assert ok, 'dono_errado_vai_para_o_dono: ' || coalesce(ok::text, 'null');

  -- id_repetido_fica_com_o_convidado: B tem lista propria com o mesmo id da lista de A; vale a dele,
  -- e o item novo sem `dono` fica com B. Num bloco que se desfaz no fim (config de B e teste-i4),
  -- para os casos seguintes valerem como antes.
  ok := null;
  begin
    insert into public.config (dono, dados) values (b, '{"lista.teste-l1":{"nome":"Minha"}}')
    on conflict (dono) do update set dados = excluded.dados;  -- juntar_cfg junta: as outras chaves ficam
    insert into public.itens (id, lista, dados) values ('teste-i4', 'colecao', item || '{"titulo":"Meu"}');
    select i.dono = b into ok from public.itens i where i.id = 'teste-i4';
    raise exception 'desfazer';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'desfazer', 'id_repetido_fica_com_o_convidado: ' || erro;
  assert ok, 'id_repetido_fica_com_o_convidado, dono: ' || coalesce(ok::text, 'null');
  select count(*) into n from public.itens where id = 'teste-i4';
  assert n = 0, 'id_repetido_fica_com_o_convidado, desfeito: ' || n;
  select count(*) into n from public.config g where g.dono = b and g.dados ? 'lista.teste-l1';
  assert n = 0, 'id_repetido_fica_com_o_convidado, config desfeita: ' || n;

  -- dono_nunca_muda: o "cria ou atualiza" de B com dono = B (como um app antigo) muda o titulo, nao o dono
  insert into public.itens as i (id, dono, lista, dados, formato)
  values ('teste-i1', b, 'colecao', item || '{"titulo":"Leite integral"}', 2)
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
                                 mudado = excluded.mudado, formato = excluded.formato;
  select i.dono = a and i.dados ->> 'titulo' = 'Leite integral' into ok from public.itens i where i.id = 'teste-i1';
  assert ok, 'dono_nunca_muda: ' || coalesce(ok::text, 'null');
  update public.itens set dono = b where id = 'teste-i1';
  select i.dono = a into ok from public.itens i where i.id = 'teste-i1';
  assert ok, 'dono_nunca_muda, update: ' || coalesce(ok::text, 'null');

  -- convidado_nao_tira_da_lista
  begin
    update public.itens set lista = 'proximas', dados = dados || '{"lista":"proximas"}' where id = 'teste-i1';
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'convidado_nao_tira_da_lista: ' || erro;
  -- nem cria, na conta do dono, linha que nao e item comum da lista compartilhada (ids novos: sem
  -- linha existente, so a regra de criar decide)
  begin
    insert into public.itens (id, dono, lista, dados)
    values ('teste-t2', a, 'proximas', '{"titulo":"Tarefa de B","lista":"proximas","colecao":"teste-l1"}');
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'convidado_nao_tira_da_lista, cria tarefa na conta do dono: ' || erro;
  begin
    insert into public.itens (id, dono, lista, dados)
    values ('teste-o2', a, 'colecao', '{"titulo":"Outra de B","lista":"colecao","colecao":"teste-l2"}');
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'convidado_nao_tira_da_lista, cria em outra lista do dono: ' || erro;
  -- e o estranho nao cria nada na conta de ninguem
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    insert into public.itens (id, dono, lista, dados) values ('teste-i5', a, 'colecao', item || '{"titulo":"Invasor"}');
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'convidado_nao_tira_da_lista, estranho cria na conta do dono: ' || erro;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  -- convidado_lixo_e_volta (sem a marca eraItem, o lixo nao e de item comum: recusado)
  begin
    update public.itens set lista = 'lixo', dados = dados || '{"lista":"lixo"}' where id = 'teste-i1';
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'convidado_lixo_e_volta, lixo sem eraItem: ' || erro;
  begin
    update public.itens set lista = 'lixo', dados = dados || '{"lista":"lixo","eraItem":true}' where id = 'teste-i1';
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'convidado_lixo_e_volta, para o lixo: ' || erro;
  select count(*) into n from public.itens where id = 'teste-i1' and lista = 'lixo';
  assert n = 1, 'convidado_lixo_e_volta, ve no lixo: ' || n;
  begin
    update public.itens set lista = 'colecao', dados = (dados - 'eraItem') || '{"lista":"colecao"}' where id = 'teste-i1';
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'sem erro', 'convidado_lixo_e_volta, de volta: ' || erro;
  select count(*) into n from public.itens where id = 'teste-i1' and lista = 'colecao';
  assert n = 1, 'convidado_lixo_e_volta, ve de volta: ' || n;

  -- convidado_nao_apaga: nenhuma politica de exclusao para ele; zero linhas, sem erro
  delete from public.itens where id = 'teste-i1';
  select count(*) into n from public.itens where id = 'teste-i1';
  assert n = 1, 'convidado_nao_apaga: ' || n;

  -- quem_no_historico: o registro e do dono da linha, e diz quem gravou
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n
    from public.historico h
   where h.tabela = 'itens' and h.alvo = 'teste-i2' and h.acao = 'criou' and h.dono = a and h.quem = b;
  assert n = 1, 'quem_no_historico, criou: ' || n || ' com dono A e quem B';
  update public.itens set dados = dados || '{"titulo":"Pão francês"}' where id = 'teste-i2';
  select h.quem = a into ok
    from public.historico h where h.tabela = 'itens' and h.alvo = 'teste-i2' and h.acao = 'mudou'
   order by h.id desc limit 1;
  assert ok, 'quem_no_historico, mudou: ' || coalesce(ok::text, 'null');

  -- historico_sem_lugar_alheio: a gravacao de B na linha de A diz quem foi e a origem, mas o lugar, o
  -- aparelho e o navegador de B nao entram no registro de A. A, com os mesmos recados, guarda os tres
  -- (prova que os recados chegaram ao gatilho)
  perform set_config('request.headers', '{"x-pv-origem":"app","user-agent":"Mozilla/5.0 (Linux; Android 14)","x-pv-aparelho":"abc12345","x-pv-lugar":"-23.55052,-46.63331,25"}', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  update public.itens set dados = dados || '{"titulo":"Pão de forma"}' where id = 'teste-i2';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select h.quem = b and h.dono = a and h.origem = 'app' and h.lugar is null and h.aparelho is null and h.agente is null
    into ok
    from public.historico h where h.tabela = 'itens' and h.alvo = 'teste-i2' and h.acao = 'mudou'
   order by h.id desc limit 1;
  assert ok, 'historico_sem_lugar_alheio, convidado: ' || coalesce(ok::text, 'null');
  update public.itens set dados = dados || '{"titulo":"Pão integral"}' where id = 'teste-i2';
  select h.quem = a and h.origem = 'app' and h.aparelho = 'abc12345' and h.agente like 'Mozilla%'
         and h.lugar = '{"lat":-23.55052,"lon":-46.63331,"precisao":25}'::jsonb
    into ok
    from public.historico h where h.tabela = 'itens' and h.alvo = 'teste-i2' and h.acao = 'mudou'
   order by h.id desc limit 1;
  assert ok, 'historico_sem_lugar_alheio, dono: ' || coalesce(ok::text, 'null');
  perform set_config('request.headers', '', true);

  -- pessoas_visiveis: B ve A e a si; o estranho nao ve ninguem nem convite nenhum
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pessoas where id in (a, b);
  assert n = 2, 'pessoas_visiveis, B: ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pessoas;
  assert n = 0, 'pessoas_visiveis, estranho em pessoas: ' || n;
  select count(*) into n from public.compartilhamentos;
  assert n = 0, 'pessoas_visiveis, estranho em compartilhamentos: ' || n;

  -- retrato: so o dono muda; o convidado le
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  n := public.retratar_lista('teste-l1', 'Mercado', 'quadro', cols);
  assert n = 1, 'retrato, dono: ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select x.nome_lista = 'Mercado' and x.ver = 'quadro' and x.colunas = cols into ok
    from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert ok, 'retrato, convidado le: ' || coalesce(ok::text, 'null');
  n := public.retratar_lista('teste-l1', 'Outro', 'lista', null);
  assert n = 0, 'retrato, convidado chama: ' || n;
  select x.nome_lista = 'Mercado' and x.ver = 'quadro' and x.colunas = cols into ok
    from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert ok, 'retrato, convidado nao muda: ' || coalesce(ok::text, 'null');

  -- estranho_nao_responde
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.responder_convite(a, 'teste-l1', true);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Esse convite não vale mais.', 'estranho_nao_responde, responder: ' || erro;
  begin
    perform public.sair_do_compartilhamento(a, 'teste-l1', b);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Esse compartilhamento não é seu.', 'estranho_nao_responde, tirar: ' || erro;

  -- sair: B sai; deixa de ver; a gravacao que estava na fila e recusada (com o dono da lista ou com ele)
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.sair_do_compartilhamento(a, 'teste-l1', b);
  select x.estado into t from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert t = 'saiu', 'sair: ' || coalesce(t, 'null');
  select count(*) into n from public.itens where id = 'teste-i1';
  assert n = 0, 'sair, ainda ve: ' || n;
  begin
    insert into public.itens as i (id, dono, lista, dados, formato)
    values ('teste-i1', a, 'colecao', item || '{"titulo":"Leite sem lactose"}', 2)
    on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
                                   mudado = excluded.mudado, formato = excluded.formato;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'sair, gravacao com o dono da lista: ' || erro;
  begin
    insert into public.itens as i (id, dono, lista, dados, formato)
    values ('teste-i1', b, 'colecao', item || '{"titulo":"Leite sem lactose"}', 2)
    on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
                                   mudado = excluded.mudado, formato = excluded.formato;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'sair, gravacao com o proprio id: ' || erro;
  -- quem saiu nao recebe mais o retrato da lista
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  n := public.retratar_lista('teste-l1', 'Feira', 'lista', null);
  assert n = 0, 'sair, retrato para quem saiu: ' || n;
  select x.nome_lista = 'Mercado' and x.ver = 'quadro' and x.colunas = cols into ok
    from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert ok, 'sair, retrato de quem saiu mudou: ' || coalesce(ok::text, 'null');

  -- reconvidar
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.convidar('teste-l1', eb, 'Mercado', 'quadro', cols);
  select x.estado into t from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert t = 'convite', 'reconvidar: ' || coalesce(t, 'null');
  -- o estranho nao aceita o convite em aberto no lugar de B
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.responder_convite(a, 'teste-l1', true);
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'Esse convite não vale mais.', 'reconvidar, estranho responde: ' || erro;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select x.estado into t from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert t = 'convite', 'reconvidar, depois do estranho: ' || coalesce(t, 'null');

  -- recusar
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.responder_convite(a, 'teste-l1', false);
  select x.estado into t from public.compartilhamentos x where x.dono = a and x.lista = 'teste-l1' and x.convidado = b;
  assert t = 'recusado', 'recusar: ' || coalesce(t, 'null');
  select count(*) into n from public.itens where id = 'teste-i1';
  assert n = 0, 'recusar, ainda ve: ' || n;

  -- nome
  perform public.mudar_meu_nome(' Bia ');
  select p.nome into t from public.pessoas p where p.id = b;
  assert t = 'Bia', 'nome: ' || coalesce(t, 'null');
  begin
    perform public.mudar_meu_nome('');
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'O nome tem de 1 a 40 letras.', 'nome, vazio: ' || erro;
  begin
    perform public.mudar_meu_nome(repeat('a', 41));
    erro := 'sem erro';
  exception when others then
    erro := sqlerrm;
  end;
  assert erro = 'O nome tem de 1 a 40 letras.', 'nome, 41 letras: ' || erro;

  -- so_por_funcao: ninguem grava direto em compartilhamentos nem em pessoas
  begin
    update public.compartilhamentos set estado = 'aceito' where dono = a and lista = 'teste-l1' and convidado = b;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'so_por_funcao, convidado aceita direto: ' || erro;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.compartilhamentos (dono, lista, convidado) values (a, 'teste-l3', b);
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'so_por_funcao: ' || erro;
  begin
    update public.pessoas set nome = 'Outro' where id = a;
    erro := 'sem erro';
  exception when others then
    erro := sqlstate;
  end;
  assert erro = '42501', 'so_por_funcao, pessoas: ' || erro;

  -- ao_vivo
  select count(*) into n from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'compartilhamentos';
  assert n = 1, 'ao_vivo: ' || n;

  raise exception 'TUDO_OK';
end $$;
