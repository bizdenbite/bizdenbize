-- BizdenBize 75: geri alma
--
-- NE YAPAR   75-vergi-degerleri.sql ile gelen iki satırı kaldırır; hesap nafakayı yeniden dışarıda bırakır ve bunu söyler.
-- NE YAPMAZ  Başka vergi değerlerine dokunmaz.
-- SIRA       Öteki dosyalardan bağımsız.

begin;

delete from public.tax_facts where fact_key = 'unterhalt_faktor_tuerkei' and tax_year in (2025, 2026);

commit;
