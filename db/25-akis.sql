-- BizdenBize 25: akış (Mahallem)
--
-- NE YAPAR   Akış için tek fonksiyon (bb_feed): bir kartın ihtiyaç duyduğu her şey tek cevapta. Beğeni ve yorum sayısını veritabanı sayar.
--            Paylaşım ve yorumda uzunluk, etiket, konu ve fotoğraf sınırları. Zil yalnız bu sitenin sayfalarını açar.
-- NE YAPMAZ  Hiçbir paylaşımı veya yorumu silmez. Eski sayfa aynen çalışır.
-- SIRA       10-temel.sql'den sonra, yeni sayfalardan ÖNCE. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/25-akis-geri-al.sql

begin;

-- 1. Akış: bir kartın ihtiyaç duyduğu her şey tek cevapta ---------------------------
-- Üyenin kendi yetkisiyle çalışır: ancak zaten okuyabildiğini görür.
create or replace function public.bb_feed(p_area text default 'city', p_category text default null, p_text text default null,
  p_before timestamptz default null, p_post uuid default null, p_limit integer default 20)
returns table (id uuid, author_id uuid, content text, image_urls text[], city text, country text, tags text[], category text, likes_count integer, comments_count integer,
  created_at timestamptz, author jsonb, liked boolean, saved boolean, last_comments jsonb)
language plpgsql stable security invoker set search_path = '' as $$
declare
  me uuid := public.bb_member();
  de constant text := '^\s*(almanya|germany|deutschland|de)\s*$';
  my_city text := (select public.bb_fold(trim(p.city)) from public.profiles p where p.id = me);
  words text[] := (string_to_array(trim(regexp_replace(public.bb_fold(p_text), '[\s#]+', ' ', 'g')), ' '))[1:5];
begin
  return query
    select p.id, p.author_id, p.content, p.image_urls, p.city, p.country, p.tags, p.category, coalesce(p.likes_count, 0), coalesce(p.comments_count, 0), p.created_at,
      case when a.id is not null then jsonb_build_object('first_name', a.first_name, 'last_name', a.last_name, 'avatar_url', a.avatar_url) end,
      exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = me),
      exists (select 1 from public.post_bookmarks b where b.post_id = p.id and b.user_id = me),
      (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'content', c.content, 'created_at', c.created_at,
          'author', case when w.id is not null then jsonb_build_object('first_name', w.first_name, 'last_name', w.last_name) end) order by c.created_at), '[]')
        from (select x.id, x.content, x.created_at, x.author_id from public.comments x where x.post_id = p.id order by x.created_at desc limit 2) c
        left join public.profiles_public w on w.id = c.author_id)
    from public.posts p left join public.profiles_public a on a.id = p.author_id
    where case when p_post is not null then p.id = p_post else
      (p_before is null or p.created_at < p_before)
      and (p_category is null or coalesce(p.category, 'diger') = p_category)
      and not exists (select 1 from unnest(words) t where t <> '' and strpos(public.bb_fold(p.content || ' ' || coalesce(array_to_string(p.tags, ' '), '')), t) = 0)
      and case p_area
        when 'city' then coalesce(my_city, '') = '' or public.bb_fold(trim(p.city)) = my_city
        when 'komsularim' then exists (select 1 from public.follows f where f.follower_id = me and f.following_id = p.author_id)
        when 'saved' then exists (select 1 from public.post_bookmarks b where b.post_id = p.id and b.user_id = me)
        when 'germany' then case -- the country is free text and often empty: then the author's, then "does somebody in Germany live in this city?"
          when trim(coalesce(p.country, '')) <> '' then p.country ~* de
          when trim(coalesce(a.country, '')) <> '' then a.country ~* de
          else public.bb_fold(trim(coalesce(nullif(trim(p.city), ''), a.city))) in (select public.bb_fold(trim(m.city)) from public.profiles_public m where m.country ~* de and trim(m.city) <> '') end
        else true end -- europe: all
      end
    order by p.created_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;
revoke all on function public.bb_feed(text, text, text, timestamptz, uuid, integer) from public, anon;
grant execute on function public.bb_feed(text, text, text, timestamptz, uuid, integer) to authenticated, service_role;

create index if not exists bb_posts_newest on public.posts (created_at desc);
create index if not exists bb_posts_of_member on public.posts (author_id, created_at desc);
create index if not exists bb_comments_of_post on public.comments (post_id, created_at desc);
create index if not exists bb_bookmarks_of_member on public.post_bookmarks (user_id, post_id);
create index if not exists bb_follows_of_member on public.follows (follower_id, following_id);

-- 2. Beğeni ve yorum sayısı -------------------------------------------------------------
-- Her değişiklikte yeniden sayılır (önce satır kilitlenir): iki kişi aynı anda beğenince de doğru, eskiden kalan yanlış sayı da kendiliğinden düzelir.
create or replace function public.bb_count_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare post uuid := case tg_op when 'DELETE' then old.post_id else new.post_id end;
begin
  perform 1 from public.posts p where p.id = post for no key update;
  update public.posts p set
    likes_count = (select count(*) from public.post_likes l where l.post_id = post),
    comments_count = (select count(*) from public.comments c where c.post_id = post)
  where p.id = post;
  return null;
end $$;
revoke all on function public.bb_count_reactions() from public, anon, authenticated;

-- the old counters would count a second time
select bb_yedek.tetik_sakla('public.' || c.relname, t.tgname) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc f on f.oid = t.tgfoid
  where not t.tgisinternal and c.oid in ('public.post_likes'::regclass, 'public.comments'::regclass) and t.tgname <> 'bb_count_reactions' and f.prosrc ~* 'likes_count|comments_count';
drop trigger if exists bb_count_reactions on public.post_likes;
create trigger bb_count_reactions after insert or delete on public.post_likes for each row execute function public.bb_count_reactions();
drop trigger if exists bb_count_reactions on public.comments;
create trigger bb_count_reactions after insert or delete on public.comments for each row execute function public.bb_count_reactions();

update public.posts p set likes_count = n.likes, comments_count = n.comments
  from (select q.id, (select count(*) from public.post_likes l where l.post_id = q.id)::int as likes, (select count(*) from public.comments c where c.post_id = q.id)::int as comments from public.posts q) n
  where n.id = p.id and (p.likes_count, p.comments_count) is distinct from (n.likes, n.comments);

-- 3. Sınırlar: metin, etiket, konu, fotoğraf --------------------------------------------
-- Trigger, CHECK değil: böylece çok eski, uzun bir paylaşım da beğenilebilir. Etiketler temizlenir, bunun için kimse geri çevrilmez.
alter table public.posts add column if not exists category text;
alter table public.comments add column if not exists image_urls text[];
create or replace function public.bb_check_post() returns trigger
language plpgsql set search_path = '' as $$
declare longest int := case tg_table_name when 'posts' then 4000 else 1000 end;
begin
  new.content := trim(coalesce(new.content, ''));
  if new.content = '' and (tg_table_name = 'posts' or coalesce(cardinality(new.image_urls), 0) = 0) then raise exception 'Önce bir şey yaz.'; end if;
  if length(new.content) > longest then raise exception 'Metin en fazla % karakter olabilir.', longest; end if;
  if (tg_op = 'INSERT' or new.image_urls is distinct from old.image_urls) and (coalesce(cardinality(new.image_urls), 0) > 4 -- the text of an old post can always be edited
    or exists (select 1 from unnest(new.image_urls) u where auth.uid() is not null and not public.bb_own_file(u, 'post-images', auth.uid()::text) and not (tg_op = 'UPDATE' and coalesce(u = any (old.image_urls), false)))) then -- yalnız kendi klasöründen; eski adresler kalabilir
    raise exception 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.';
  end if;
  if tg_table_name = 'posts' then
    new.tags := (select coalesce(array_agg(x.t order by x.i), '{}') from (
      select left(trim(regexp_replace(u.t, '[^[:alnum:] _-]', '', 'g')), 30) as t, min(u.i) as i from unnest(new.tags) with ordinality u (t, i) group by 1 order by 2 limit 10) x where x.t <> '');
    if coalesce(new.category, '') not in ('legal', 'visa', 'medical', 'tax', 'housing', 'employment', 'school', 'insurance', 'migration', 'diger') then new.category := 'diger'; end if;
  end if;
  return new;
end $$;
drop trigger if exists bb_check_post on public.posts;
create trigger bb_check_post before insert or update of content, image_urls, tags, category on public.posts for each row execute function public.bb_check_post();
drop trigger if exists bb_check_post on public.comments;
create trigger bb_check_post before insert or update of content, image_urls on public.comments for each row execute function public.bb_check_post();

-- 4. Eski bildirimler: zil yalnız bu sitenin sayfalarını açar ------------------------------
-- Aynı kural bb-ortak.js içindeki bbLink'te. Kendi sayfalarımızın tam adresi sayfa adına kısalır, yoksa eski bildirim "okundu" yapılamaz. Boşaltılan bağlantılar geri alma için saklanır.
update public.notifications set link = coalesce(nullif(regexp_replace(link, '^https://(www\.)?bizdenbize\.com/?', '', 'i'), ''), 'index.html') where link ~* '^https://(www\.)?bizdenbize\.com(/|$)';
create table if not exists bb_yedek.baglantilar (id text primary key, link text not null);
insert into bb_yedek.baglantilar select n.id::text, n.link from public.notifications n
  where n.link !~* '^/?(gorus/)?[a-z0-9-]+(\.html)?([?#][\w\-=&%.~+/:]*)?$' on conflict do nothing;
update public.notifications n set link = null from bb_yedek.baglantilar b where b.id = n.id::text and n.link = b.link;

-- 5. "Mahallede Bugün": tanıtımın kime ait olduğu ve ücretli olup olmadığı -------------------
alter table public.community_news add column if not exists ref_id text, add column if not exists sponsored boolean not null default false;
select bb_yedek.genislet('community_news', 'community_news_kind_check', 'expert'), bb_yedek.genislet('community_news', 'community_news_kind_check', 'business'); -- "Uzman tanıtımı" ve "İşletme tanıtımı"

commit;

-- KONTROL (yalnız okur)
-- 0 satır gelmeli: sayılar doğru
select p.id from public.posts p where p.likes_count <> (select count(*) from public.post_likes l where l.post_id = p.id) or p.comments_count <> (select count(*) from public.comments c where c.post_id = p.id);
-- elle bakılacak eski satırlar: ad, şehir, etiket veya fotoğraf adresinde yazıya ait olmayan işaretler
select 'profiles' as tablo, p.id::text from public.profiles p where concat(p.first_name, p.last_name, p.city, p.avatar_url) ~ '[<>"]'
union all select 'posts', p.id::text from public.posts p where concat(p.city, array_to_string(p.tags, ''), array_to_string(p.image_urls, '')) ~ '[<>"]'
union all select 'comments', c.id::text from public.comments c where array_to_string(c.image_urls, '') ~ '[<>"]';
