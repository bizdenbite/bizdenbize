-- BizdenBize 60: vergi bilgilerini kaydetme
--
-- NE YAPAR   Form ve sohbet yalnız değişen alanları gönderir, veritabanı bunları var olanın içine ekler. Biri diğerinin yazdığını silmez.
-- NE YAPMAZ  Kayıtlı hiçbir vergi bilgisine dokunmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/60-vergi-geri-al.sql

begin;

-- Yalnız sunucu fonksiyonları için (sohbet). Üyeler aşağıdaki bb_tax_save'i kullanır.
create or replace function public.bb_tax_merge(p_user uuid, p_year integer, p_set jsonb, p_remove text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  if p_user is null then raise exception 'Önce giriş yapmalısın.'; end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then raise exception 'Vergi yılı geçerli değil.'; end if;
  if jsonb_typeof(coalesce(p_set, '{}')) <> 'object' then raise exception 'Bilgiler okunamadı. Lütfen sayfayı yenileyip yeniden dene.'; end if;
  insert into public.tax_returns as t (user_id, tax_year, data)
    values (p_user, p_year, (coalesce(p_set, '{}') || jsonb_build_object('tax_year', p_year)) - coalesce(p_remove, '{}'))
  on conflict (user_id, tax_year) do update set data = (t.data || excluded.data) - coalesce(p_remove, '{}')
  returning data into d;
  return d;
exception when check_violation then raise exception 'Bu yıl için çok fazla bilgi var. Lütfen uzun yazıları kısalt.';
end $$;

create or replace function public.bb_tax_save(p_year integer, p_set jsonb, p_remove text[] default '{}') returns jsonb
language sql security definer set search_path = '' as $$ select public.bb_tax_merge(public.bb_member(), p_year, p_set, p_remove) $$;

revoke all on function public.bb_tax_merge(uuid, integer, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.bb_tax_merge(uuid, integer, jsonb, text[]) to service_role;
revoke all on function public.bb_tax_save(integer, jsonb, text[]) from public, anon;
grant execute on function public.bb_tax_save(integer, jsonb, text[]) to authenticated;

commit;

-- KONTROL (yalnız okur): 2 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_tax_merge', 'bb_tax_save');
