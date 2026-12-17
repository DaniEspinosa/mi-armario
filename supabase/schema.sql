-- Ejecuta esto una vez en Supabase > SQL Editor > New query > Run

-- Tablas: cada fila guarda una prenda / outfit / día puesto como JSON
create table if not exists public.items   (user_id uuid not null default auth.uid() references auth.users on delete cascade, id text not null, data jsonb not null, created_at timestamptz default now(), primary key (user_id, id));
create table if not exists public.outfits (user_id uuid not null default auth.uid() references auth.users on delete cascade, id text not null, data jsonb not null, created_at timestamptz default now(), primary key (user_id, id));
create table if not exists public.wears   (user_id uuid not null default auth.uid() references auth.users on delete cascade, id text not null, data jsonb not null, created_at timestamptz default now(), primary key (user_id, id));

-- Cada usuario solo ve y toca lo suyo
do $$
declare t text;
begin
  foreach t in array array['items','outfits','wears'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Límite diario de IA por usuario (solo lo llama el servidor con la service role key)
create table if not exists public.ai_usage (user_id uuid not null, day date not null default current_date, n int not null default 0, primary key (user_id, day));
alter table public.ai_usage enable row level security;

create or replace function public.bump_ai_usage(p_user uuid, p_limit int)
returns boolean language plpgsql security definer set search_path = public as $$
declare cur int;
begin
  insert into ai_usage(user_id, day, n) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set n = ai_usage.n + 1
  returning n into cur;
  return cur <= p_limit;
end $$;
revoke all on function public.bump_ai_usage(uuid, int) from public, anon, authenticated;

-- Fotos: bucket público (las rutas son aleatorias); cada usuario solo puede subir/borrar en su carpeta
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
drop policy if exists "photos insert own" on storage.objects;
drop policy if exists "photos delete own" on storage.objects;
drop policy if exists "photos select own" on storage.objects;
create policy "photos insert own" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos select own" on storage.objects for select to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos delete own" on storage.objects for delete to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
