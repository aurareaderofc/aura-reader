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

create policy "profiles read" on public.profiles for select using (auth.uid() is not null);
create policy "profiles insert own" on public.profiles for insert with check (id = auth.uid());
create policy "profiles update own or admin" on public.profiles for update using (id = auth.uid() or public.is_admin());

create policy "favorites own" on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "progress own" on public.progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "reading own" on public.reading_events for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "comments read" on public.comments for select using (auth.uid() is not null);
create policy "comments write own" on public.comments for insert with check (user_id = auth.uid());
create policy "ratings read" on public.ratings for select using (auth.uid() is not null);
create policy "ratings write own" on public.ratings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "follows read" on public.follows for select using (auth.uid() is not null);
create policy "follows write own" on public.follows for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());
create policy "invites mine" on public.invites for all using (from_user = auth.uid() or to_user = auth.uid()) with check (from_user = auth.uid());
create policy "boards mine" on public.boards for all
  using (owner_id = auth.uid() or lower(partner_email) = lower(coalesce(auth.jwt() ->> 'email','')))
  with check (owner_id = auth.uid());
create policy "board items mine" on public.board_items for all using (
  exists (select 1 from public.boards b where b.id = board_id and (b.owner_id = auth.uid() or lower(b.partner_email) = lower(coalesce(auth.jwt() ->> 'email',''))))
);
create policy "payments own read" on public.vip_payments for select using (user_id = auth.uid() or public.is_admin());
create policy "ads read" on public.ad_campaigns for select using (active = true);
create policy "ads admin" on public.ad_campaigns for all using (public.is_admin()) with check (public.is_admin());

-- Biblioteca privada: leitura só de membro autorizado; escrita só do admin. Sem exceção.
create policy "library members admin" on public.library_members for all using (public.is_admin()) with check (public.is_admin());
create policy "library members self read" on public.library_members for select using (user_id = auth.uid() or lower(email) = lower(coalesce(auth.jwt() ->> 'email','')));
create policy "library works member read" on public.library_works for select using (public.is_library_member());
create policy "library works admin write" on public.library_works for all using (public.is_admin()) with check (public.is_admin());
create policy "library chapters member read" on public.library_chapters for select using (public.is_library_member());
create policy "library chapters admin write" on public.library_chapters for all using (public.is_admin()) with check (public.is_admin());
create policy "library pages member read" on public.library_pages for select using (public.is_library_member());
create policy "library pages admin write" on public.library_pages for all using (public.is_admin()) with check (public.is_admin());

-- Storage privado da biblioteca
insert into storage.buckets (id, name, public) values ('private-library', 'private-library', false)
on conflict (id) do nothing;
create policy "private library read member" on storage.objects for select
  using (bucket_id = 'private-library' and public.is_library_member());
create policy "private library write admin" on storage.objects for insert
  with check (bucket_id = 'private-library' and public.is_admin());
create policy "private library update admin" on storage.objects for update
  using (bucket_id = 'private-library' and public.is_admin());
create policy "private library delete admin" on storage.objects for delete
  using (bucket_id = 'private-library' and public.is_admin());

-- Ranking mensal (capítulos distintos no mês)
create or replace function public.monthly_ranking()
returns table (username text, chapters bigint) language sql stable security definer as $$
  select p.username, count(distinct e.chapter_id) as chapters
  from public.reading_events e join public.profiles p on p.id = e.user_id
  where e.created_at >= date_trunc('month', now())
  group by p.username order by chapters desc limit 20
$$;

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
create policy "page views own" on public.page_views for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "chapter reads own" on public.chapter_reads for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "ranking awards read" on public.ranking_awards for select using (auth.uid() is not null);
-- Convite: quem recebe pode aceitar (update), quem manda também atualiza a posição.
create policy "invites update mine" on public.invites for update
  using (from_user = auth.uid() or to_user = auth.uid())
  with check (from_user = auth.uid() or to_user = auth.uid());

-- Realtime para o dueto acompanhar convite aceito/posição.
do $$ begin
  alter publication supabase_realtime add table public.invites;
exception when duplicate_object then null; end $$;

-- Ranking do mês conta capítulos concluídos (5+ páginas), não abertura.
drop function if exists public.monthly_ranking();
create or replace function public.monthly_ranking()
returns table (user_id uuid, username text, chapters bigint) language sql stable security definer as $$
  select p.id, p.username, count(*) as chapters
  from public.chapter_reads e join public.profiles p on p.id = e.user_id
  where e.completed_at >= date_trunc('month', now())
  group by p.id, p.username order by chapters desc, p.username asc limit 20
$$;
