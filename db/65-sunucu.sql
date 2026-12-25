-- BizdenBize 65: sunucu fonksiyonlarının ihtiyaçları
--
-- NE YAPAR   E-posta, bülten, fiyat tahmini ve iletişim formu için gerçek bir sınır (saatte kaç kez) ve AbiBOT cevap veremeyince hakkın geri verilmesi. AbiBOT'un günlük sayacını yalnız sunucu ilerletir.
-- NE YAPMAZ  Sayfaların kullandığı hiçbir izni kapatmaz. Sınır tablosunda ad, e-posta veya IP adresi durmaz: yalnız geri çevrilemeyen bir özet, iki gün.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/65-sunucu-geri-al.sql

begin;

create table if not exists public.rate_limits (key text not null, window_start timestamptz not null, hits integer not null default 0, primary key (key, window_start));
alter table public.rate_limits enable row level security; -- kural yok: yalnız sunucu
revoke all on public.rate_limits from public, anon, authenticated;

-- true = izin var. Örnek: bb_rate_limit('mail:contact:<ip>', 5, 60) saatte 5
create or replace function public.bb_rate_limit(p_key text, p_max integer, p_minutes integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / (p_minutes * 60)) * p_minutes * 60); n int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (encode(sha256(convert_to(current_date::text || p_key, 'utf8')), 'hex'), w, 1)
    on conflict (key, window_start) do update set hits = r.hits + 1 returning hits into n;
  if random() < 0.02 then delete from public.rate_limits r where r.window_start < now() - interval '2 days'; end if;
  return n <= p_max;
end $$;

-- Cevap üretilemezse günlük hak geri gelir
create or replace function public.bb_abibot_refund(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set daily_prompts_used = daily_prompts_used - 1
    where id = p_user and daily_prompts_used > 0 and daily_prompts_reset_at::date = (now() at time zone 'Europe/Berlin')::date;
end $$;

-- İletişim formu: aynı yerden saatte en fazla 5, bütün siteden saatte en fazla 60 mesaj
create or replace function public.bb_check_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
declare h jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
begin
  if h is null then return new; end if; -- sunucu
  if not public.bb_rate_limit('contact:' || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for', ''), 5, 60) or not public.bb_rate_limit('contact', 60, 60) then
    raise exception 'Kısa sürede çok fazla mesaj geldi. Lütfen bir saat sonra yeniden dene.';
  end if;
  return new;
end $$;
drop trigger if exists bb_check on public.contact_messages;
create trigger bb_check before insert on public.contact_messages for each row execute function public.bb_check_contact();

revoke all on function public.bb_rate_limit(text, integer, integer), public.bb_abibot_refund(uuid), public.bb_check_contact() from public, anon, authenticated;
grant execute on function public.bb_rate_limit(text, integer, integer), public.bb_abibot_refund(uuid) to service_role;
-- AbiBOT'un günlük sayacını yalnız sunucu ilerletir
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_catalog.pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('abibot_consume_request', 'abibot_consume_prompt') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): 3 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_rate_limit', 'bb_abibot_refund', 'bb_check_contact');
