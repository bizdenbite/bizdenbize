-- BizdenBize 80: üyenin kendisi yazamayacağı alanlar
--
-- NE YAPAR   Onay durumu, rozet, puan, sayaç ve süre gibi alanları yalnız yönetici ve sunucu değiştirir. Üye başka bir değer
--            gönderirse eski değer kalır, kayıt yine de yapılır. Onaylı ya da reddedilmiş bir ilan veya etkinlik önemli bir yeri değişince yeniden onaya düşer.
-- NE YAPMAZ  Var olan hiçbir satırı değiştirmez. Eski sayfalar çalışmaya devam eder.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/80-koruma-geri-al.sql

begin;

-- Genel koruma. Yazılış:  'alan=değer' yeni kayıtta bu değer, değişiklikte eskisi kalır  ·  'alan' değişiklikte eskisi kalır
--                         '?a,b,c'     bunlardan biri değişirse onaylı ya da reddedilmiş kayıt yeniden 'pending' olur
--                         '+a,b,c'     değişiklikte yalnız bunlar değişebilir, listede olmayan her alan eskisi gibi kalır
create or replace function public.bb_guard() returns trigger
language plpgsql set search_path = '' as $$
declare n jsonb := to_jsonb(new); o jsonb; a text; c text; again boolean := false;
begin
  if current_user not in ('authenticated', 'anon') or coalesce(public.bb_is_admin(), false) then return new; end if;
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  foreach a in array tg_argv loop
    if left(a, 1) = '?' then
      if tg_op = 'UPDATE' then
        foreach c in array string_to_array(substr(a, 2), ',') loop again := again or (n -> c) is distinct from (o -> c); end loop;
      end if;
      continue;
    elsif left(a, 1) = '+' then
      if tg_op = 'UPDATE' then n := o || (select jsonb_object_agg(k, n -> k) from unnest(string_to_array(substr(a, 2), ',')) k where n ? k); end if;
      continue;
    end if;
    c := split_part(a, '=', 1);
    if not n ? c then continue; end if; -- bu veritabanında böyle bir alan yok
    if tg_op = 'UPDATE' then
      if c = 'status' and o ->> c in ('approved', 'pending', 'rejected') and n ->> c in ('pending', 'removed') then continue; end if; -- onaya (yeniden) göndermek ve yayından çekmek serbest
      n := jsonb_set(n, array[c], o -> c);
    elsif position('=' in a) > 0 then n := jsonb_set(n, array[c], coalesce(to_jsonb(nullif(split_part(a, '=', 2), 'null')), 'null'));
    elsif c = 'created_at' then n := jsonb_set(n, array[c], to_jsonb(now()));
    elsif c = 'expires_at' then n := jsonb_set(n, array[c], to_jsonb(now() + interval '60 days')); end if;
  end loop;
  if tg_op = 'UPDATE' and o ? 'id' then n := jsonb_set(n, '{id}', o -> 'id'); end if;
  if again and o ->> 'status' in ('approved', 'rejected') then n := jsonb_set(n, '{status}', '"pending"'); end if;
  return jsonb_populate_record(new, n);
end $$;

-- Yönetici, koda yazılmış bir üye numarasından değil, üyelikteki yönetici işaretinden tanınır: ikinci bir yönetici de üye engelleyebilir
select bb_yedek.sakla('bb_is_admin', false), bb_yedek.sakla('guard_profile_privileged_columns', false);
create or replace function public.bb_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
$$;
do $$ declare d text := pg_get_functiondef(to_regprocedure('public.guard_profile_privileged_columns()')); begin
  if d is not null then execute regexp_replace(d, 'auth\.uid\(\) = ''[0-9a-f-]{36}''::uuid', 'public.bb_is_admin()'); end if;
end $$;

-- Üyelik: yalnız kendi hesabını dondurup açabilir (approved ↔ deactivated)
create or replace function public.bb_guard_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.bb_is_admin(), false) and new.status is distinct from old.status
     and not (old.status = 'approved' and new.status = 'deactivated') and not (old.status = 'deactivated' and new.status = 'approved') then
    new.status := old.status;
  end if;
  return new;
end $$;

-- Ad, şehir ve tanıtım: işaretler temizlenir, çok uzunu kısaltılır, kimse bunun için geri çevrilmez. Profil resmi yalnız üyenin kendi klasöründen.
create or replace function public.bb_check_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  new.first_name := left(trim(regexp_replace(new.first_name, '[<>"]', '', 'g')), 60);
  new.last_name := left(trim(regexp_replace(new.last_name, '[<>"]', '', 'g')), 60);
  new.city := left(trim(regexp_replace(new.city, '[<>"]', '', 'g')), 80);
  new.country := left(trim(regexp_replace(new.country, '[<>"]', '', 'g')), 60);
  new.bio := left(new.bio, 2000);
  if tg_op = 'INSERT' or new.username is distinct from old.username then -- boş ad "yok" demektir; eski ad olduğu gibi kalır
    new.username := nullif(left(regexp_replace(new.username, '[<>"@[:space:]]', '', 'g'), 40), '');
  end if;
  if new.avatar_url is not null and (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
     and not public.bb_own_file(new.avatar_url, 'avatars', new.id::text) then
    raise exception 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.';
  end if;
  return new;
end $$;

-- "Telefon doğrulandı" yalnız SMS ile gerçekten doğrulanan numarada yazar
create or replace function public.bb_phone_confirmed(p_phone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select to_jsonb(u) ->> 'phone_confirmed_at' is not null and regexp_replace(u.phone, '\D', '', 'g') = regexp_replace(p_phone, '\D', '', 'g')
    from auth.users u where u.id = auth.uid() and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 8), false)
$$;
create or replace function public.bb_guard_expert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') or coalesce(public.bb_is_admin(), false) then return new; end if;
  new.phone_verified := public.bb_phone_confirmed(new.phone);
  new.categories := array(select c from unnest(new.categories) c where c = any (array['legal', 'visa', 'medical', 'tax', 'housing', 'employment', 'school', 'insurance', 'migration'])); -- yalnız sitedeki konular
  if not new.phone_verified then new.phone_verified_at := null; elsif tg_op = 'INSERT' or not coalesce(old.phone_verified, false) then new.phone_verified_at := now(); end if;
  return new;
end $$;

-- Tablo → korunan alanlar
do $$
declare r record;
begin
  for r in select * from (values
    ('profiles', array['+first_name,last_name,username,bio,city,country,avatar_url,languages,interests,onboarding_completed,updated_at,status', 'is_admin=false', 'is_premium=false', 'is_verified=false', 'expert_credits=0', 'abibot_credits=0', 'total_credits_purchased=0', 'free_review_used=false', 'last_probono_at=null',
       'daily_prompts_used=0', 'daily_prompts_date=null', 'daily_prompts_reset_at=null', 'email=null']),
    ('experts', array['+title,bio,field,categories,languages,website,address,phone,phone_verified,phone_verified_at,whatsapp_enabled,whatsapp_number,whatsapp_consent,offers_probono,probono_slots_total,free_consult,free_consult_note,updated_at', 'status=pending', 'is_active=false', 'is_verified=false', 'rating=0', 'response_count=0', 'avg_response_hours=null', 'probono_slots_used=0', 'stripe_ready=false', 'stripe_account_id=null', '?title,categories']),
    ('businesses', array['status=pending', 'is_verified=false', 'is_featured=false', 'rating=0', 'review_count=0', 'claim_status=unclaimed', 'claimed_by=null', 'claimed_at=null', 'source=null', 'created_by', 'created_at', '?name,address,phone,website']),
    ('events', array['status=pending', 'is_featured=false', 'rsvp_count=0', 'created_at', '?title,description,venue,city,event_date,event_note,registration_url,link_url,organizer_name,organizer_info,contact_info,agenda,target_audience']),
    ('webinars', array['status=pending', 'host_type=community', 'kind=upcoming', 'is_featured=false', 'recording_url=null', 'created_at', '?title,description,topic,host_name,event_date,event_time']),
    ('jobs', array['status=pending', 'is_featured=false', 'expires_at', 'created_at', '?title,description,company,contact_name,salary,email,whatsapp,website']),
    ('tutors', array['status=pending', 'verified=false', 'featured=false', 'rating=0', 'review_count=0', 'expires_at', 'created_at', '?name,subject,description,city,contact,price_label']),
    ('swap_offers', array['status=pending', 'verified=false', 'featured=false', 'expires_at', 'created_at', '?city,destination,description']),
    ('seeker_requests', array['expires_at', 'created_at']), ('emlak_listings', array['featured=false', 'expires_at', 'created_at']), ('classified_listings', array['featured=false', 'expires_at', 'created_at']),
    ('doctors', array['active=false', 'verified=false', 'rating=null', 'review_count=0', 'reviews=0', 'created_at']),
    ('posts', array['likes_count=0', 'comments_count=0', 'is_pinned=false', 'created_at']), ('comments', array['post_id', 'created_at']),
    ('messages', array['is_read=false', 'conversation_id', 'sender_id', 'content', 'created_at']), ('notifications', array['user_id', 'type', 'title', 'body', 'link', 'created_at']),
    ('business_reviews', array['helpful_count=0', 'business_id', 'created_at']),
    ('blog_submissions', array['status=new', 'admin_note=null', 'reviewed_at=null', 'reviewed_by=null', 'post_id=null']), ('suggestions', array['status=new']), ('contact_messages', array['status=new']),
    ('deletion_requests', array['status=pending', 'reviewed_at=null'])
  ) as x(t, args) loop
    if to_regclass('public.' || r.t) is null then continue; end if;
    execute format('drop trigger if exists bb_guard on public.%I', r.t);
    execute format('create trigger bb_guard before insert or update on public.%I for each row execute function public.bb_guard(%s)', r.t, (select string_agg(quote_literal(a), ', ') from unnest(r.args) a));
  end loop;
end $$;

-- Bunların işini artık bb_guard ve bb_last_message yapar. İkisi birden çalışınca eskisi, "yeniden onaya düşer" kuralını ve kısaltılmış son mesajı geri çevirirdi.
select bb_yedek.tetik_sakla('public.experts', 'experts_guard_trg'), bb_yedek.tetik_sakla('public.swap_offers', 'swap_offers_guard_trg'), bb_yedek.tetik_sakla('public.messages', 'trg_touch_conversation_on_message');

drop trigger if exists bb_guard_profile on public.profiles;
create trigger bb_guard_profile before update on public.profiles for each row execute function public.bb_guard_profile();
drop trigger if exists bb_check_profile on public.profiles;
create trigger bb_check_profile before insert or update of first_name, last_name, username, city, country, bio, avatar_url on public.profiles for each row execute function public.bb_check_profile();
drop trigger if exists bb_guard_expert on public.experts;
create trigger bb_guard_expert before insert or update on public.experts for each row execute function public.bb_guard_expert();

-- Üye, henüz işlenmemiş kendi silme talebini geri alabilir (profile.html)
grant delete on public.deletion_requests to authenticated;
drop policy if exists bb_withdraw on public.deletion_requests;
create policy bb_withdraw on public.deletion_requests for delete to authenticated using (user_id = (select auth.uid()) and coalesce(status, 'pending') = 'pending');

-- Etkinliğin günü, saati veya yeri değişince kayıtlı üyelere haber gider
create or replace function public.bb_event_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
    select r.user_id, 'event_changed', 'Kayıtlı olduğun etkinlik değişti', left(new.title, 120) || ': yeni gün, saat veya yer için etkinlik sayfasına bak.', 'event-detail.html?id=' || new.id
    from public.event_registrations r where r.event_id = new.id and r.user_id is distinct from auth.uid();
  return null;
end $$;
drop trigger if exists bb_event_changed on public.events;
create trigger bb_event_changed after update on public.events for each row
  when (old.event_date is distinct from new.event_date or old.event_note is distinct from new.event_note or old.venue is distinct from new.venue or old.city is distinct from new.city)
  execute function public.bb_event_changed();

-- Üye kendi etkinliğini her zaman kaydedebilir: durumunu yukarıdaki koruma belirler
drop policy if exists bb_events_own on public.events;
create policy bb_events_own on public.events for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

-- Onaylı etkinlik veya webinarın toplantı linki değişirse ya da sonradan eklenirse yeniden onaya düşer; işletme fotoğrafı değişince yöneticiye haber gider
create or replace function public.bb_link_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(public.bb_is_admin(), false) then return null; end if;
  if tg_table_name = 'webinar_links' then
    update public.webinars set status = 'pending' where id = new.webinar_id and status = 'approved';
  else
    update public.events set status = 'pending' where id = new.event_id and status = 'approved';
  end if;
  return null;
end $$;
drop trigger if exists bb_link_changed on public.webinar_links;
create trigger bb_link_changed after update on public.webinar_links for each row when (old.meeting_link is distinct from new.meeting_link) execute function public.bb_link_changed();
drop trigger if exists bb_link_added on public.webinar_links;
create trigger bb_link_added after insert on public.webinar_links for each row execute function public.bb_link_changed();
drop trigger if exists bb_link_added on public.event_meeting_links;
create trigger bb_link_added after insert on public.event_meeting_links for each row execute function public.bb_link_changed();
drop trigger if exists bb_link_changed on public.event_meeting_links;
create trigger bb_link_changed after update on public.event_meeting_links for each row when (old.meeting_url is distinct from new.meeting_url) execute function public.bb_link_changed();

create or replace function public.bb_photo_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not coalesce(public.bb_is_admin(), false) and new.status = 'approved' then
    perform public.bb_notify_admins('content_changed', 'İşletme fotoğrafı değişti', new.name, 'business-detail.html?id=' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists bb_photo_changed on public.businesses;
create trigger bb_photo_changed after update on public.businesses for each row
  when (old.image_url is distinct from new.image_url or old.logo_url is distinct from new.logo_url) execute function public.bb_photo_changed();

-- İşletme fotoğrafı yalnız kaydedenin kendi klasöründen (ya da eski sayfanın koyduğu <işletme kimliği>.jpg)
create or replace function public.bb_check_business() returns trigger
language plpgsql set search_path = '' as $$
declare o jsonb := '{}'; f record;
begin
  if current_user not in ('authenticated', 'anon') or coalesce(public.bb_is_admin(), false) then return new; end if;
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  for f in select * from jsonb_each_text(to_jsonb(new)) x (k, v) where x.k in ('image_url', 'logo_url') and x.v <> '' and x.v is distinct from o ->> x.k loop
    if not (public.bb_own_file(f.v, 'business-photos', auth.uid()::text) or public.bb_own_file(f.v, 'business-photos', new.id::text)) then raise exception 'Bu fotoğraf eklenemedi. Lütfen yeniden seç.'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists bb_check_business on public.businesses;
create trigger bb_check_business before insert or update on public.businesses for each row execute function public.bb_check_business();

-- Yeni işletme: kendi işletmesi (sahibi yazılı) ya da öneri (sahipsiz, yalnız "öneren" yazılı). Aynı anda en fazla on öneri bekler, onaylanınca önerene haber gider.
drop policy if exists bb_new_business on public.businesses;
create policy bb_new_business on public.businesses for insert to authenticated with check (created_by = (select auth.uid()) and (owner_id is null or owner_id = (select auth.uid())) and (select public.bb_is_approved()));
create or replace function public.bb_suggestion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    perform public.bb_notify(new.created_by, 'verification', 'Önerdiğin işletme yayında', new.name, 'business-detail.html?id=' || new.id);
    return null;
  end if;
  if auth.uid() is null or coalesce(public.bb_is_admin(), false) then return new; end if; -- sunucu, yönetici
  if (select count(*) from public.businesses b where b.created_by = auth.uid() and b.owner_id is null and b.status = 'pending') >= 10 then
    raise exception 'İncelenmeyi bekleyen on önerin var. Önce onların sonucunu bekle.';
  end if;
  return new;
end $$;
drop trigger if exists bb_suggestion on public.businesses;
create trigger bb_suggestion before insert on public.businesses for each row when (new.owner_id is null) execute function public.bb_suggestion();
drop trigger if exists bb_suggestion_online on public.businesses;
create trigger bb_suggestion_online after update of status on public.businesses for each row
  when (old.status = 'pending' and new.status = 'approved' and new.owner_id is null and new.created_by is not null) execute function public.bb_suggestion();

-- Engellenen üyenin açık oturumları biter. Yeniden giriş yapınca engelin sebebini görür.
create or replace function public.bb_member_banned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions s where s.user_id = new.id;
  return null;
exception when others then return null; -- engelleme bu yüzden asla başarısız olmasın
end $$;
drop trigger if exists bb_member_banned on public.profiles;
create trigger bb_member_banned after update on public.profiles for each row when (new.status = 'banned' and old.status is distinct from new.status) execute function public.bb_member_banned();

-- Mesajlar: engel, kapalı hesap, günlük sınır, uzunluk
create or replace function public.bb_check_pair(p_other uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.bb_member();
begin
  if exists (select 1 from public.blocked_users b where b.blocker_id = me and b.blocked_id = p_other) then raise exception 'Bu üyeyi engelledin. Yazmak için önce engeli kaldır.'; end if;
  if exists (select 1 from public.blocked_users b where b.blocker_id = p_other and b.blocked_id = me) then raise exception 'Bu üyeye mesaj gönderemezsin.'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_other and p.status = 'approved') then raise exception 'Bu üyenin hesabı şu anda kapalı. Mesaj gönderilemedi.'; end if;
end $$;

create or replace function public.bb_check_conversation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if; -- sunucu
  if me not in (new.participant_1, new.participant_2) or new.participant_1 = new.participant_2 then raise exception 'Bu konuşma açılamadı.'; end if;
  perform public.bb_check_pair(case when new.participant_1 = me then new.participant_2 else new.participant_1 end);
  if exists (select 1 from public.conversations c where least(c.participant_1, c.participant_2) = least(new.participant_1, new.participant_2)
       and greatest(c.participant_1, c.participant_2) = greatest(new.participant_1, new.participant_2) and c.listing_id is not distinct from new.listing_id) then
    raise exception 'Bu konuşma zaten var. Sayfayı yenile.';
  end if;
  if (select count(*) from public.conversations c where c.participant_1 = me and c.created_at > now() - interval '1 day') >= 10 then
    raise exception 'Bir günde en fazla 10 yeni konuşma açabilirsin. Yarın devam edebilirsin.';
  end if;
  new.participant_2 := case when new.participant_1 = me then new.participant_2 else new.participant_1 end;
  new.participant_1 := me; -- açan her zaman birinci: günlük sınır buna bakar
  new.created_at := now(); new.last_message := null; new.last_message_at := now();
  return new;
end $$;

create or replace function public.bb_check_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.conversations;
begin
  if auth.uid() is null then return new; end if; -- sunucu
  select x.* into c from public.conversations x where x.id = new.conversation_id and new.sender_id in (x.participant_1, x.participant_2) and new.sender_id = auth.uid();
  if not found then raise exception 'Bu konuşmaya yazamazsın.'; end if;
  if length(trim(coalesce(new.content, ''))) = 0 then raise exception 'Mesaj boş.'; end if;
  if length(new.content) > 4000 then raise exception 'Mesaj en fazla 4000 harf olabilir.'; end if;
  perform public.bb_check_pair(case when c.participant_1 = new.sender_id then c.participant_2 else c.participant_1 end);
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 hour') >= 200 then raise exception 'Çok hızlı yazıyorsun. Biraz sonra devam edebilirsin.'; end if;
  return new;
end $$;

-- Konuşma listesindeki son mesaj: sunucu yazar, üye konuşmayı kendisi değiştiremez
create or replace function public.bb_last_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations c set last_message = left(new.content, 200), last_message_at = new.created_at where c.id = new.conversation_id;
  return null;
end $$;
revoke all on function public.bb_last_message() from public, anon, authenticated;
drop trigger if exists bb_last_message on public.messages;
create trigger bb_last_message after insert on public.messages for each row execute function public.bb_last_message();

drop trigger if exists bb_check on public.conversations;
create trigger bb_check before insert on public.conversations for each row execute function public.bb_check_conversation();
drop trigger if exists bb_check on public.messages;
create trigger bb_check before insert on public.messages for each row execute function public.bb_check_message();

-- Günde en fazla 20 yeni takip: mahallem.html bu sınırı 42501 koduyla anlatıyor
create or replace function public.bb_check_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or coalesce(public.bb_is_admin(), false) then return new; end if; -- sunucu ve yönetici
  perform pg_advisory_xact_lock(hashtext('takip:' || me)); -- aynı anda gelen istekler sırayla sayılır
  new.created_at := now();
  if (select count(*) from public.follows f where f.follower_id = me and f.created_at > now() - interval '1 day') >= 20 then
    raise exception 'Bir günde en fazla 20 kişiyi takip edebilirsin.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists bb_check on public.follows;
create trigger bb_check before insert on public.follows for each row execute function public.bb_check_follow();
revoke all on function public.bb_check_follow() from public, anon, authenticated;

revoke all on function public.bb_check_pair(uuid), public.bb_check_conversation(), public.bb_check_message() from public, anon, authenticated;
revoke all on function public.bb_guard(), public.bb_guard_profile(), public.bb_check_profile(), public.bb_guard_expert(), public.bb_event_changed(), public.bb_link_changed(), public.bb_photo_changed(), public.bb_suggestion(), public.bb_member_banned() from public, anon, authenticated;
revoke all on function public.bb_phone_confirmed(text) from public, anon;
grant execute on function public.bb_phone_confirmed(text) to authenticated;

commit;

-- KONTROL (yalnız okur): korunan tablolar
select tgrelid::regclass::text as tablo from pg_trigger where tgname = 'bb_guard' order by 1;
