-- BizdenBize 85: geri alma. Konuşmalardaki iki eski kural geri konmaz: yokluğu eski sayfaları bozmaz, yeni konuşmalar varken ise konamaz.
begin;
drop trigger if exists bb_listing on public.classified_listings;
drop trigger if exists bb_listing on public.emlak_listings;
drop function if exists public.bb_check_listing();
commit;
