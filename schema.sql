-- Aura Reader — rode tudo no Supabase > SQL Editor
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  username text unique not null,
  bio text default 'ler sozinho nunca mais',
  avatar_url text,
  gender text,
  is_admin boolean default false,
  vip_until timestamptz,
  created_at timestamptz default now()
);
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists frame text default 'none';
alter table public.profiles add column if not exists name_color text;
alter table public.profiles add column if not exists avatar_animated boolean default false;

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, manga_title text, cover_url text, created_at timestamptz default now(),
  unique(user_id, manga_id)
);
create table if not exists public.progress (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, manga_title text, cover_url text, chapter_id text, chapter_number text, page int default 1,
  updated_at timestamptz default now(), unique(user_id, manga_id)
);
create table if not exists public.reading_events (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  manga_id text, chapter_id text, pages int default 1, created_at timestamptz default now()
);
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, body text not null, created_at timestamptz default now()
);
create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, stars int check (stars between 1 and 5), unique(user_id, manga_id)
);
create table if not exists public.follows (
  follower_id uuid references public.profiles(id) on delete cascade,
  following_id uuid references public.profiles(id) on delete cascade,
  primary key (follower_id, following_id)
);
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  from_user uuid references public.profiles(id) on delete cascade,
  to_user uuid references public.profiles(id) on delete cascade,
  manga_id text, manga_title text, message text, created_at timestamptz default now()
);
create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(), owner_id uuid references public.profiles(id) on delete cascade,
  name text, partner_email text, password_hash text, created_at timestamptz default now()
);
create table if not exists public.board_items (
  id uuid primary key default gen_random_uuid(), board_id uuid references public.boards(id) on delete cascade,
  manga_id text, manga_title text, cover_url text
);
create table if not exists public.vip_payments (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade,
  plan text, amount numeric, mp_payment_id text unique, status text default 'pending', created_at timestamptz default now()
);
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(), title text, body text, link text, active boolean default true
);

-- Biblioteca privada: SOMENTE contas autorizadas pelo admin.
create table if not exists public.library_members (
  id uuid primary key default gen_random_uuid(), email text unique not null,
  user_id uuid references public.profiles(id) on delete set null, created_at timestamptz default now()
);
create table if not exists public.library_works (
  id uuid primary key default gen_random_uuid(), title text not null, genre text, description text,
  cover_url text, created_at timestamptz default now()
);
create table if not exists public.library_chapters (
  id uuid primary key default gen_random_uuid(), work_id uuid references public.library_works(id) on delete cascade,
  number int not null, title text, page_count int default 0
);
create table if not exists public.library_pages (
  id uuid primary key default gen_random_uuid(), chapter_id uuid references public.library_chapters(id) on delete cascade,
  page_number int not null, storage_path text not null
);

-- Helpers
create or replace function public.is_admin() returns boolean language sql stable security definer as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_library_member() returns boolean language sql stable security definer as $$
  select public.is_admin() or exists (
    select 1 from public.library_members m
    where m.user_id = auth.uid()
       or lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;

-- RLS
alter table public.profiles enable row level security;
alter table public.favorites enable row level security;
alter table public.progress enable row level security;
alter table public.reading_events enable row level security;
alter table public.comments enable row level security;
alter table public.ratings enable row level security;
alter table public.follows enable row level security;
alter table public.invites enable row level security;
alter table public.boards enable row level security;
alter table public.board_items enable row level security;
alter table public.vip_payments enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.library_members enable row level security;
alter table public.library_works enable row level security;
alter table public.library_chapters enable row level security;
alter table public.library_pages enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select using (auth.uid() is not null);
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "profiles update own or admin" on public.profiles;
create policy "profiles update own or admin" on public.profiles for update using (id = auth.uid() or public.is_admin());

drop policy if exists "favorites own" on public.favorites;
create policy "favorites own" on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "progress own" on public.progress;
create policy "progress own" on public.progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "reading own" on public.reading_events;
create policy "reading own" on public.reading_events for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "comments read" on public.comments;
create policy "comments read" on public.comments for select using (auth.uid() is not null);
drop policy if exists "comments write own" on public.comments;
create policy "comments write own" on public.comments for insert with check (user_id = auth.uid());
drop policy if exists "ratings read" on public.ratings;
create policy "ratings read" on public.ratings for select using (auth.uid() is not null);
drop policy if exists "ratings write own" on public.ratings;
create policy "ratings write own" on public.ratings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "follows read" on public.follows;
create policy "follows read" on public.follows for select using (auth.uid() is not null);
drop policy if exists "follows write own" on public.follows;
create policy "follows write own" on public.follows for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());
drop policy if exists "invites mine" on public.invites;
create policy "invites mine" on public.invites for all using (from_user = auth.uid() or to_user = auth.uid()) with check (from_user = auth.uid());
drop policy if exists "boards mine" on public.boards;
create policy "boards mine" on public.boards for all
  using (owner_id = auth.uid() or lower(partner_email) = lower(coalesce(auth.jwt() ->> 'email','')))
  with check (owner_id = auth.uid());
drop policy if exists "board items mine" on public.board_items;
create policy "board items mine" on public.board_items for all using (
  exists (select 1 from public.boards b where b.id = board_id and (b.owner_id = auth.uid() or lower(b.partner_email) = lower(coalesce(auth.jwt() ->> 'email',''))))
);
drop policy if exists "payments own read" on public.vip_payments;
create policy "payments own read" on public.vip_payments for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "ads read" on public.ad_campaigns;
create policy "ads read" on public.ad_campaigns for select using (active = true);
drop policy if exists "ads admin" on public.ad_campaigns;
create policy "ads admin" on public.ad_campaigns for all using (public.is_admin()) with check (public.is_admin());

-- Biblioteca privada: leitura só de membro autorizado; escrita só do admin. Sem exceção.
drop policy if exists "library members admin" on public.library_members;
create policy "library members admin" on public.library_members for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "library members self read" on public.library_members;
create policy "library members self read" on public.library_members for select using (user_id = auth.uid() or lower(email) = lower(coalesce(auth.jwt() ->> 'email','')));
drop policy if exists "library works member read" on public.library_works;
create policy "library works member read" on public.library_works for select using (public.is_library_member());
drop policy if exists "library works admin write" on public.library_works;
create policy "library works admin write" on public.library_works for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "library chapters member read" on public.library_chapters;
create policy "library chapters member read" on public.library_chapters for select using (public.is_library_member());
drop policy if exists "library chapters admin write" on public.library_chapters;
create policy "library chapters admin write" on public.library_chapters for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "library pages member read" on public.library_pages;
create policy "library pages member read" on public.library_pages for select using (public.is_library_member());
drop policy if exists "library pages admin write" on public.library_pages;
create policy "library pages admin write" on public.library_pages for all using (public.is_admin()) with check (public.is_admin());

-- Storage privado da biblioteca
insert into storage.buckets (id, name, public) values ('private-library', 'private-library', false)
on conflict (id) do nothing;
drop policy if exists "private library read member" on storage.objects;
create policy "private library read member" on storage.objects for select
  using (bucket_id = 'private-library' and public.is_library_member());
drop policy if exists "private library write admin" on storage.objects;
create policy "private library write admin" on storage.objects for insert
  with check (bucket_id = 'private-library' and public.is_admin());
drop policy if exists "private library update admin" on storage.objects;
create policy "private library update admin" on storage.objects for update
  using (bucket_id = 'private-library' and public.is_admin());
drop policy if exists "private library delete admin" on storage.objects;
create policy "private library delete admin" on storage.objects for delete
  using (bucket_id = 'private-library' and public.is_admin());

-- Depois de criar tua conta e confirmar o e-mail, rode trocando o e-mail:
-- update public.profiles set is_admin = true, vip_until = now() + interval '10 years'
-- where email = 'aurareaderofc@gmail.com';

-- ===== Medalhas, dueto e prêmio do ranking =====
-- Página única: repetir a mesma página não conta de novo.
create table if not exists public.page_views (
  user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, chapter_id text not null, page_number int not null,
  created_at timestamptz default now(),
  primary key (user_id, manga_id, chapter_id, page_number)
);
-- Capítulo só conta com 5+ páginas únicas lidas.
create table if not exists public.chapter_reads (
  user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, chapter_id text not null,
  pages_read int not null default 0, completed_at timestamptz,
  primary key (user_id, manga_id, chapter_id)
);
create table if not exists public.ranking_awards (
  id uuid primary key default gen_random_uuid(),
  month date not null, user_id uuid references public.profiles(id) on delete cascade,
  position int not null, chapters int not null, vip_days int not null,
  created_at timestamptz default now(), unique(month, user_id), unique(month, position)
);
alter table public.invites add column if not exists status text default 'pending';
alter table public.invites add column if not exists chapter_id text;
alter table public.invites add column if not exists chapter_index int;

alter table public.page_views enable row level security;
alter table public.chapter_reads enable row level security;
alter table public.ranking_awards enable row level security;
drop policy if exists "page views own" on public.page_views;
create policy "page views own" on public.page_views for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "chapter reads own" on public.chapter_reads;
create policy "chapter reads own" on public.chapter_reads for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "ranking awards read" on public.ranking_awards;
create policy "ranking awards read" on public.ranking_awards for select using (auth.uid() is not null);
-- Convite: quem recebe pode aceitar (update), quem manda também atualiza a posição.
drop policy if exists "invites update mine" on public.invites;
create policy "invites update mine" on public.invites for update
  using (from_user = auth.uid() or to_user = auth.uid())
  with check (from_user = auth.uid() or to_user = auth.uid());

-- Realtime para o dueto acompanhar convite aceito/posição.
do $$ begin
  alter publication supabase_realtime add table public.invites;
exception when duplicate_object then null; end $$;

-- Ranking do mês: MANGÁS COMPLETOS (obra inteira lida e validada no
-- servidor), não capítulos soltos. Meta: 50 no mês, top 3 VIP grátis.
drop function if exists public.monthly_ranking();
create or replace function public.monthly_ranking()
returns table (user_id uuid, username text, avatar_url text, mangas_completed bigint)
language sql stable security definer as $$
  select p.id, p.username, p.avatar_url, count(*) as mangas_completed
  from public.manga_completions e join public.profiles p on p.id = e.user_id
  where e.completed_at >= date_trunc('month', now())
  group by p.id, p.username, p.avatar_url
  order by mangas_completed desc, p.username asc limit 20
$$;

-- =====================================================================
-- REFORMA 2026-12-23 — leitura validada no servidor, notificações,
-- suporte e salvamento confiável. Pode rodar quantas vezes quiser.
-- =====================================================================

-- Colunas que o leitor validado usa (bancos antigos tinham page_number).
alter table public.page_views add column if not exists page int;
alter table public.page_views add column if not exists chapter_number text;
update public.page_views set page = page_number where page is null;
create unique index if not exists page_views_unique_page
  on public.page_views (user_id, chapter_id, page);
alter table public.chapter_reads add column if not exists chapter_number text;
alter table public.chapter_reads add column if not exists pages_viewed int default 0;
alter table public.chapter_reads add column if not exists total_pages int;
create unique index if not exists chapter_reads_unique_chapter
  on public.chapter_reads (user_id, chapter_id);

-- "Vi a página" com relógio do servidor: base do tempo mínimo anti-burla.
create table if not exists public.page_seen (
  user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, chapter_id text not null, page int not null,
  seen_at timestamptz default now(),
  primary key (user_id, chapter_id, page)
);
-- Mangá completo: todos os capítulos legíveis concluídos (validado na
-- função reading-progress). É isso que o ranking conta. Releitura não
-- conta de novo: uma linha por pessoa/obra.
create table if not exists public.manga_completions (
  user_id uuid references public.profiles(id) on delete cascade,
  manga_id text not null, manga_title text, chapters_total int,
  completed_at timestamptz default now(),
  primary key (user_id, manga_id)
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  title text not null, body text, read_at timestamptz,
  created_at timestamptz default now()
);
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  email text, subject text not null, body text not null,
  status text default 'open', created_at timestamptz default now()
);

alter table public.page_seen enable row level security;
alter table public.manga_completions enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;

-- Anti-burla: cliente só LÊ a própria leitura validada. Quem grava
-- page_views/chapter_reads/manga_completions é a função do servidor
-- (service role), depois de conferir tempo mínimo e 90% do capítulo.
drop policy if exists "page views own" on public.page_views;
drop policy if exists "page views read own" on public.page_views;
create policy "page views read own" on public.page_views
  for select using (user_id = auth.uid());
drop policy if exists "chapter reads own" on public.chapter_reads;
drop policy if exists "chapter reads read own" on public.chapter_reads;
create policy "chapter reads read own" on public.chapter_reads
  for select using (user_id = auth.uid());
drop policy if exists "page seen read own" on public.page_seen;
create policy "page seen read own" on public.page_seen
  for select using (user_id = auth.uid());
drop policy if exists "manga completions read" on public.manga_completions;
create policy "manga completions read" on public.manga_completions
  for select using (auth.uid() is not null);
drop policy if exists "notifications own" on public.notifications;
create policy "notifications own" on public.notifications
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "support own" on public.support_tickets;
create policy "support own" on public.support_tickets
  for all using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid());

-- Perfil: dono pode apagar a própria linha (excluir conta apaga o Auth
-- e o resto cai em cascata).
drop policy if exists "profiles delete own" on public.profiles;
create policy "profiles delete own" on public.profiles
  for delete using (id = auth.uid());

-- Índices de leitura/ranking
create index if not exists page_views_user_created
  on public.page_views (user_id, created_at desc);
create index if not exists manga_completions_month
  on public.manga_completions (completed_at desc);
create index if not exists progress_user_updated
  on public.progress (user_id, updated_at desc);

-- =====================================================================
-- CORREÇÃO 2026-12-23 (noite) — GRANTs, admin VIP automático.
-- Causa do "permission denied for table ...": faltavam GRANTs para os
-- papéis authenticated/anon (RLS sozinha não basta). Idempotente.
-- =====================================================================
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.profiles, public.comments, public.ratings, public.follows,
  public.ad_campaigns, public.manga_completions, public.ranking_awards to anon;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
grant execute on function public.is_admin(), public.is_library_member(),
  public.monthly_ranking() to anon, authenticated, service_role;

-- Leitura validada continua só do servidor: cliente lê, não grava.
revoke insert, update, delete on public.page_views, public.chapter_reads,
  public.page_seen, public.manga_completions, public.ranking_awards from authenticated, anon;
-- Pagamento: cliente só lê o próprio; quem grava é a função (service role).
revoke insert, update, delete on public.vip_payments from authenticated, anon;
-- Biblioteca privada: escrita só admin via RLS, mas sem GRANT de escrita
-- para anon de jeito nenhum.
revoke insert, update, delete on public.library_members, public.library_works,
  public.library_chapters, public.library_pages from anon;

-- Dono: aurareaderofc@gmail.com nasce admin + VIP (até 2099) ao criar
-- perfil, e quem já existe é promovido agora. Ninguém mais.
create or replace function public.promote_owner() returns trigger
language plpgsql security definer as $$
begin
  if lower(new.email) = 'aurareaderofc@gmail.com' then
    new.is_admin := true;
    new.vip_until := greatest(coalesce(new.vip_until, '2099-12-31'::timestamptz),
                              '2099-12-31'::timestamptz);
  end if;
  return new;
end $$;
drop trigger if exists trg_promote_owner on public.profiles;
create trigger trg_promote_owner before insert or update of email
  on public.profiles for each row execute function public.promote_owner();
update public.profiles
   set is_admin = true,
       vip_until = greatest(coalesce(vip_until, '2099-12-31'::timestamptz),
                            '2099-12-31'::timestamptz)
 where lower(email) = 'aurareaderofc@gmail.com';

-- =====================================================================
-- PAINEL ADMIN 2026-12-24 — dar/tirar VIP, biblioteca, anti-auto-VIP.
-- Rodar de novo no SQL Editor (idempotente). Sem isso o painel não salva.
-- =====================================================================

-- Admin atualiza qualquer perfil (VIP de outra pessoa); dono da conta
-- atualiza o próprio. WITH CHECK fecha a porta de trocar o id.
drop policy if exists "profiles update own or admin" on public.profiles;
create policy "profiles update own or admin" on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Ninguém se dá VIP/admin sozinho: só admin logado ou servidor
-- (service role / função, auth.uid() nulo) muda is_admin/vip_until.
create or replace function public.guard_profile_privileges() returns trigger
language plpgsql security definer as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_admin := false;
      new.vip_until := null;
    else
      new.is_admin := old.is_admin;
      new.vip_until := old.vip_until;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_profile_privileges on public.profiles;
create trigger trg_guard_profile_privileges before insert or update
  on public.profiles for each row execute function public.guard_profile_privileges();
-- trg_promote_owner (dono aurareaderofc@gmail.com) roda depois e
-- continua promovendo o dono a admin + VIP 2099.

-- Biblioteca privada: um e-mail autorizado uma vez só.
create unique index if not exists library_members_email_unique
  on public.library_members (lower(email));

-- Admin avisa o usuário quando ganha/perde VIP ou biblioteca;
-- usuário continua só lendo/marcando as próprias notificações.
drop policy if exists "notifications own" on public.notifications;
create policy "notifications own" on public.notifications
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.profiles,
  public.library_members, public.notifications to authenticated;
grant all on public.profiles, public.library_members,
  public.notifications to service_role;
revoke insert, update, delete on public.library_members from anon;

-- ===== Social: grupos, Aura Guard, idade mínima, perfil público =====
alter table public.profiles add column if not exists birth_date date;
alter table public.profiles add column if not exists muted_until timestamptz;

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 60),
  work text default '',
  cover_url text default '',
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','moderator','member')),
  created_at timestamptz default now(),
  primary key (group_id, user_id)
);
create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz default now()
);
create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  message_id uuid references public.group_messages(id) on delete set null,
  group_id uuid references public.groups(id) on delete set null,
  reason text not null,
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz default now()
);
create table if not exists public.moderation_infractions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  context text default 'mensagem',
  reason text not null,
  excerpt text default '',
  created_at timestamptz default now()
);

-- Aura Guard no banco: normaliza (sem acento, leetspeak, sem símbolos) e
-- bloqueia palavras proibidas/variações, links suspeitos e spam.
create or replace function public.aura_guard_check(txt text) returns boolean
language plpgsql immutable as $$
declare n text; s text;
begin
  n := lower(coalesce(txt,''));
  n := translate(n, 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc');
  n := translate(n, '@4310$7!', 'aaeiosti');
  s := regexp_replace(n, '[^a-z0-9]', '', 'g');
  if s ~ '(estupro|estuprar|estuprador|pornografia|pornografico|porno|pedofilia|pedofilo|childporn|zoofilia|necrofilia|incesto)' then
    raise exception 'Aura Guard: conteúdo proibido bloqueado';
  end if;
  if n ~ '(^|[^a-z])cp([^a-z]|$)' then raise exception 'Aura Guard: conteúdo proibido bloqueado'; end if;
  if n ~ '(se mata|vou te matar|te mato|morre logo)' then raise exception 'Aura Guard: assédio bloqueado'; end if;
  if txt ~* 'https?://|www\.' and txt !~* '(mangadex\.org|instagram\.com|wa\.me|aurareader|netlify\.app|pages\.dev)' then
    raise exception 'Aura Guard: link suspeito bloqueado';
  end if;
  if txt ~ '(.)\1{14,}' then raise exception 'Aura Guard: spam bloqueado'; end if;
  return true;
end $$;

create or replace function public.aura_guard_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare recent int; muted timestamptz;
begin
  select muted_until into muted from public.profiles where id = new.user_id;
  if muted is not null and muted > now() then
    raise exception 'Aura Guard: você está silenciado até %', muted;
  end if;
  perform public.aura_guard_check(new.body);
  -- spam repetido: mesma mensagem 3x em 10 min
  select count(*) into recent from public.group_messages
    where user_id = new.user_id and body = new.body and created_at > now() - interval '10 minutes';
  if tg_table_name = 'group_messages' and recent >= 2 then
    raise exception 'Aura Guard: spam repetido bloqueado';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_group_messages on public.group_messages;
create trigger trg_guard_group_messages before insert on public.group_messages
  for each row execute function public.aura_guard_trigger();
drop trigger if exists trg_guard_comments on public.comments;
create trigger trg_guard_comments before insert on public.comments
  for each row execute function public.aura_guard_trigger();

-- Reincidência silencia: 3 infrações/24h = 1h, 5+ = 24h
create or replace function public.aura_guard_infraction() returns trigger
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  select count(*) into c from public.moderation_infractions
    where user_id = new.user_id and created_at > now() - interval '24 hours';
  if c >= 5 then update public.profiles set muted_until = now() + interval '24 hours' where id = new.user_id;
  elsif c >= 3 then update public.profiles set muted_until = now() + interval '1 hour' where id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_infraction on public.moderation_infractions;
create trigger trg_guard_infraction after insert on public.moderation_infractions
  for each row execute function public.aura_guard_infraction();

-- Idade mínima 15: birth_date, quando informado, precisa ter 15+
create or replace function public.check_min_age() returns trigger
language plpgsql as $$
begin
  if new.birth_date is not null and new.birth_date > (current_date - interval '15 years') then
    raise exception 'Idade mínima do Aura Reader: 15 anos';
  end if;
  return new;
end $$;
drop trigger if exists trg_min_age on public.profiles;
create trigger trg_min_age before insert or update of birth_date on public.profiles
  for each row execute function public.check_min_age();

-- Limite de grupos: free até 3, VIP/admin ilimitado
create or replace function public.check_group_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare c int; vip boolean;
begin
  select (vip_until > now() or is_admin) into vip from public.profiles where id = new.user_id;
  if coalesce(vip,false) then return new; end if;
  select count(*) into c from public.group_members where user_id = new.user_id;
  if c >= 3 then raise exception 'Plano grátis: até 3 grupos. VIP é ilimitado.'; end if;
  return new;
end $$;
drop trigger if exists trg_group_limit on public.group_members;
create trigger trg_group_limit before insert on public.group_members
  for each row execute function public.check_group_limit();

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
alter table public.message_reports enable row level security;
alter table public.moderation_infractions enable row level security;

drop policy if exists "groups read" on public.groups;
create policy "groups read" on public.groups for select using (true);
drop policy if exists "groups insert own" on public.groups;
create policy "groups insert own" on public.groups for insert with check (owner_id = auth.uid());
drop policy if exists "groups update owner" on public.groups;
create policy "groups update owner" on public.groups for update using (owner_id = auth.uid());
drop policy if exists "groups delete owner" on public.groups;
create policy "groups delete owner" on public.groups for delete using (owner_id = auth.uid());

drop policy if exists "group members read" on public.group_members;
create policy "group members read" on public.group_members for select using (true);
drop policy if exists "group members join" on public.group_members;
create policy "group members join" on public.group_members for insert with check (user_id = auth.uid());
drop policy if exists "group members leave or mod" on public.group_members;
create policy "group members leave or mod" on public.group_members for delete using (
  user_id = auth.uid() or exists (select 1 from public.group_members gm
    where gm.group_id = group_members.group_id and gm.user_id = auth.uid() and gm.role in ('owner','moderator')));
drop policy if exists "group members mod update" on public.group_members;
create policy "group members mod update" on public.group_members for update using (
  exists (select 1 from public.group_members gm
    where gm.group_id = group_members.group_id and gm.user_id = auth.uid() and gm.role = 'owner'));

drop policy if exists "group messages read" on public.group_messages;
create policy "group messages read" on public.group_messages for select using (true);
drop policy if exists "group messages send member" on public.group_messages;
create policy "group messages send member" on public.group_messages for insert with check (
  user_id = auth.uid() and exists (select 1 from public.group_members gm
    where gm.group_id = group_messages.group_id and gm.user_id = auth.uid()));
drop policy if exists "group messages delete own or mod" on public.group_messages;
create policy "group messages delete own or mod" on public.group_messages for delete using (
  user_id = auth.uid() or exists (select 1 from public.group_members gm
    where gm.group_id = group_messages.group_id and gm.user_id = auth.uid() and gm.role in ('owner','moderator')));

drop policy if exists "reports insert own" on public.message_reports;
create policy "reports insert own" on public.message_reports for insert with check (reporter_id = auth.uid());
drop policy if exists "reports admin read" on public.message_reports;
create policy "reports admin read" on public.message_reports for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
drop policy if exists "reports admin update" on public.message_reports;
create policy "reports admin update" on public.message_reports for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

drop policy if exists "infractions insert own" on public.moderation_infractions;
create policy "infractions insert own" on public.moderation_infractions for insert with check (user_id = auth.uid());
drop policy if exists "infractions read own or admin" on public.moderation_infractions;
create policy "infractions read own or admin" on public.moderation_infractions for select using (
  user_id = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));

-- Perfil público: leitura pública de conquistas (escrita continua só servidor/dono)
drop policy if exists "page views public read" on public.page_views;
create policy "page views public read" on public.page_views for select using (true);
drop policy if exists "chapter reads public read" on public.chapter_reads;
create policy "chapter reads public read" on public.chapter_reads for select using (true);
drop policy if exists "manga completions public read" on public.manga_completions;
create policy "manga completions public read" on public.manga_completions for select using (true);
drop policy if exists "ranking awards public read" on public.ranking_awards;
create policy "ranking awards public read" on public.ranking_awards for select using (true);
drop policy if exists "favorites public read" on public.favorites;
create policy "favorites public read" on public.favorites for select using (true);
drop policy if exists "progress public read" on public.progress;
create policy "progress public read" on public.progress for select using (true);

grant select, insert, update, delete on public.groups, public.group_members,
  public.group_messages, public.message_reports, public.moderation_infractions
  to authenticated;
grant select on public.groups, public.group_members, public.group_messages to anon;

-- ===== Leva 2026-12-24: ao vivo no grupo, desafio semanal, spoiler,
-- ranking por grupo, limite free 3 criadas + 3 no total =====
alter table public.comments add column if not exists is_spoiler boolean default false;
alter table public.group_messages add column if not exists is_spoiler boolean default false;

create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  manga_id text not null, manga_title text default '',
  chapter_index int default 0, page int default 1,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists public.weekly_challenge_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_key text not null, medal_name text not null,
  character text default '', work text default '',
  goal int default 0, progress int default 0,
  claimed_at timestamptz default now(),
  unique(user_id, week_key)
);
alter table public.live_sessions enable row level security;
alter table public.weekly_challenge_claims enable row level security;

drop policy if exists "live sessions member read" on public.live_sessions;
create policy "live sessions member read" on public.live_sessions for select using (
  exists (select 1 from public.group_members gm
    where gm.group_id = live_sessions.group_id and gm.user_id = auth.uid()));
drop policy if exists "live sessions host write" on public.live_sessions;
create policy "live sessions host write" on public.live_sessions for all using (
  host_id = auth.uid()) with check (
  host_id = auth.uid() and exists (select 1 from public.group_members gm
    where gm.group_id = live_sessions.group_id and gm.user_id = auth.uid()));
drop policy if exists "weekly claims own" on public.weekly_challenge_claims;
create policy "weekly claims own" on public.weekly_challenge_claims for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "weekly claims public read" on public.weekly_challenge_claims;
create policy "weekly claims public read" on public.weekly_challenge_claims
  for select using (true);

-- Ranking por grupo: mangás completos + capítulos validados no mês,
-- só membros do grupo.
create or replace function public.group_ranking(p_group_id uuid)
returns table (user_id uuid, username text, avatar_url text,
               mangas_completed bigint, chapters_completed bigint)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar_url,
    (select count(*) from public.manga_completions mc
      where mc.user_id = p.id and mc.completed_at >= date_trunc('month', now())),
    (select count(*) from public.chapter_reads cr
      where cr.user_id = p.id and cr.completed_at >= date_trunc('month', now()))
  from public.group_members gm join public.profiles p on p.id = gm.user_id
  where gm.group_id = p_group_id
  order by 4 desc, 5 desc, p.username asc limit 30
$$;

-- Limite free reforçado: cria até 3 comunidades E entra em até 3 no
-- total (criadas contam nas duas). VIP/admin ilimitado.
create or replace function public.check_group_create_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare created int; total int; vip boolean;
begin
  select (vip_until > now() or is_admin) into vip
    from public.profiles where id = new.owner_id;
  if coalesce(vip,false) then return new; end if;
  select count(*) into created from public.groups where owner_id = new.owner_id;
  if created >= 3 then
    raise exception 'Plano grátis: você cria até 3 comunidades. VIP é ilimitado.';
  end if;
  select count(*) into total from public.group_members where user_id = new.owner_id;
  if total >= 3 then
    raise exception 'Plano grátis: até 3 comunidades no total. VIP é ilimitado.';
  end if;
  return new;
end $$;
drop trigger if exists trg_group_create_limit on public.groups;
create trigger trg_group_create_limit before insert on public.groups
  for each row execute function public.check_group_create_limit();
-- check_group_limit (group_members) já barra entrar além de 3 no total.

grant select, insert, update, delete on public.live_sessions,
  public.weekly_challenge_claims to authenticated;
grant all on public.live_sessions, public.weekly_challenge_claims to service_role;
grant execute on function public.group_ranking(uuid) to authenticated, anon;

-- Perfil colorido VIP estilo Discord + enfeite de anime (2026-12-24)
alter table public.profiles add column if not exists profile_theme text default 'none';
alter table public.profiles add column if not exists profile_decoration text default 'none';

-- Push notifications (celular, app fechado)
create table if not exists public.push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create table if not exists public.app_settings (key text primary key, value jsonb not null default '{}', updated_at timestamptz default now());
alter table public.app_settings enable row level security;
drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select using (true);
drop policy if exists settings_admin on public.app_settings;
create policy settings_admin on public.app_settings for all using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)) with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin));
insert into public.app_settings (key, value) values ('maintenance', '{"on":false,"msg":""}') on conflict (key) do nothing;
