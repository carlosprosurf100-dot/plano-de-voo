-- Plano de Voo: esquema do banco. Idempotente (pode rodar de novo).
-- Cada linha e de um dono; ninguem le ou grava o que nao e seu (RLS).

create table if not exists public.itens (
  id     text primary key,
  dono   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lista  text not null,
  dados  jsonb not null,
  mudado timestamptz not null default now()
);
create index if not exists itens_dono_lista on public.itens (dono, lista);

create table if not exists public.planos (
  id     text primary key,
  dono   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dados  jsonb not null,
  mudado timestamptz not null default now()
);

create table if not exists public.config (
  dono  uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  dados jsonb not null default '{}'::jsonb
);

alter table public.itens  enable row level security;
alter table public.planos enable row level security;
alter table public.config enable row level security;

do $$
declare t text;
begin
  foreach t in array array['itens', 'planos', 'config'] loop
    execute format('drop policy if exists "so o dono" on public.%I', t);
    execute format('create policy "so o dono" on public.%I for all to authenticated
                    using (dono = auth.uid()) with check (dono = auth.uid())', t);
  end loop;
end $$;

-- a chave publica sem login nao toca nas tabelas
revoke all on public.itens, public.planos, public.config from anon;
grant select, insert, update, delete on public.itens, public.planos, public.config to authenticated;

-- mudancas ao vivo (outro aparelho)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'itens') then
    alter publication supabase_realtime add table public.itens;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'planos') then
    alter publication supabase_realtime add table public.planos;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'config') then
    alter publication supabase_realtime add table public.config;
  end if;
end $$;
alter table public.itens replica identity full;
alter table public.planos replica identity full;  -- como em itens: a exclusao chega ao vivo aos outros aparelhos

-- fotos: bucket privado, cada um so na propria pasta (<id do dono>/arquivo). Ate 50 MB por arquivo
-- (era 20 MB; subiu com os anexos dos processos, 11/12/2026).
insert into storage.buckets (id, name, public, file_size_limit)
values ('fotos', 'fotos', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "fotos do dono: ler" on storage.objects;
drop policy if exists "fotos do dono: gravar" on storage.objects;
drop policy if exists "fotos do dono: mudar" on storage.objects;
drop policy if exists "fotos do dono: apagar" on storage.objects;
create policy "fotos do dono: ler" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos do dono: gravar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos do dono: mudar" on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "fotos do dono: apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- A gravacao mais velha nunca sobrescreve a mais nova (aparelho que volta da falta de internet
-- com uma versao antiga na fila). Achado da revisao de 28/11/2026.
create or replace function public.manter_mais_novo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mudado < old.mudado then
    return null;  -- descarta em silencio: a versao do banco e mais nova
  end if;
  return new;
end $$;
revoke all on function public.manter_mais_novo() from public, anon, authenticated;
-- em itens, quem decide e juntar_item (no fim deste arquivo)
drop trigger if exists manter_mais_novo on public.itens;
drop trigger if exists manter_mais_novo on public.planos;
create trigger manter_mais_novo before update on public.planos for each row execute function public.manter_mais_novo();

-- Plano que ja decolou (ou pousou) nao volta a ser rascunho: um aparelho sem internet pode enviar
-- o rascunho depois que outro decolou (01/12/2026). A recusa e silenciosa: a pagina le o plano de
-- novo depois de enviar um rascunho.
create or replace function public.proteger_plano() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.dados ->> 'estado' = 'rascunho' and (old.dados ->> 'estado') is distinct from 'rascunho' then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.proteger_plano() from public, anon, authenticated;
drop trigger if exists proteger_plano on public.planos;
create trigger proteger_plano before update on public.planos for each row execute function public.proteger_plano();

-- A configuracao se junta chave por chave: a pagina manda so as chaves que mudou, e um aparelho
-- velho que manda a copia inteira nao apaga as chaves novas (rota.*, grade.*). Para apagar uma
-- chave, grave null. (05/12/2026)
create or replace function public.juntar_cfg() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.dados := coalesce(old.dados, '{}'::jsonb) || coalesce(new.dados, '{}'::jsonb);
  return new;
end $$;
revoke all on function public.juntar_cfg() from public, anon, authenticated;
drop trigger if exists juntar_cfg on public.config;
create trigger juntar_cfg before update on public.config for each row execute function public.juntar_cfg();

-- ============================================================================
-- Avisos insistentes (30/11/2026)
-- ============================================================================

-- Tipos de aviso (as "categorias"). Os de fabrica vem do codigo e so viram linha quando mudam.
create table if not exists public.tipos_aviso (
  dono   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id     text not null,
  dados  jsonb not null,
  mudado timestamptz not null default now(),
  primary key (dono, id)
);
drop trigger if exists manter_mais_novo on public.tipos_aviso;
create trigger manter_mais_novo before update on public.tipos_aviso for each row execute function public.manter_mais_novo();

-- Respostas aos lembretes: so se le e se acrescenta. `em` = quando foi dada, em milissegundos.
create table if not exists public.respostas (
  id       text primary key,
  dono     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item     text not null,
  quando   text not null,
  resposta text not null check (resposta in ('feito', 'adiado', 'visto', 'encerrado')),
  ate      text,
  aplicar  boolean not null default false,
  em       bigint not null
);
create index if not exists respostas_lembrete on public.respostas (dono, item, quando);

alter table public.tipos_aviso enable row level security;
alter table public.respostas   enable row level security;
drop policy if exists "so o dono" on public.tipos_aviso;
create policy "so o dono" on public.tipos_aviso for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid());
drop policy if exists "so o dono" on public.respostas;
create policy "so o dono" on public.respostas for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid());
revoke all on public.tipos_aviso, public.respostas from anon, authenticated;
grant select, insert, update on public.tipos_aviso to authenticated;
grant select, insert on public.respostas to authenticated;

do $$
declare t text;
begin
  foreach t in array array['tipos_aviso', 'respostas'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Recado de quem grava: 2 = app/site que manda as marcas; 3 = o proprio banco. Guardado e sempre 1,
-- entao quem nao manda a coluna (app 1.1, Ditado antigo) chega aqui como 1.
alter table public.itens add column if not exists formato smallint not null default 1;

-- Junta a versao gravada (old) com a que chega (new):
--   1. o resto da tarefa (texto, lista...) e da gravacao mais nova;
--   2. `quando` e `feitoEm` sao decididos cada um pela marca (a ultima mudanca DE PROPOSITO);
--      marcas iguais: vale a gravacao mais nova;
--   3. quem nao manda marcas: campo igual herda a marca; campo diferente vale como mudado agora;
--   4. depois, aplica as respostas vindas da notificacao e do botao do PC, sem mexer em `mudado`.
-- A pagina faz os passos 1 e 2 igual (juntarItem, em src/avisos.js).
create or replace function public.juntar_item() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  d jsonb;
  r record;
  nova boolean := new.mudado >= old.mudado;
  ms bigint := round(extract(epoch from new.mudado) * 1000);
  vq bigint := coalesce((old.dados #>> '{marcas,quando}')::bigint, 0);
  vf bigint := coalesce((old.dados #>> '{marcas,feito}')::bigint, 0);
  vm bigint := coalesce((old.dados #>> '{marcas,quandoMao}')::bigint, 0);
  nq bigint;
  nf bigint;
  nm bigint;
  q text;
  f text;
begin
  if new.formato = 1 then
    if not nova then return null; end if;  -- app antigo com gravacao velha: nada entra, como sempre foi
    nq := case when new.dados ->> 'quando' is not distinct from old.dados ->> 'quando' then vq else ms end;
    nm := case when new.dados ->> 'quando' is not distinct from old.dados ->> 'quando' then vm else ms end;
    nf := case when new.dados ->> 'feitoEm' is not distinct from old.dados ->> 'feitoEm' then vf else ms end;
  else
    nq := coalesce((new.dados #>> '{marcas,quando}')::bigint, 0);
    nf := coalesce((new.dados #>> '{marcas,feito}')::bigint, 0);
    nm := coalesce((new.dados #>> '{marcas,quandoMao}')::bigint, 0);
  end if;

  d := case when nova then new.dados else old.dados end;
  q := case when nq > vq or (nq = vq and nova) then new.dados ->> 'quando' else old.dados ->> 'quando' end;
  f := case when nf > vf or (nf = vf and nova) then new.dados ->> 'feitoEm' else old.dados ->> 'feitoEm' end;
  nq := greatest(nq, vq);
  nf := greatest(nf, vf);
  nm := greatest(nm, vm);

  for r in select x.resposta, x.quando, x.ate, x.em from public.respostas x
           where x.dono = new.dono and x.item = new.id and x.aplicar order by x.em, x.id loop
    if r.resposta = 'adiado' and r.ate is not null and f is null and q = r.quando and nq < r.em then
      q := r.ate;
      nq := r.em;
    elsif r.resposta = 'feito' and f is null and nf < r.em and nm < r.em then
      f := r.em::text;
      nf := r.em;
    end if;
  end loop;

  if q is distinct from d ->> 'quando' then
    d := jsonb_set(d, '{quando}', coalesce(to_jsonb(q), 'null'::jsonb));
  end if;
  if f is distinct from d ->> 'feitoEm' then
    d := jsonb_set(d, '{feitoEm}', coalesce(to_jsonb(f::bigint), 'null'::jsonb));
  end if;
  if greatest(nq, nf, nm) > 0 then
    d := jsonb_set(d, '{marcas}', jsonb_build_object('quando', nq, 'feito', nf, 'quandoMao', nm));
  end if;

  new.dados := d;
  if not nova then new.lista := old.lista; end if;
  new.mudado := greatest(new.mudado, old.mudado);
  new.formato := 1;
  if new.dados = old.dados and new.mudado = old.mudado and new.lista = old.lista
     and new.dono = old.dono and old.formato = 1 then
    return null;  -- nada mudou: nem grava nem avisa os aparelhos
  end if;
  return new;
end $$;

-- Na criacao: guarda o formato 1 e aplica resposta que chegou antes da tarefa. Tem de ser DEPOIS:
-- num "cria ou atualiza", o que um gatilho BEFORE INSERT muda vaza para a atualizacao.
create or replace function public.arrumar_item_novo() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.itens set formato = 3 where id = new.id and dono = new.dono;
  return null;
end $$;

-- Resposta nova da notificacao ou do PC: refaz a juncao da tarefa. A marca `pv.via` diz ao registro
-- (anotar_historico) que a mudanca veio da resposta; ela se apaga logo depois, para nao contaminar
-- as outras gravacoes da mesma transacao.
create or replace function public.aplicar_resposta() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform set_config('pv.via', 'aviso:' || new.resposta, true);
  update public.itens set formato = 3 where id = new.item and dono = new.dono;
  perform set_config('pv.via', '', true);
  return null;
end $$;

revoke all on function public.juntar_item(), public.arrumar_item_novo(), public.aplicar_resposta()
  from public, anon, authenticated;
drop trigger if exists juntar_item on public.itens;
create trigger juntar_item before update on public.itens for each row execute function public.juntar_item();
drop trigger if exists arrumar_item_novo on public.itens;
create trigger arrumar_item_novo after insert on public.itens for each row execute function public.arrumar_item_novo();
drop trigger if exists aplicar_resposta on public.respostas;
create trigger aplicar_resposta after insert on public.respostas for each row when (new.aplicar) execute function public.aplicar_resposta();

-- ============================================================================
-- Registro (05/12/2026): o banco anota sozinho cada criacao, mudanca e exclusao
-- ============================================================================

-- O dono so le; quem escreve e so o gatilho anotar_historico. Fora do ao vivo (nao vai aos aparelhos).
create table if not exists public.historico (
  id       bigint generated always as identity primary key,
  dono     uuid not null references auth.users (id) on delete cascade,
  tabela   text not null,
  alvo     text not null,
  acao     text not null check (acao in ('criou', 'mudou', 'apagou')),
  em       timestamptz not null default now(),
  feito_em bigint,
  aparelho text,
  titulo   text,
  campos   jsonb not null default '{}'::jsonb,
  origem   text,
  agente   text,
  via      text,
  lugar    jsonb
);
create index if not exists historico_alvo on public.historico (dono, tabela, alvo, em desc);
create index if not exists historico_em on public.historico (dono, em desc);
-- quem gravou (auth.uid()); null quando nao ha usuario. Difere de `dono` quando o convidado de uma lista
-- compartilhada mexe num item do dono (23/12/2026).
alter table public.historico add column if not exists quem uuid;

alter table public.historico enable row level security;
drop policy if exists "so o dono le" on public.historico;
create policy "so o dono le" on public.historico for select to authenticated using (dono = auth.uid());
revoke all on public.historico from public, anon, authenticated;
grant select on public.historico to authenticated;
revoke all on sequence public.historico_id_seq from public, anon, authenticated;  -- o contador do id tambem

-- Uma linha por gravacao que mudou algo; no config, uma por chave (menos `timer`, o cronometro).
-- Os recados do pedido (request.headers) dizem de onde veio: x-pv-origem, user-agent, x-pv-aparelho
-- e x-pv-lugar ("lat,lon,precisao"); recado ausente ou invalido fica null.
--   campos: criou = [null, valor] de cada chave; apagou = [valor, null]; mudou = so as chaves que
--           mudaram, sem `mudado` e `marcas` (chave ausente vale null; sem mudanca real, sem linha).
--   feito_em: o `mudado` do aparelho, so quando a gravacao dele entrou (criou, ou mudou com `mudado`
--           novo); null na exclusao, no config, na gravacao que perdeu a juncao e no que o banco fez.
--   via: `pv.via`, marcado por aplicar_resposta.
--   quem: auth.uid() de quem gravou (o dono da linha fica em `dono`). Quando quem gravou nao e o
--         dono, lugar, aparelho e agente ficam null: so a origem fica (23/12/2026).
-- Nunca derruba a gravacao: qualquer erro aqui vira aviso e a mudanca entra sem linha.
create or replace function public.anotar_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  h jsonb;
  pos text;
  lat numeric;
  lon numeric;
  onde jsonb;
  pela text;
  dono_linha uuid;
  k text;
  antes jsonb;
  depois jsonb;
  ac text;
  cs jsonb;
  fe bigint;
  nome text;
begin
  begin
    -- os recados num bloco proprio: um cabecalho quebrado perde so o cabecalho
    begin
      h := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
      h := null;
    end;
    dono_linha := coalesce(new.dono, old.dono);
    -- Na linha de outra pessoa (o convidado de uma lista compartilhada), o registro do dono diz quem
    -- gravou e a origem (site ou app), nunca onde a pessoa estava, o aparelho ou o navegador dela.
    if auth.uid() is distinct from dono_linha and jsonb_typeof(h) = 'object' then
      h := h - array['x-pv-lugar', 'x-pv-aparelho', 'user-agent'];
    end if;
    pos := h ->> 'x-pv-lugar';
    begin
      if pos ~ '^-?\d+(\.\d+)?,-?\d+(\.\d+)?,\d+(\.\d+)?$' then
        lat := split_part(pos, ',', 1)::numeric;
        lon := split_part(pos, ',', 2)::numeric;
        if abs(lat) <= 90 and abs(lon) <= 180 then
          onde := jsonb_build_object('lat', lat, 'lon', lon, 'precisao', split_part(pos, ',', 3)::numeric);
        end if;
      end if;
    exception when others then
      onde := null;
    end;
    pela := nullif(current_setting('pv.via', true), '');

    if tg_table_name = 'config' then
      for k in select jsonb_object_keys(coalesce(old.dados, '{}'::jsonb) || coalesce(new.dados, '{}'::jsonb)) loop
        continue when k = 'timer';
        antes := coalesce(old.dados -> k, 'null'::jsonb);
        depois := coalesce(new.dados -> k, 'null'::jsonb);
        continue when antes = depois;
        insert into public.historico (dono, quem, tabela, alvo, acao, aparelho, titulo, campos, origem, agente, via, lugar)
        values (dono_linha, auth.uid(), tg_table_name, k,
                case when antes = 'null'::jsonb then 'criou' when depois = 'null'::jsonb then 'apagou' else 'mudou' end,
                left(h ->> 'x-pv-aparelho', 40),
                case when k like 'rota.%' then left(coalesce(depois ->> 'nome', antes ->> 'nome'), 120) end,
                jsonb_build_object(k, jsonb_build_array(antes, depois)),
                left(h ->> 'x-pv-origem', 40), left(h ->> 'user-agent', 300), pela, onde);
      end loop;
    else
      ac := case tg_op when 'INSERT' then 'criou' when 'DELETE' then 'apagou' else 'mudou' end;
      select coalesce(jsonb_object_agg(c.chave, jsonb_build_array(coalesce(old.dados -> c.chave, 'null'::jsonb),
                                                                  coalesce(new.dados -> c.chave, 'null'::jsonb))), '{}'::jsonb)
        into cs
        from jsonb_object_keys(coalesce(old.dados, '{}'::jsonb) || coalesce(new.dados, '{}'::jsonb)) as c (chave)
       where ac <> 'mudou'
          or (c.chave not in ('mudado', 'marcas')
              and coalesce(old.dados -> c.chave, 'null'::jsonb) <> coalesce(new.dados -> c.chave, 'null'::jsonb));
      if ac <> 'mudou' or cs <> '{}'::jsonb then
        fe := case when jsonb_typeof(new.dados -> 'mudado') = 'number'
                        and (ac = 'criou'
                             or coalesce(new.dados -> 'mudado', 'null'::jsonb) <> coalesce(old.dados -> 'mudado', 'null'::jsonb))
                   then (new.dados ->> 'mudado')::numeric::bigint end;
        nome := case tg_table_name when 'itens' then 'titulo' when 'planos' then 'destino' when 'processos' then 'titulo' when 'pagamentos' then 'para' else 'nome' end;
        insert into public.historico (dono, quem, tabela, alvo, acao, feito_em, aparelho, titulo, campos, origem, agente, via, lugar)
        values (dono_linha, auth.uid(), tg_table_name, coalesce(new.id, old.id), ac, fe, left(h ->> 'x-pv-aparelho', 40),
                left(coalesce(new.dados ->> nome, old.dados ->> nome), 120), cs,
                left(h ->> 'x-pv-origem', 40), left(h ->> 'user-agent', 300), pela, onde);
      end if;
    end if;
  exception when others then
    raise warning 'historico: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.anotar_historico() from public, anon, authenticated;

-- AFTER: anota o que de fato entrou, ja juntado. Em itens, "anotar_historico" vem antes de
-- "arrumar_item_novo" na ordem alfabetica dos gatilhos: a criacao ganha id menor que a mudanca que
-- ele causa (a resposta que chegou antes da tarefa).
drop trigger if exists anotar_historico on public.itens;
create trigger anotar_historico after insert or update or delete on public.itens
  for each row execute function public.anotar_historico();
drop trigger if exists anotar_historico on public.planos;
create trigger anotar_historico after insert or update or delete on public.planos
  for each row execute function public.anotar_historico();
drop trigger if exists anotar_historico on public.tipos_aviso;
create trigger anotar_historico after insert or update or delete on public.tipos_aviso
  for each row execute function public.anotar_historico();
drop trigger if exists anotar_historico on public.config;
create trigger anotar_historico after insert or update on public.config
  for each row execute function public.anotar_historico();

-- ============================================================================
-- Processos (11/12/2026): o que se acompanha ate terminar. Como os planos: cada um e uma linha com
-- os dados inteiros, e vale a gravacao mais nova. Anexos vao para o bucket `fotos`.
-- ============================================================================
create table if not exists public.processos (
  id     text primary key,
  dono   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dados  jsonb not null,
  mudado timestamptz not null default now()
);

alter table public.processos enable row level security;
drop policy if exists "so o dono" on public.processos;
create policy "so o dono" on public.processos for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid());
revoke all on public.processos from anon;
grant select, insert, update, delete on public.processos to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'processos') then
    alter publication supabase_realtime add table public.processos;
  end if;
end $$;
alter table public.processos replica identity full;  -- a exclusao chega ao vivo aos outros aparelhos

drop trigger if exists manter_mais_novo on public.processos;
create trigger manter_mais_novo before update on public.processos for each row execute function public.manter_mais_novo();
drop trigger if exists anotar_historico on public.processos;
create trigger anotar_historico after insert or update or delete on public.processos
  for each row execute function public.anotar_historico();

-- ============================================================================
-- Pagamentos (Financeiro, 30/12/2026): contas a pagar, fora das tarefas. Como os processos: cada um e
-- uma linha com os dados inteiros, so do dono, e vale a gravacao mais nova.
-- ============================================================================
create table if not exists public.pagamentos (
  id     text primary key,
  dono   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dados  jsonb not null,
  mudado timestamptz not null default now()
);

alter table public.pagamentos enable row level security;
drop policy if exists "so o dono" on public.pagamentos;
create policy "so o dono" on public.pagamentos for all to authenticated
  using (dono = auth.uid()) with check (dono = auth.uid());
revoke all on public.pagamentos from anon;
grant select, insert, update, delete on public.pagamentos to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pagamentos') then
    alter publication supabase_realtime add table public.pagamentos;
  end if;
end $$;
alter table public.pagamentos replica identity full;  -- a exclusao chega ao vivo aos outros aparelhos

drop trigger if exists manter_mais_novo on public.pagamentos;
create trigger manter_mais_novo before update on public.pagamentos for each row execute function public.manter_mais_novo();
drop trigger if exists anotar_historico on public.pagamentos;
create trigger anotar_historico after insert or update or delete on public.pagamentos
  for each row execute function public.anotar_historico();

-- ============================================================================
-- Listas compartilhadas (23/12/2026): a lista continua de quem criou. O convidado que aceitou le e
-- grava SO os itens comuns dela (lista "colecao", ou "lixo" com eraItem), sempre na linha do dono.
-- Convite, resposta, saida, retrato e nome so mudam por funcao do banco.
-- ============================================================================

-- O nome que os outros veem (padrao: a parte do e-mail antes do @). Cada um le a sua linha e a de
-- quem divide uma lista com ele; ninguem grava direto (mudar_meu_nome, convidar).
create table if not exists public.pessoas (
  id    uuid primary key references auth.users (id) on delete cascade,
  nome  text not null,
  email text not null
);

-- Um convite por (dono, lista, convidado). nome_lista/ver/colunas sao o retrato da definicao da lista,
-- de onde o convidado monta a lista dele; o dono atualiza com retratar_lista.
create table if not exists public.compartilhamentos (
  id         text generated always as (dono::text || ':' || lista || ':' || convidado::text) stored,
  dono       uuid not null references auth.users (id) on delete cascade,
  lista      text not null,
  convidado  uuid not null references auth.users (id) on delete cascade,
  estado     text not null default 'convite' check (estado in ('convite', 'aceito', 'recusado', 'saiu')),
  nome_lista text not null default '',
  ver        text not null default 'tick' check (ver in ('lista', 'tick', 'quadro', 'arvore')),
  colunas    jsonb,
  criado     timestamptz not null default now(),
  mudado     timestamptz not null default now(),
  primary key (dono, lista, convidado),
  check (dono <> convidado)
);
create index if not exists compartilhamentos_convidado on public.compartilhamentos (convidado, estado);

-- Quem esta logado ve a lista `p_lista` de `p_dono`: e o dono, ou e convidado que aceitou.
-- security definer: a politica de compartilhamentos chama esta funcao, e ela le compartilhamentos sem
-- passar de novo pela politica (senao a politica chamaria a si mesma).
create or replace function public.pv_ve_lista(p_dono uuid, p_lista text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() = p_dono, false)
      or exists (select 1 from public.compartilhamentos c
                  where c.dono = p_dono and c.lista = p_lista and c.convidado = auth.uid() and c.estado = 'aceito');
$$;

-- Item comum de uma lista: o unico tipo de linha que se compartilha. Tarefa, plano, processo e anotacao
-- que estao "dentro" da lista continuam so do dono.
create or replace function public.pv_item_comum(p_lista text, p_dados jsonb) returns boolean
language sql immutable security definer set search_path = '' as $$
  select coalesce(coalesce(p_dados ->> 'colecao', '') <> ''
                  and (p_lista = 'colecao' or (p_lista = 'lixo' and p_dados ->> 'eraItem' = 'true')), false);
$$;

alter table public.pessoas enable row level security;
alter table public.compartilhamentos enable row level security;

-- O dono e o convidado leem a propria linha; quem esta na lista (aceito) ve tambem os outros convidados.
drop policy if exists "quem esta na lista le" on public.compartilhamentos;
create policy "quem esta na lista le" on public.compartilhamentos for select to authenticated
  using (dono = auth.uid() or convidado = auth.uid()
         or (estado in ('convite', 'aceito') and public.pv_ve_lista(dono, lista)));

-- A subconsulta passa pela politica de compartilhamentos: so conta o que a pessoa ja pode ver ali.
drop policy if exists "quem divide uma lista le" on public.pessoas;
create policy "quem divide uma lista le" on public.pessoas for select to authenticated
  using (id = auth.uid()
         or exists (select 1 from public.compartilhamentos c
                     where c.estado in ('convite', 'aceito') and (c.dono = pessoas.id or c.convidado = pessoas.id)));

revoke all on public.pessoas, public.compartilhamentos from public, anon, authenticated;
grant select on public.pessoas, public.compartilhamentos to authenticated;

-- Itens: o convidado aceito le, cria e muda os itens comuns da lista. Nao apaga (nenhuma politica de
-- delete). As politicas se somam (OU) com "so o dono"; o gatilho guardar_dono impede que uma gravacao
-- do convidado leve o item para a conta dele.
drop policy if exists "membro da lista: ler" on public.itens;
drop policy if exists "membro da lista: criar" on public.itens;
drop policy if exists "membro da lista: mudar" on public.itens;
create policy "membro da lista: ler" on public.itens for select to authenticated
  using (dono <> auth.uid() and public.pv_item_comum(lista, dados) and public.pv_ve_lista(dono, dados ->> 'colecao'));
create policy "membro da lista: criar" on public.itens for insert to authenticated
  with check (dono <> auth.uid() and public.pv_item_comum(lista, dados) and public.pv_ve_lista(dono, dados ->> 'colecao'));
create policy "membro da lista: mudar" on public.itens for update to authenticated
  using (dono <> auth.uid() and public.pv_item_comum(lista, dados) and public.pv_ve_lista(dono, dados ->> 'colecao'))
  with check (dono <> auth.uid() and public.pv_item_comum(lista, dados) and public.pv_ve_lista(dono, dados ->> 'colecao'));

-- Guarda do dono. Na mudanca, o dono nunca muda (em silencio). Na criacao, item comum gravado pelo
-- convidado com o proprio id (app antigo, MCP aberto ha horas) vai para a linha do dono da lista.
-- BEFORE: o que muda aqui vale para a RLS (WITH CHECK confere a linha depois dos gatilhos BEFORE) e,
-- num "cria ou atualiza", chega ao `excluded`. O nome vem antes de juntar_item na ordem alfabetica.
create or replace function public.guardar_dono() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  dono_da_lista uuid;
begin
  if tg_op = 'UPDATE' then
    new.dono := old.dono;
    return new;
  end if;
  -- quem tem lista propria com o mesmo id fica com o item: vale a dele (como no app, "vale a minha")
  if eu is not null and new.dono = eu and public.pv_item_comum(new.lista, new.dados)
     and not exists (select 1 from public.config g
                      where g.dono = eu and jsonb_typeof(g.dados -> ('lista.' || (new.dados ->> 'colecao'))) = 'object') then
    select c.dono into dono_da_lista
      from public.compartilhamentos c
     where c.convidado = eu and c.lista = new.dados ->> 'colecao' and c.estado = 'aceito'
     order by c.mudado desc
     limit 1;
    if dono_da_lista is not null then
      new.dono := dono_da_lista;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guardar_dono() from public, anon, authenticated;
drop trigger if exists guardar_dono on public.itens;
create trigger guardar_dono before insert or update on public.itens for each row execute function public.guardar_dono();

-- Convida pelo e-mail (maiusculas e espacos nao contam). Ja convidado: quem recusou ou saiu volta a
-- `convite`; convite em aberto ou aceito so ganha o retrato novo.
create or replace function public.convidar(p_lista text, p_email text, p_nome text, p_ver text, p_colunas jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  meu_email text;
  outro uuid;
  outro_email text;
begin
  if eu is null then
    raise exception 'Entre na sua conta para compartilhar.';
  end if;
  if p_lista = 'umdia' then
    raise exception 'A lista Um dia não se compartilha.';
  end if;
  select u.id, u.email into outro, outro_email
    from auth.users u
   where lower(u.email) = lower(trim(p_email))
   order by u.created_at
   limit 1;
  if outro is null then
    raise exception 'Não achei ninguém com esse e-mail no Plano de Voo.';
  end if;
  if outro = eu then
    raise exception 'Esse e-mail é o seu.';
  end if;
  if not exists (select 1 from public.config g
                  where g.dono = eu and jsonb_typeof(g.dados -> ('lista.' || p_lista)) = 'object') then
    raise exception 'Essa lista ainda não chegou ao banco. Tente de novo em instantes.';
  end if;
  select u.email into meu_email from auth.users u where u.id = eu;
  insert into public.pessoas (id, nome, email)
  values (eu, left(split_part(coalesce(meu_email, ''), '@', 1), 40), coalesce(meu_email, '')),
         (outro, left(split_part(outro_email, '@', 1), 40), outro_email)
  on conflict (id) do nothing;
  insert into public.compartilhamentos as c (dono, lista, convidado, estado, nome_lista, ver, colunas)
  values (eu, p_lista, outro, 'convite', coalesce(left(trim(p_nome), 60), ''), coalesce(p_ver, 'tick'), p_colunas)
  on conflict (dono, lista, convidado) do update
    set estado = case when c.estado in ('recusado', 'saiu') then 'convite' else c.estado end,
        nome_lista = excluded.nome_lista, ver = excluded.ver, colunas = excluded.colunas, mudado = now();
end $$;

-- So o convidado, e so o convite em aberto.
create or replace function public.responder_convite(p_dono uuid, p_lista text, p_aceitar boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.compartilhamentos
     set estado = case when coalesce(p_aceitar, false) then 'aceito' else 'recusado' end, mudado = now()
   where dono = p_dono and lista = p_lista and convidado = auth.uid() and estado = 'convite';
  if not found then
    raise exception 'Esse convite não vale mais.';
  end if;
end $$;

-- O dono tira alguem, ou o convidado sai. Os itens ficam com o dono.
create or replace function public.sair_do_compartilhamento(p_dono uuid, p_lista text, p_convidado uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
begin
  if eu is null or (eu is distinct from p_dono and eu is distinct from p_convidado) then
    raise exception 'Esse compartilhamento não é seu.';
  end if;
  update public.compartilhamentos
     set estado = 'saiu', mudado = now()
   where dono = p_dono and lista = p_lista and convidado = p_convidado and estado in ('convite', 'aceito');
end $$;

-- O dono mudou a lista (nome, formato, colunas): o retrato vai so para quem esta na lista (convite em
-- aberto ou aceito); quem recusou ou saiu nao recebe mais nada dela (convidar refaz o retrato se voltar).
-- Devolve quantas linhas mudou (0 para quem nao e o dono).
create or replace function public.retratar_lista(p_lista text, p_nome text, p_ver text, p_colunas jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  update public.compartilhamentos
     set nome_lista = coalesce(left(trim(p_nome), 60), ''), ver = coalesce(p_ver, 'tick'), colunas = p_colunas, mudado = now()
   where dono = auth.uid() and lista = p_lista and estado in ('convite', 'aceito');
  get diagnostics n = row_count;
  return n;
end $$;

-- O nome que os outros veem. Cria a linha se ainda nao existe.
create or replace function public.mudar_meu_nome(p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  novo text := trim(p_nome);
begin
  if novo is null or char_length(novo) < 1 or char_length(novo) > 40 then
    raise exception 'O nome tem de 1 a 40 letras.';
  end if;
  if eu is null then
    raise exception 'Entre na sua conta para compartilhar.';
  end if;
  insert into public.pessoas (id, nome, email)
  values (eu, novo, coalesce((select u.email from auth.users u where u.id = eu), ''))
  on conflict (id) do update set nome = excluded.nome, email = excluded.email;
end $$;

-- Abertas so a quem esta logado; a chave publica sem login nao chama nenhuma.
revoke all on function public.pv_ve_lista(uuid, text), public.pv_item_comum(text, jsonb),
  public.convidar(text, text, text, text, jsonb), public.responder_convite(uuid, text, boolean),
  public.sair_do_compartilhamento(uuid, text, uuid), public.retratar_lista(text, text, text, jsonb),
  public.mudar_meu_nome(text)
  from public, anon, authenticated;
grant execute on function public.pv_ve_lista(uuid, text), public.pv_item_comum(text, jsonb),
  public.convidar(text, text, text, text, jsonb), public.responder_convite(uuid, text, boolean),
  public.sair_do_compartilhamento(uuid, text, uuid), public.retratar_lista(text, text, text, jsonb),
  public.mudar_meu_nome(text)
  to authenticated;

-- ao vivo: convite novo, resposta e saida chegam aos aparelhos dos dois
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'compartilhamentos') then
    alter publication supabase_realtime add table public.compartilhamentos;
  end if;
end $$;

-- ============================================================================
-- Atalho do iPhone (31/12/2026): um atalho do app Atalhos manda {chave, texto} so com a chave publica
-- (anon), e o texto cai na caixa de entrada de quem e a chave. A chave so serve para isso: nao le, nao
-- muda e nao apaga nada. Uma por pessoa; gerar outra cancela a de antes, e desligar apaga.
-- ============================================================================

-- So o resumo (SHA-256) da chave fica guardado, nunca a chave. Ninguem le nem grava a tabela direto
-- (RLS ligada e nenhuma politica): so as funcoes abaixo. `dia` e `usos` contam os envios do dia de
-- Sao Paulo. Fora do ao vivo.
create table if not exists public.chaves_entrada (
  dono   uuid primary key references auth.users (id) on delete cascade,
  hash   text not null unique,
  criada timestamptz not null default now(),
  usada  timestamptz,
  dia    date,
  usos   integer not null default 0
);
alter table public.chaves_entrada enable row level security;
revoke all on public.chaves_entrada from public, anon, authenticated;

-- Gera a chave (64 letras de 0-9a-f, de dois uuid aleatorios) e a devolve uma vez so. A de antes para
-- de valer na hora, e a contagem do dia recomeca.
create or replace function public.gerar_chave_entrada() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := auth.uid();
  v_chave text;
begin
  if v_eu is null then
    raise exception '%', 'Entre na sua conta para usar o atalho.';
  end if;
  v_chave := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.chaves_entrada (dono, hash)
  values (v_eu, encode(sha256(convert_to(v_chave, 'UTF8')), 'hex'))
  on conflict (dono) do update
    set hash = excluded.hash, criada = now(), usada = null, dia = null, usos = 0;
  return v_chave;
end $$;

-- Sem chave: null. Com chave: quando foi criada e o ultimo uso, em milissegundos (usada null = nunca).
create or replace function public.estado_chave_entrada() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := auth.uid();
  v_estado jsonb;
begin
  if v_eu is null then
    raise exception '%', 'Entre na sua conta para usar o atalho.';
  end if;
  select jsonb_build_object('criada', floor(extract(epoch from c.criada) * 1000)::bigint,
                            'usada', floor(extract(epoch from c.usada) * 1000)::bigint)
    into v_estado
    from public.chaves_entrada c
   where c.dono = v_eu;
  return v_estado;
end $$;

-- Desliga o atalho: apaga a chave de quem chama (sem chave, nada acontece).
create or replace function public.apagar_chave_entrada() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_eu uuid := auth.uid();
begin
  if v_eu is null then
    raise exception '%', 'Entre na sua conta para usar o atalho.';
  end if;
  delete from public.chaves_entrada c where c.dono = v_eu;
end $$;

-- O que o atalho chama, com a chave publica e sem login. O dono vem da chave: quem chama nao escolhe.
-- Chave ausente, torta, desconhecida ou cancelada tem a mesma resposta. A linha da chave fica travada
-- (for update) ate o fim: dois envios ao mesmo tempo nunca passam de 200 no dia.
-- O item tem o formato do compartilhar do Android (Entrada.montarItem): \r\n e \r viram \n; titulo = a
-- primeira linha, nota = o resto; primeira linha com mais de 280 letras: titulo = as 280 primeiras e
-- nota = o texto todo. Os erros saem como excecao: o PostgREST devolve {"message": "<texto>"}.
create or replace function public.guardar_na_entrada(chave text, texto text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_chave text;
  v_texto text;
  v_dono uuid;
  v_dia date;
  v_usos integer;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_quebra integer;
  v_titulo text;
  v_nota text;
  v_id text;
  v_agora bigint := floor(extract(epoch from now()) * 1000)::bigint;
begin
  v_chave := lower(btrim(guardar_na_entrada.chave, E' \t\r\n'));
  if v_chave is null or v_chave !~ '^[0-9a-f]{64}$' then
    raise exception '%', 'Chave não reconhecida. Gere uma nova em Ajustes, Atalho do iPhone.';
  end if;
  select c.dono, c.dia, c.usos into v_dono, v_dia, v_usos
    from public.chaves_entrada c
   where c.hash = encode(sha256(convert_to(v_chave, 'UTF8')), 'hex')
     for update;
  if not found then
    raise exception '%', 'Chave não reconhecida. Gere uma nova em Ajustes, Atalho do iPhone.';
  end if;

  v_texto := btrim(replace(replace(coalesce(guardar_na_entrada.texto, ''), E'\r\n', E'\n'), E'\r', E'\n'), E' \t\r\n');
  if v_texto = '' then
    raise exception '%', 'Nada para guardar: o texto veio vazio.';
  end if;
  if char_length(v_texto) > 20000 then
    raise exception '%', 'Texto grande demais: o máximo é 20 mil letras.';
  end if;

  if v_dia is distinct from v_hoje then
    v_usos := 0;  -- dia novo: a conta recomeca
  end if;
  if v_usos >= 200 then
    raise exception '%', 'Limite de 200 envios por dia. Amanhã volta.';
  end if;
  update public.chaves_entrada
     set usos = v_usos + 1, dia = v_hoje, usada = now()
   where dono = v_dono;

  v_quebra := strpos(v_texto, E'\n');
  if v_quebra = 0 then
    v_titulo := v_texto;
    v_nota := '';
  else
    v_titulo := btrim(left(v_texto, v_quebra - 1), E' \t\r\n');
    v_nota := btrim(substr(v_texto, v_quebra + 1), E' \t\r\n');
  end if;
  if char_length(v_titulo) > 280 then
    v_nota := v_texto;
    v_titulo := left(v_titulo, 280);
  end if;

  v_id := 'atalho-' || replace(gen_random_uuid()::text, '-', '');
  insert into public.itens (id, dono, lista, dados)
  values (v_id, v_dono, 'entrada', jsonb_build_object(
    'id', v_id, 'titulo', v_titulo, 'nota', v_nota, 'lista', 'entrada', 'hoje', null, 'sapo', false,
    'contexto', '', 'contextos', '[]'::jsonb, 'urgente', false, 'importante', false, 'minutos', null,
    'dia', null, 'quando', null, 'quem', '', 'plano', null, 'escala', null, 'fotos', '[]'::jsonb,
    'anexos', '[]'::jsonb, 'criado', v_agora, 'mudado', v_agora, 'feitoEm', null, 'agenda', '',
    'origem', 'atalho'));
  return jsonb_build_object('message', 'Guardado na caixa de entrada.');
end $$;

-- Fechadas a todos primeiro. Depois: as tres da tela de Ajustes so para quem esta logado; a do atalho
-- so para a chave publica (logado, o atalho nao passa: ele nao depende da sessao).
revoke all on function public.gerar_chave_entrada(), public.estado_chave_entrada(), public.apagar_chave_entrada(),
  public.guardar_na_entrada(text, text)
  from public, anon, authenticated;
grant execute on function public.gerar_chave_entrada(), public.estado_chave_entrada(), public.apagar_chave_entrada()
  to authenticated;
grant execute on function public.guardar_na_entrada(text, text) to anon;
