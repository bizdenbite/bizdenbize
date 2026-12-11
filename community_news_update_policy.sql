-- Gündem (community_news): Bearbeiten im Admin-Panel (admin.html → 📰 Gündem)
-- NUR ausführen, wenn "Kaydet" / "Sabitle" im Admin eine Fehlermeldung zeigt
-- ("Islem veritabaninda uygulanmadi ..."). Dann fehlt die UPDATE-Policy.
-- Erlaubt Änderungen nur für Gündem-Redakteure (dieselbe Prüfung wie beim Anlegen/Löschen).

drop policy if exists community_news_update_editors on public.community_news;
create policy community_news_update_editors on public.community_news
  for update to authenticated
  using (public.bb_is_news_editor())
  with check (public.bb_is_news_editor());
