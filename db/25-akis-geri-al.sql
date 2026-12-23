-- BizdenBize 25: geri alma
--
-- NE YAPAR   25-akis.sql ile gelen her şeyi kaldırır. Eski sayaçlar ve boşaltılan bildirim bağlantıları aynen geri gelir.
-- NE YAPMAZ  Hiçbir satırı silmez. Yeniden sayılan sayılar doğru oldukları için kalır, community_news içindeki yeni sütunlar da.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;
drop trigger if exists bb_count_reactions on public.post_likes;
drop trigger if exists bb_count_reactions on public.comments;
drop trigger if exists bb_check_post on public.posts;
drop trigger if exists bb_check_post on public.comments;
drop function if exists public.bb_feed(text, text, text, timestamptz, uuid, integer), public.bb_count_reactions(), public.bb_check_post();
drop index if exists public.bb_posts_newest, public.bb_posts_of_member, public.bb_comments_of_post, public.bb_bookmarks_of_member, public.bb_follows_of_member;
do $$ declare r record; begin
  for r in select * from bb_yedek.tetikler loop
    execute format('drop trigger if exists %I on %s', r.ad, r.tablo); execute r.metin;
  end loop;
  delete from bb_yedek.tetikler;
end $$;
update public.notifications n set link = b.link from bb_yedek.baglantilar b where b.id = n.id::text and n.link is null;
delete from bb_yedek.baglantilar;
commit;
