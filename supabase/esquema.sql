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
  quem uuid;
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
    quem := coalesce(new.dono, old.dono);

    if tg_table_name = 'config' then
      for k in select jsonb_object_keys(coalesce(old.dados, '{}'::jsonb) || coalesce(new.dados, '{}'::jsonb)) loop
        continue when k = 'timer';
        antes := coalesce(old.dados -> k, 'null'::jsonb);
        depois := coalesce(new.dados -> k, 'null'::jsonb);
        continue when antes = depois;
        insert into public.historico (dono, tabela, alvo, acao, aparelho, titulo, campos, origem, agente, via, lugar)
        values (quem, tg_table_name, k,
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
        nome := case tg_table_name when 'itens' then 'titulo' when 'planos' then 'destino' when 'processos' then 'titulo' else 'nome' end;
        insert into public.historico (dono, tabela, alvo, acao, feito_em, aparelho, titulo, campos, origem, agente, via, lugar)
        values (quem, tg_table_name, coalesce(new.id, old.id), ac, fe, left(h ->> 'x-pv-aparelho', 40),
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
