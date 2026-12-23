-- BizdenBize 20: geri alma
--
-- NE YAPAR   20-uzman.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

drop index if exists public.bb_one_expert;
drop trigger if exists bb_expert_decided on public.experts;
drop function if exists public.bb_expert_decided();
drop function if exists public.bb_rate_answer(uuid, integer, text);
drop function if exists public.bb_answer_question(uuid, text);
drop function if exists public.bb_assign_question(uuid, uuid);
drop function if exists public.bb_decide_claim(uuid, boolean);
drop function if exists public.bb_claim_question(uuid);
drop function if exists public.bb_question_pool();
drop function if exists public.bb_ask_expert(text, text, uuid, text, text, boolean);
drop function if exists public.bb_my_expert();

commit;
