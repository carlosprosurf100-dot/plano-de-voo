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

-- fotos: bucket privado, cada um so na propria pasta (<id do dono>/arquivo)
insert into storage.buckets (id, name, public, file_size_limit)
values ('fotos', 'fotos', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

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
drop trigger if exists manter_mais_novo on public.itens;
create trigger manter_mais_novo before update on public.itens for each row execute function public.manter_mais_novo();
drop trigger if exists manter_mais_novo on public.planos;
create trigger manter_mais_novo before update on public.planos for each row execute function public.manter_mais_novo();
