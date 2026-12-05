-- Prova da juncao de edicoes e respostas. Roda DENTRO de uma transacao que sempre se desfaz
-- (testar_juncao.py): no fim, "TUDO_OK" e um erro de proposito.
do $$
declare
  d uuid;
  v jsonb;
  n int;
  caso text;
  passo jsonb;
  orig jsonb;
  base jsonb := '{"titulo":"original","lista":"proximas","quando":"2026-12-01T10:00","feitoEm":null,"mudado":1000}';
begin
  select id into d from auth.users order by created_at limit 1;
  assert d is not null, 'precisa de um usuario';
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  foreach caso in array array['feito_aplica', 'texto_velho', 'mais_antigo', 'marca_nova', 'reabrir', 'outra_hora',
                              'vence_adiados', 'data_a_mao', 'antigo_mantem', 'antigo_muda', 'antigo_atrasado', 'reenvio', 'visto'] loop
    insert into public.itens (id, dono, lista, dados, mudado, formato)
    values ('teste-' || caso, d, 'proximas', base, to_timestamp(1), 2);
  end loop;
  select count(*) into n from public.itens where id like 'teste-%' and formato <> 1;
  assert n = 0, 'formato_sempre_1 depois de criar';

  -- feito_aplica
  insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
  values ('teste-r1', d, 'teste-feito_aplica', '2026-12-01T10:00', 'feito', true, 2000);
  select dados into v from public.itens where id = 'teste-feito_aplica';
  assert (v ->> 'feitoEm')::bigint = 2000 and (v ->> 'mudado')::bigint = 1000 and v ->> 'titulo' = 'original', 'feito_aplica: ' || v;
  select extract(epoch from mudado)::int into n from public.itens where id = 'teste-feito_aplica';
  assert n = 1, 'feito_aplica: mudado da linha';

  -- texto_velho_nao_desfaz: a ficha velha (com a hora antiga) traz so o texto
  insert into public.respostas (id, dono, item, quando, resposta, ate, aplicar, em)
  values ('teste-r2', d, 'teste-texto_velho', '2026-12-01T10:00', 'adiado', '2026-12-01T10:14', true, 2000);
  insert into public.itens as i (id, dono, lista, dados, mudado, formato)
  values ('teste-texto_velho', d, 'proximas', base || '{"titulo":"novo","mudado":3000}', to_timestamp(3), 2)
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
    mudado = excluded.mudado, formato = excluded.formato;
  select dados into v from public.itens where id = 'teste-texto_velho';
  assert v ->> 'titulo' = 'novo' and v ->> 'quando' = '2026-12-01T10:14', 'texto_velho_nao_desfaz: ' || v;
  assert (v #>> '{marcas,quando}')::bigint = 2000, 'texto_velho_nao_desfaz, marca: ' || v;

  -- texto_mais_antigo_nao_entra
  insert into public.itens as i (id, dono, lista, dados, mudado, formato)
  values ('teste-mais_antigo', d, 'lixo', base || '{"titulo":"velho","lista":"lixo","mudado":500}', to_timestamp(0.5), 2)
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
    mudado = excluded.mudado, formato = excluded.formato;
  select dados || jsonb_build_object('coluna', lista) into v from public.itens where id = 'teste-mais_antigo';
  assert v ->> 'titulo' = 'original' and v ->> 'coluna' = 'proximas' and v ->> 'lista' = 'proximas', 'texto_mais_antigo_nao_entra: ' || v;

  -- marca_nova_com_texto_velho
  insert into public.itens as i (id, dono, lista, dados, mudado, formato)
  values ('teste-marca_nova', d, 'proximas',
          base || '{"titulo":"velho","quando":"2026-12-01T12:00","mudado":500,"marcas":{"quando":2500,"quandoMao":2500}}', to_timestamp(0.5), 2)
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
    mudado = excluded.mudado, formato = excluded.formato;
  select dados into v from public.itens where id = 'teste-marca_nova';
  assert v ->> 'titulo' = 'original' and v ->> 'quando' = '2026-12-01T12:00', 'marca_nova_com_texto_velho: ' || v;

  -- reabrir_ganha_de_feito_atrasado
  update public.itens set dados = base || '{"mudado":5000,"marcas":{"feito":5000}}', mudado = to_timestamp(5), formato = 2
  where id = 'teste-reabrir';
  insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
  values ('teste-r3', d, 'teste-reabrir', '2026-12-01T10:00', 'feito', true, 3000);
  select dados into v from public.itens where id = 'teste-reabrir';
  assert v ->> 'feitoEm' is null, 'reabrir_ganha_de_feito_atrasado: ' || v;

  -- adiado_em_outra_hora_nao_aplica
  insert into public.respostas (id, dono, item, quando, resposta, ate, aplicar, em)
  values ('teste-r4', d, 'teste-outra_hora', '2026-12-01T09:00', 'adiado', '2026-12-01T09:14', true, 2000);
  select dados into v from public.itens where id = 'teste-outra_hora';
  assert v ->> 'quando' = '2026-12-01T10:00', 'adiado_em_outra_hora_nao_aplica: ' || v;

  -- feito_vence_adiados (dois em sequencia, e o feito mais antigo chega por ultimo)
  insert into public.respostas (id, dono, item, quando, resposta, ate, aplicar, em)
  values ('teste-r5', d, 'teste-vence_adiados', '2026-12-01T10:00', 'adiado', '2026-12-01T10:14', true, 3000);
  insert into public.respostas (id, dono, item, quando, resposta, ate, aplicar, em)
  values ('teste-r6', d, 'teste-vence_adiados', '2026-12-01T10:14', 'adiado', '2026-12-01T10:30', true, 4000);
  select dados into v from public.itens where id = 'teste-vence_adiados';
  assert v ->> 'quando' = '2026-12-01T10:30', 'dois adiados em sequencia: ' || v;
  insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
  values ('teste-r7', d, 'teste-vence_adiados', '2026-12-01T10:00', 'feito', true, 2000);
  select dados into v from public.itens where id = 'teste-vence_adiados';
  assert (v ->> 'feitoEm')::bigint = 2000, 'feito_vence_adiados: ' || v;

  -- feito_perde_para_data_a_mao
  update public.itens set dados = base || '{"quando":"2026-12-01T18:00","mudado":5000,"marcas":{"quando":5000,"quandoMao":5000}}',
    mudado = to_timestamp(5), formato = 2 where id = 'teste-data_a_mao';
  insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
  values ('teste-r8', d, 'teste-data_a_mao', '2026-12-01T10:00', 'feito', true, 2000);
  select dados into v from public.itens where id = 'teste-data_a_mao';
  assert v ->> 'feitoEm' is null and v ->> 'quando' = '2026-12-01T18:00', 'feito_perde_para_data_a_mao: ' || v;

  -- app_antigo_mantem_data (nao manda a coluna formato nem as marcas)
  insert into public.respostas (id, dono, item, quando, resposta, ate, aplicar, em)
  values ('teste-r9', d, 'teste-antigo_mantem', '2026-12-01T10:00', 'adiado', '2026-12-01T10:14', true, 2000);
  insert into public.itens as i (id, dono, lista, dados, mudado)
  values ('teste-antigo_mantem', d, 'proximas', base || '{"titulo":"novo","quando":"2026-12-01T10:14","mudado":3000}', to_timestamp(3))
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados, mudado = excluded.mudado;
  select dados into v from public.itens where id = 'teste-antigo_mantem';
  assert v ->> 'titulo' = 'novo' and v ->> 'quando' = '2026-12-01T10:14' and (v #>> '{marcas,quando}')::bigint = 2000
    and coalesce((v #>> '{marcas,quandoMao}')::bigint, 0) = 0, 'app_antigo_mantem_data: ' || v;

  -- app_antigo_muda_data
  insert into public.itens as i (id, dono, lista, dados, mudado)
  values ('teste-antigo_muda', d, 'proximas', base || '{"quando":"2026-12-01T15:00","mudado":6000}', to_timestamp(6))
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados, mudado = excluded.mudado;
  select dados into v from public.itens where id = 'teste-antigo_muda';
  assert v ->> 'quando' = '2026-12-01T15:00' and (v #>> '{marcas,quando}')::bigint = 6000
    and (v #>> '{marcas,quandoMao}')::bigint = 6000, 'app_antigo_muda_data: ' || v;

  -- app_antigo_atrasado: gravacao antiga do app antigo nao entra em nada (como hoje)
  insert into public.itens as i (id, dono, lista, dados, mudado)
  values ('teste-antigo_atrasado', d, 'proximas', base || '{"titulo":"velho","quando":"2026-12-01T07:00","mudado":500}', to_timestamp(0.5))
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados, mudado = excluded.mudado;
  select dados into v from public.itens where id = 'teste-antigo_atrasado';
  assert v = base, 'app_antigo_atrasado: ' || v;

  -- reenvio_nao_duplica
  for n in 1..2 loop
    insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
    values ('teste-r10', d, 'teste-reenvio', '2026-12-01T10:00', 'feito', true, 2000) on conflict (id) do nothing;
  end loop;
  select count(*) into n from public.respostas where id = 'teste-r10';
  assert n = 1, 'reenvio_nao_duplica';

  -- resposta_antes_da_tarefa, criada pelo app novo e pelo antigo
  insert into public.respostas (id, dono, item, quando, resposta, aplicar, em)
  values ('teste-r11', d, 'teste-depois', '2026-12-01T10:00', 'feito', true, 2000),
         ('teste-r12', d, 'teste-depois_antigo', '2026-12-01T10:00', 'feito', true, 2000);
  insert into public.itens (id, dono, lista, dados, mudado, formato) values ('teste-depois', d, 'proximas', base, to_timestamp(1), 2);
  insert into public.itens (id, dono, lista, dados, mudado) values ('teste-depois_antigo', d, 'proximas', base, to_timestamp(1));
  select count(*) into n from public.itens where id in ('teste-depois', 'teste-depois_antigo') and (dados ->> 'feitoEm')::bigint = 2000;
  assert n = 2, 'resposta_antes_da_tarefa';

  -- visto_nao_mexe
  insert into public.respostas (id, dono, item, quando, resposta, em)
  values ('teste-r13', d, 'teste-visto', '2026-12-01T10:00', 'visto', 2000);
  select dados into v from public.itens where id = 'teste-visto';
  assert v = base, 'visto_nao_mexe: ' || v;

  -- formato_sempre_1
  select count(*) into n from public.itens where id like 'teste-%' and formato <> 1;
  assert n = 0, 'formato_sempre_1';

  -- resposta_nao_se_muda
  begin
    update public.respostas set resposta = 'visto' where id = 'teste-r1';
    assert false, 'resposta_nao_se_muda: aceitou update';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.respostas where id = 'teste-r1';
    assert false, 'resposta_nao_se_muda: aceitou delete';
  exception when insufficient_privilege then null;
  end;

  -- resposta em nome de outra pessoa e recusada
  begin
    insert into public.respostas (id, dono, item, quando, resposta, em)
    values ('teste-r14', gen_random_uuid(), 'teste-visto', '2026-12-01T10:00', 'visto', 2000);
    assert false, 'aceitou resposta de outro dono';
  exception when insufficient_privilege then null;
  end;

  -- tipos: a gravacao mais velha nao sobrescreve a mais nova
  insert into public.tipos_aviso (dono, id, dados, mudado) values (d, 'teste-tipo', '{"nome":"novo"}', to_timestamp(2));
  update public.tipos_aviso set dados = '{"nome":"velho"}', mudado = to_timestamp(1) where id = 'teste-tipo';
  select dados into v from public.tipos_aviso where id = 'teste-tipo';
  assert v ->> 'nome' = 'novo', 'tipo mais velho nao entra';

  -- planos: quem ja decolou (ou pousou) nao volta a rascunho, nem com uma gravacao mais nova
  foreach caso in array array['em_voo', 'pousou'] loop
    insert into public.planos (id, dono, dados, mudado)
    values ('teste-p-' || caso, d, jsonb_build_object('estado', caso, 'destino', 'certo'), to_timestamp(2));
    insert into public.planos as p (id, dono, dados, mudado)
    values ('teste-p-' || caso, d, '{"estado":"rascunho","destino":"errado"}', to_timestamp(3))
    on conflict (id) do update set dono = excluded.dono, dados = excluded.dados, mudado = excluded.mudado;
    select dados into v from public.planos where id = 'teste-p-' || caso;
    assert v ->> 'estado' = caso and v ->> 'destino' = 'certo', 'rascunho_nao_volta: ' || v::text;
  end loop;

  -- rascunho_segue: rascunho muda, decola, pousa e pode voltar para o ar
  insert into public.planos (id, dono, dados, mudado) values ('teste-p-segue', d, '{"estado":"rascunho","destino":"um"}', to_timestamp(1));
  update public.planos set dados = '{"estado":"rascunho","destino":"dois"}', mudado = to_timestamp(2) where id = 'teste-p-segue';
  select dados into v from public.planos where id = 'teste-p-segue';
  assert v ->> 'destino' = 'dois', 'rascunho_segue, rascunho: ' || v::text;
  n := 3;
  foreach caso in array array['em_voo', 'pousou', 'em_voo'] loop
    update public.planos set dados = jsonb_build_object('estado', caso, 'destino', 'dois'), mudado = to_timestamp(n) where id = 'teste-p-segue';
    select dados into v from public.planos where id = 'teste-p-segue';
    assert v ->> 'estado' = caso, 'rascunho_segue, ' || caso || ': ' || v::text;
    n := n + 1;
  end loop;

  -- plano_mais_velho continua recusado
  update public.planos set dados = '{"estado":"pousou"}', mudado = to_timestamp(1) where id = 'teste-p-segue';
  select dados into v from public.planos where id = 'teste-p-segue';
  assert v ->> 'estado' = 'em_voo', 'plano_mais_velho: ' || v::text;

  -- a exclusao de um plano precisa chegar aos outros aparelhos
  select count(*) into n from pg_class where oid = 'public.planos'::regclass and relreplident = 'f';
  assert n = 1, 'replica_planos';

  -- passo_vira_tarefa: a lista muda dos dois lados, e a marca da data nunca volta
  insert into public.itens (id, dono, lista, dados, mudado, formato)
  values ('teste-passo', d, 'passo', '{"titulo":"t","lista":"passo","quando":null,"feitoEm":null,"mudado":1000}', to_timestamp(1), 2);
  foreach passo in array array[
    '{"lista":"proximas","quando":"2026-12-01T10:00","mudado":2000,"marcas":{"quando":2000,"feito":0,"quandoMao":2000}}'::jsonb,
    '{"lista":"origem","quando":"2026-12-01T10:00","mudado":3000,"marcas":{"quando":2000,"feito":0,"quandoMao":2000}}'::jsonb] loop
    insert into public.itens as i (id, dono, lista, dados, mudado, formato)
    values ('teste-passo', d, passo ->> 'lista', '{"titulo":"t","feitoEm":null}'::jsonb || passo, to_timestamp((passo ->> 'mudado')::bigint / 1000), 2)
    on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
      mudado = excluded.mudado, formato = excluded.formato;
    select lista, dados into caso, v from public.itens where id = 'teste-passo';
    assert caso = passo ->> 'lista' and v ->> 'lista' = caso, 'passo_vira_tarefa, lista: ' || caso || ' ' || v::text;
    assert (v #>> '{marcas,quando}')::bigint = 2000 and v ->> 'quando' = '2026-12-01T10:00', 'passo_vira_tarefa, marca: ' || v::text;
  end loop;

  -- passo_atrasado: a gravacao antiga nao esconde a tarefa de novo
  insert into public.itens as i (id, dono, lista, dados, mudado, formato)
  values ('teste-atrasado', d, 'proximas', '{"titulo":"t","lista":"proximas","quando":null,"feitoEm":null,"mudado":2000}', to_timestamp(2), 2);
  insert into public.itens as i (id, dono, lista, dados, mudado, formato)
  values ('teste-atrasado', d, 'passo', '{"titulo":"t","lista":"passo","quando":null,"feitoEm":null,"mudado":1000}', to_timestamp(1), 2)
  on conflict (id) do update set dono = excluded.dono, lista = excluded.lista, dados = excluded.dados,
    mudado = excluded.mudado, formato = excluded.formato;
  select lista, dados into caso, v from public.itens where id = 'teste-atrasado';
  assert caso = 'proximas' and v ->> 'lista' = 'proximas', 'passo_atrasado: ' || caso || ' ' || v::text;

  -- cfg: a configuracao se junta chave por chave (juntar_cfg)
  select dados into orig from public.config where dono = d;
  if orig is null then
    insert into public.config (dono, dados) values (d, '{"revisao":{"ultima":1}}');
    orig := '{"revisao":{"ultima":1}}'::jsonb;
  end if;
  -- cfg_parcial: so a chave nova chega, o resto fica
  insert into public.config (dono, dados) values (d, '{"teste-a":1}')
  on conflict (dono) do update set dados = excluded.dados;
  select dados into v from public.config where dono = d;
  assert v = orig || '{"teste-a":1}'::jsonb, 'cfg_parcial: ' || v::text;
  -- cfg_apaga: null apaga a chave de verdade (fica null), as outras ficam
  insert into public.config (dono, dados) values (d, '{"teste-a":null}')
  on conflict (dono) do update set dados = excluded.dados;
  select dados into v from public.config where dono = d;
  assert v -> 'teste-a' = 'null'::jsonb and v - 'teste-a' = orig, 'cfg_apaga: ' || v::text;
  -- cfg_chaves_independentes: duas gravacoes em chaves diferentes ficam as duas
  insert into public.config (dono, dados) values (d, '{"rota.teste":{"nome":"X"}}')
  on conflict (dono) do update set dados = excluded.dados;
  insert into public.config (dono, dados) values (d, '{"grade.1":[]}')
  on conflict (dono) do update set dados = excluded.dados;
  select dados into v from public.config where dono = d;
  assert v ? 'rota.teste' and v ? 'grade.1', 'cfg_chaves_independentes: ' || v::text;
  -- cfg_cheia_antiga: o aparelho velho manda a copia inteira, sem as chaves novas; elas ficam
  insert into public.config (dono, dados) values (d, orig)
  on conflict (dono) do update set dados = excluded.dados;
  select dados into v from public.config where dono = d;
  assert v ? 'rota.teste' and v -> 'rota.teste' = '{"nome":"X"}'::jsonb, 'cfg_cheia_antiga: ' || v::text;

  raise exception 'TUDO_OK';
end $$;
