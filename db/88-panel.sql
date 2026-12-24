-- BizdenBize 88: kütüphane ve yönetim paneli
--
-- NE YAPAR   Kütüphaneyi (resources) her yönetici görür ve düzenler; yayında olmayan kaynaklar da panelde listelenir. Kaynağın bağlantısı tam bir https:// adresi ya da kendi sayfamız (/sayfa.html) olur.
-- NE YAPMAZ  Hiçbir kaynağı silmez veya değiştirmez, hiçbir izni kapatmaz. Eski sayfalar çalışmaya devam eder.
-- SIRA       50-yonetim.sql'den sonra, yeni admin.html'den önce. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/88-panel-geri-al.sql

begin;

do $$ declare ids text; begin
  select string_agg(r.id::text, ', ' order by r.id) into ids from public.resources r where r.url !~* '^(https://[^\s"<>]+|/[a-z0-9-]+\.html([?#][\w=&%.-]*)?)$';
  if ids is not null then raise exception 'Önce şu kaynakların bağlantısını düzelt, https:// ile başlamalı ya da /sayfa.html olmalı: %', ids; end if;
end $$;
alter table public.resources drop constraint if exists bb_resources_url;
alter table public.resources add constraint bb_resources_url check (url ~* '^(https://[^\s"<>]+|/[a-z0-9-]+\.html([?#][\w=&%.-]*)?)$');

grant select, insert, update, delete on public.resources to authenticated;
do $$ declare seq text := pg_get_serial_sequence('public.resources', 'id'); begin
  if seq is not null then execute format('grant usage, select on sequence %s to authenticated', seq); end if;
end $$;
drop policy if exists bb_resources_admin on public.resources;
create policy bb_resources_admin on public.resources for all to authenticated using ((select public.bb_is_admin())) with check ((select public.bb_is_admin()));

commit;

-- KONTROL (yalnız okur): 0 olmalı
select count(*) as bozuk_baglanti from public.resources where url !~* '^(https://|/[a-z0-9-]+\.html)';
