-- Prova da tabela pagamentos (so o dono). Roda DENTRO de uma transacao que sempre se desfaz
-- (testar_juncao.py): no fim, "TUDO_OK" e um erro de proposito.
-- Ana e Bia sao duas pessoas de mentira, criadas aqui so com o id (nenhum usuario de verdade e lido) e
-- desfeitas junto com o resto. O estranho nem existe. Nenhuma mensagem leva id: o repositorio e publico
-- e o teste imprime o erro.
do $$
declare
  ana uuid := gen_random_uuid();
  bia uuid := gen_random_uuid();
  estranho uuid := gen_random_uuid();
  n int;
  t text;
  erro text;
begin
  insert into auth.users (id) values (ana), (bia);
  get diagnostics n = row_count;
  assert n = 2, 'pessoas de mentira: ' || n;

  -- antes de trocar de papel: o catalogo
  select count(*) into n from pg_class c
   where c.oid = 'public.pagamentos'::regclass and c.relrowsecurity;
  assert n = 1, 'rls ligado';
  select count(*) into n from pg_publication_tables
   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pagamentos';
  assert n = 1, 'na publicacao';
  select count(*) into n from pg_class c
   where c.oid = 'public.pagamentos'::regclass and c.relreplident = 'f';
  assert n = 1, 'replica full';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ana, 'role', 'authenticated')::text, true);

  -- o dono vem do padrao da coluna (auth.uid())
  insert into public.pagamentos (id, dados, mudado) values ('teste-p1', '{"para":"Aluguel","valor":100}', now());
  select count(*) into n from public.pagamentos p where p.id = 'teste-p1' and p.dono = ana and p.dados ->> 'para' = 'Aluguel';
  assert n = 1, 'ana grava e le: ' || n;

  perform set_config('request.jwt.claims', json_build_object('sub', bia, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pagamentos where id = 'teste-p1';
  assert n = 0, 'bia nao le a da ana: ' || n;
  update public.pagamentos set dados = '{"para":"Outro"}', mudado = now() + interval '1 minute' where id = 'teste-p1';
  get diagnostics n = row_count;
  assert n = 0, 'bia nao muda a da ana: ' || n;
  delete from public.pagamentos where id = 'teste-p1';
  get diagnostics n = row_count;
  assert n = 0, 'bia nao apaga a da ana: ' || n;
  begin
    insert into public.pagamentos (id, dono, dados) values ('teste-p2', ana, '{"para":"Invasor"}');
    erro := 'sem erro';
  exception when insufficient_privilege then
    erro := sqlstate;
  end;
  assert erro = '42501', 'bia nao grava como ana: ' || erro;

  insert into public.pagamentos (id, dados) values ('teste-p3', '{"para":"Luz"}');
  perform set_config('request.jwt.claims', json_build_object('sub', ana, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pagamentos where id = 'teste-p3';
  assert n = 0, 'ana nao ve a da bia: ' || n;
  select dados ->> 'para' into t from public.pagamentos where id = 'teste-p1';
  assert t = 'Aluguel', 'bia nao muda a da ana, conferido pela dona: ' || coalesce(t, 'sumiu');

  perform set_config('request.jwt.claims', json_build_object('sub', estranho, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pagamentos where id like 'teste-%';
  assert n = 0, 'estranho nao le: ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub', ana, 'role', 'authenticated')::text, true);

  update public.pagamentos set dados = '{"para":"Velho"}', mudado = now() - interval '1 day' where id = 'teste-p1';
  select dados ->> 'para' into t from public.pagamentos where id = 'teste-p1';
  assert t = 'Aluguel', 'gravacao velha nao passa por cima: ' || t;

  select count(*) into n from public.historico h
   where h.tabela = 'pagamentos' and h.alvo = 'teste-p1' and h.acao = 'criou' and h.titulo = 'Aluguel';
  assert n = 1, 'historico com o para: ' || n;

  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.pagamentos;
    erro := 'sem erro';
  exception when insufficient_privilege then
    erro := sqlstate;
  end;
  assert erro = '42501', 'anon sem acesso: ' || erro;

  raise exception 'TUDO_OK';
end $$;
