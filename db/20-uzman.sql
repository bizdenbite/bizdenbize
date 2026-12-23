-- BizdenBize 20: uzmana soru
--
-- NE YAPAR   Soru sorma, üstlenme, atama, cevaplama ve puanlama tek tek fonksiyonla yapılır. Bildirimleri de fonksiyon yazar.
--            Yeni başvuruda yöneticiye, kararda uzmana haber gider. Bir üyenin tek uzman profili olur.
-- NE YAPMAZ  Hiçbir satırı silmez, hiçbir izni kapatmaz.
-- SIRA       10-temel.sql'den sonra. Önce sandbox, sonra canlı. Birden çok kez çalıştırılabilir.
-- GERİ ALMA  db/20-uzman-geri-al.sql
--
-- Bir sorunun yolu:  havuzda (expert_id boş) → uzman üstlenmek ister (claim_status pending) → yönetici onaylar (assigned) → cevap (answered) → puan
--                    ya da doğrudan bir uzmana sorulur (claim_status boş) → cevap → puan

begin;

create or replace function public.bb_my_expert() returns uuid -- onaylı ve açık uzman profilim, yoksa durur
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select e.id into v from public.experts e where e.profile_id = public.bb_member() and e.is_active and coalesce(e.status, 'approved') = 'approved' limit 1;
  if v is null then raise exception 'Bunun için onaylı bir uzman profili gerekiyor.'; end if;
  return v;
end $$;

create or replace function public.bb_ask_expert(p_category text, p_question text, p_expert uuid default null, p_abibot_answer text default null,
  p_language text default 'tr', p_probono boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); q text := trim(coalesce(p_question, '')); v_id uuid; v_to uuid;
begin
  perform 1 from public.profiles p where p.id = me for no key update; -- iki pencereden aynı anda sorulursa sınır yine geçerli
  if length(q) < 20 then raise exception 'Sorunu biraz daha ayrıntılı yaz (en az 20 harf).'; end if;
  if length(q) > 4000 then raise exception 'Soru çok uzun. En fazla 4000 harf olabilir.'; end if;
  if coalesce(p_category, '') !~ '^[a-z_]{2,40}$' then raise exception 'Lütfen bir konu seç.'; end if;
  if (select count(*) from public.expert_reviews r where r.user_id = me and r.status in ('pending', 'assigned', 'in_review')) >= 3 then
    raise exception 'Cevap bekleyen üç sorun var. Biri cevaplanınca yeni soru sorabilirsin.';
  end if;
  if p_expert is not null then
    select e.profile_id into v_to from public.experts e where e.id = p_expert and e.is_active and coalesce(e.status, 'approved') = 'approved';
    if v_to is null then raise exception 'Bu uzman şu an soru almıyor. Sorunu uzman ekibimize bırakabilirsin.'; end if;
    if v_to = me then raise exception 'Kendine soru soramazsın.'; end if;
  end if;
  if p_probono then
    if exists (select 1 from public.profiles p where p.id = me and p.last_probono_at > now() - interval '60 days') then raise exception 'Gönüllü desteği 60 günde bir kullanabilirsin.'; end if;
    update public.profiles set last_probono_at = now() where id = me;
  end if;
  insert into public.expert_reviews (user_id, expert_id, category, language, question, abibot_answer, status, credits_charged, is_probono, assigned_at)
    values (me, p_expert, p_category, case when p_language = 'de' then 'de' else 'tr' end, q, nullif(left(p_abibot_answer, 8000), ''), 'pending', 0, coalesce(p_probono, false),
      case when p_expert is not null then now() end)
    returning id into v_id;
  perform public.bb_notify(me, 'expert_assigned', 'Sorun uzmana iletildi', 'Cevap gelince burada haber vereceğiz.', 'abibot.html?review=' || v_id);
  if v_to is not null then perform public.bb_notify(v_to, 'new_review_request', 'Sana yeni bir soru var', left(q, 140), 'expert-profile.html?id=' || p_expert);
  else perform public.bb_notify_admins('new_review_request', 'Havuzda yeni bir soru var', left(q, 140), 'expert-panel.html'); end if;
  return jsonb_build_object('id', v_id, 'charged', 0, 'credits', (select coalesce(p.expert_credits, 0) from public.profiles p where p.id = me));
end $$;

create or replace function public.bb_question_pool()
returns table (id uuid, category text, language text, question text, abibot_answer text, is_probono boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_expert uuid := public.bb_my_expert();
begin
  return query select r.id, r.category, r.language, r.question, r.abibot_answer, r.is_probono, r.created_at
    from public.expert_reviews r join public.experts e on e.id = v_expert
    where r.expert_id is null and r.status = 'pending' and r.user_id <> e.profile_id
      and (coalesce(cardinality(e.categories), 0) = 0 or r.category = any (e.categories))
    order by r.created_at limit 100;
end $$;

create or replace function public.bb_claim_question(p_review uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_expert uuid := public.bb_my_expert();
begin
  update public.expert_reviews r set expert_id = v_expert, claim_status = 'pending' from public.experts e
    where r.id = p_review and e.id = v_expert and r.expert_id is null and r.status = 'pending' and r.user_id <> e.profile_id
      and (coalesce(cardinality(e.categories), 0) = 0 or r.category = any (e.categories));
  if not found then raise exception 'Bu soruyu şu an üstlenemezsin. Başka bir uzman almış olabilir.'; end if;
  perform public.bb_notify_admins('expert_claim', 'Bir uzman bir soruyu üstlenmek istiyor', 'Onayını bekliyor.', 'expert-panel.html');
end $$;

create or replace function public.bb_decide_claim(p_review uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to uuid; v_expert uuid;
begin
  perform public.bb_admin();
  select e.profile_id, e.id into v_to, v_expert from public.expert_reviews r join public.experts e on e.id = r.expert_id where r.id = p_review and r.claim_status = 'pending' for update of r;
  if not found then raise exception 'Bu soruda bekleyen bir talep yok. Sayfayı yenile.'; end if;
  if p_approve then
    update public.expert_reviews set claim_status = 'approved', status = 'assigned', assigned_at = now() where id = p_review;
    perform public.bb_notify(v_to, 'expert_claim', 'Talebin onaylandı', 'Soruyu şimdi cevaplayabilirsin.', 'expert-profile.html?id=' || v_expert);
  else
    update public.expert_reviews set claim_status = null, expert_id = null, status = 'pending' where id = p_review;
    perform public.bb_notify(v_to, 'expert_claim', 'Bu soru sana verilmedi', 'Havuzdaki diğer sorulara bakabilirsin.', 'expert-profile.html?id=' || v_expert);
  end if;
end $$;

create or replace function public.bb_assign_question(p_review uuid, p_expert uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_to uuid;
begin
  perform public.bb_admin();
  select e.profile_id into v_to from public.experts e where e.id = p_expert and e.is_active and coalesce(e.status, 'approved') = 'approved';
  if v_to is null then raise exception 'Bu uzman bulunamadı ya da kapalı.'; end if;
  update public.expert_reviews set expert_id = p_expert, status = 'assigned', claim_status = 'approved', assigned_at = now()
    where id = p_review and status in ('pending', 'assigned', 'in_review') and user_id <> v_to;
  if not found then raise exception 'Bu soru artık atanamıyor. Sayfayı yenile.'; end if;
  perform public.bb_notify(v_to, 'new_review_request', 'Sana bir soru atandı', 'Cevabını bekliyor.', 'expert-profile.html?id=' || p_expert);
end $$;

create or replace function public.bb_answer_question(p_review uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); a text := trim(coalesce(p_answer, '')); r public.expert_reviews;
begin
  if length(a) < 20 then raise exception 'Cevap çok kısa (en az 20 harf).'; end if;
  if length(a) > 8000 then raise exception 'Cevap çok uzun. En fazla 8000 harf olabilir.'; end if;
  select x.* into r from public.expert_reviews x where x.id = p_review for update;
  if not found or not coalesce(public.bb_is_admin() or (coalesce(r.claim_status, 'approved') = 'approved' and exists (select 1 from public.experts e
       where e.id = r.expert_id and e.profile_id = me and e.is_active and coalesce(e.status, 'approved') = 'approved')), false) then raise exception 'Bu soruyu cevaplayamazsın. Önce üstlenmen ya da onay alman gerekiyor.'; end if;
  if r.status in ('answered', 'closed') then raise exception 'Bu soru zaten cevaplandı.'; end if;
  update public.expert_reviews set expert_response = a, status = 'answered', answered_at = now() where id = p_review;
  update public.experts e set probono_slots_used = (select count(*) from public.expert_reviews x where x.expert_id = e.id and x.is_probono and x.created_at >= date_trunc('month', now()))
    where e.id = r.expert_id and r.is_probono;
  perform public.bb_notify(r.user_id, 'expert_answered', 'Uzman soruna cevap verdi', 'Cevabı okuyup puan verebilirsin.', 'abibot.html?review=' || p_review);
end $$;

create or replace function public.bb_rate_answer(p_review uuid, p_rating int, p_comment text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.bb_member(); v_to uuid; v_expert uuid;
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Lütfen 1 ile 5 arasında bir puan seç.'; end if;
  if length(p_comment) > 1000 then raise exception 'Yorum çok uzun. En fazla 1000 harf olabilir.'; end if;
  update public.expert_reviews set rating = p_rating, rating_comment = nullif(trim(p_comment), ''), rated_at = now()
    where id = p_review and user_id = me and status = 'answered' and rating is null returning expert_id into v_expert;
  if not found then raise exception 'Bu cevaba puan veremezsin. Daha önce vermiş olabilirsin.'; end if;
  select e.profile_id into v_to from public.experts e where e.id = v_expert;
  perform public.bb_notify(v_to, 'question_rated', 'Cevabına puan verildi', p_rating || ' / 5', 'expert-profile.html?id=' || v_expert);
end $$;

-- Başvuru gelince yöneticiye, karar verilince uzmana haber gider
create or replace function public.bb_expert_decided() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then perform public.bb_notify_admins('expert_application', 'Yeni uzman başvurusu', left(new.title, 140)); end if;
  elsif new.status is not distinct from old.status then return null;
  elsif new.status = 'approved' then
    perform public.bb_notify(new.profile_id, 'verification', 'Uzman profilin onaylandı', 'Profilin artık uzman listesinde görünüyor.', 'expert-profile.html?id=' || new.id);
  elsif new.status = 'rejected' then
    perform public.bb_notify(new.profile_id, 'verification', 'Uzman başvurun onaylanmadı', 'Nedenini öğrenmek için bize yazabilirsin.', 'iletisim.html');
  elsif new.status = 'pending' and old.status = 'approved' then
    perform public.bb_notify_admins('expert_application', 'Bir uzman bilgisini değiştirdi', 'Profili yeniden onay bekliyor.');
  end if;
  return null;
end $$;
revoke all on function public.bb_expert_decided() from public, anon, authenticated;
drop trigger if exists bb_expert_decided on public.experts;
create trigger bb_expert_decided after insert or update on public.experts for each row execute function public.bb_expert_decided();

-- Bir üyenin tek uzman profili olur
do $$ begin
  if exists (select 1 from public.experts e group by e.profile_id having count(*) > 1) then raise notice 'Bazı üyelerin birden çok uzman profili var: önce elle temizle, sonra bu dosyayı yeniden çalıştır.';
  else create unique index if not exists bb_one_expert on public.experts (profile_id); end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['bb_my_expert()', 'bb_ask_expert(text, text, uuid, text, text, boolean)', 'bb_question_pool()', 'bb_claim_question(uuid)', 'bb_decide_claim(uuid, boolean)',
    'bb_assign_question(uuid, uuid)', 'bb_answer_question(uuid, text)', 'bb_rate_answer(uuid, integer, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end $$;

commit;

-- KONTROL (yalnız okur): 9 satır gelmeli
select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bb_my_expert', 'bb_ask_expert', 'bb_question_pool', 'bb_claim_question', 'bb_decide_claim', 'bb_assign_question', 'bb_answer_question', 'bb_rate_answer', 'bb_expert_decided');
