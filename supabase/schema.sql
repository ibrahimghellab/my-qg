-- Mon QG : schéma de la base Supabase.
-- À coller dans Supabase > SQL Editor > New query, puis "Run". Peut être relancé sans risque.

-- 1. Les éléments de l'appli (tâches, cours, habitudes…), un document JSON par élément.
create table if not exists public.items (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  id         text not null,
  kind       text not null,
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists items_user_updated on public.items (user_id, updated_at);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = clock_timestamp(); return new; end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
  for each row execute function public.touch_updated_at();

alter table public.items enable row level security;
drop policy if exists "items: chacun ses données" on public.items;
create policy "items: chacun ses données" on public.items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Les appareils abonnés aux notifications push.
create table if not exists public.push_subscriptions (
  id         bigserial primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "push: chacun ses appareils" on public.push_subscriptions;
create policy "push: chacun ses appareils" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Journal des notifications déjà envoyées (évite les doublons). Accès serveur uniquement.
create table if not exists public.notification_log (
  user_id uuid not null references auth.users on delete cascade,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.notification_log enable row level security;
-- Aucune policy : seule la fonction serveur (clé service_role) y accède.
