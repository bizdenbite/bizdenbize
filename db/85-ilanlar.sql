-- BizdenBize 85: ikinci el ve konut ilanları
--
-- NE YAPAR   Yeni ve değişen ilanda: en fazla 5 fotoğraf, yalnız üyenin kendi klasöründen; geçerli sayılar; başlık ve açıklama için üst sınır.
--            Bir üyenin aynı anda en fazla 5 ilanı yayında olur (90-kapat.sql'den sonra bb_can_create_listing'in yerine).
--            Aynı iki üye her ilan için ayrı konuşma açabilir.
-- NE YAPMAZ  Var olan hiçbir ilanı veya konuşmayı değiştirmez. Eski sayfalar çalışmaya devam eder.
-- SIRA       80-koruma.sql'den sonra, 90-kapat.sql'den önce. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/85-ilanlar-geri-al.sql

begin;

create or replace function public.bb_check_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); o jsonb := '{}'; online int;
begin
  if me is null or coalesce(public.bb_is_admin(), false) then return new; end if; -- sunucu, yönetici
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  if new.active and coalesce(new.expires_at, 'infinity') > now()
     and not (coalesce((o ->> 'active')::boolean, false) and coalesce((o ->> 'expires_at')::timestamptz, 'infinity') > now()) then -- yeni, yeniden yayına alınan ya da süresi uzatılan
    perform pg_advisory_xact_lock(hashtext('ilan:' || me)); -- aynı anda gelen iki ilan sırayla sayılır
    select (select count(*) from public.classified_listings l where l.created_by = me and l.active and coalesce(l.expires_at, 'infinity') > now())
         + (select count(*) from public.emlak_listings l where l.created_by = me and l.active and coalesce(l.expires_at, 'infinity') > now()) into online;
    if online >= 5 then
      raise exception 'İlan sınırına ulaştın. Şu anda yayında 5 aktif ilanın var — düzenli ve yüksek sayıda ilan vermek artık kişisel değil ticari kullanım sayılıyor. Bir ilanını silince yeni ilan verebilirsin. İşletme olarak devam etmek istersen bize yaz: bizdenbize.com/iletisim.html';
    end if;
  end if;

  if cardinality(new.photos) > 5 then raise exception 'En fazla 5 fotoğraf ekleyebilirsin.'; end if;
  if exists (select 1 from unnest(new.photos) p where not coalesce(o -> 'photos' ? p, false) -- eski adresler kalabilir
     and (p ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/listing-photos/' || me || '/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$')) is not true) then
    raise exception 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.';
  end if;
  if exists (select 1 from jsonb_each_text(to_jsonb(new)) f
     where case when f.key in ('price', 'nebenkosten', 'kaution', 'size_sqm') then f.value::numeric not between 0 and 99999999 end) then
    raise exception 'Bu sayı geçerli değil. Yalnız rakam yaz, örneğin 1.200';
  end if;
  if length(new.description) > 5000 and new.description is distinct from o ->> 'description' then raise exception 'Açıklama çok uzun. En fazla 5000 harf olabilir.'; end if;
  if exists (select 1 from jsonb_each_text(to_jsonb(new) - 'description' - 'photos') f where length(f.value) > 200 and f.value is distinct from o ->> f.key) then
    raise exception 'Başlık ve öteki alanlar en fazla 200 harf olabilir.';
  end if;
  return new;
end $$;
revoke all on function public.bb_check_listing() from public, anon, authenticated;

-- Adı bb_guard'dan sonra gelmeli: tarih ve durum önce orada düzelir, sonra burada sayılır
drop trigger if exists bb_listing on public.classified_listings;
create trigger bb_listing before insert or update on public.classified_listings for each row execute function public.bb_check_listing();
drop trigger if exists bb_listing on public.emlak_listings;
create trigger bb_listing before insert or update on public.emlak_listings for each row execute function public.bb_check_listing();

-- Konuşmalar: "listing_id" artık classified_listings veya emlak_listings numarasıdır, eski "listings" tablosuna bağlı değildir.
-- İkinci bir ilan için ikinci konuşma açılabilir; aynı konuşmanın iki kez açılmasını 80-koruma.sql önler (bb_check_conversation).
do $$ declare r record; begin
  for r in select c.conname from pg_constraint c where c.conrelid = 'public.conversations'::regclass and (
      (c.contype = 'f' and c.confrelid = to_regclass('public.listings'))
      or (c.contype = 'u' and (select array_agg(a.attname::text order by a.attname) from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey)) = array['participant_1', 'participant_2'])) loop
    execute format('alter table public.conversations drop constraint %I', r.conname);
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): iki satır "bb_listing", sonra boş liste beklenir
select tgrelid::regclass::text as tablo, tgname as koruma from pg_trigger where tgname = 'bb_listing' and tgrelid in ('public.classified_listings'::regclass, 'public.emlak_listings'::regclass) order by 1;
select conname as kalan_kural from pg_constraint where conrelid = 'public.conversations'::regclass and (contype = 'u' or confrelid = to_regclass('public.listings'));
