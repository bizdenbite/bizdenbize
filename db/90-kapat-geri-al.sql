-- BizdenBize 90: geri alma
--
-- NE YAPAR   90-kapat.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 80, 65, 60, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

do $$
declare p record; g record;
begin
  if not exists (select 1 from bb_yedek.kurallar) then raise exception 'Saklanmış eski kural yok. Hiçbir şey değiştirilmedi.'; end if;
  for p in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects') loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
  for p in select * from bb_yedek.kurallar k where k.schemaname = 'public' or (k.schemaname = 'storage' and k.tablename = 'objects') loop
    execute format('create policy %I on %I.%I as %s for %s to %s %s %s', p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, (select string_agg(case r when 'public' then 'public' else quote_ident(r) end, ', ') from unnest(p.roles) r),
      case when p.qual is not null then 'using (' || p.qual || ')' else '' end, case when p.with_check is not null then 'with check (' || p.with_check || ')' else '' end);
  end loop;
  for g in select distinct i.table_name, i.grantee, i.privilege_type from bb_yedek.izinler i where to_regclass('public.' || quote_ident(i.table_name)) is not null loop
    execute format('grant %s on public.%I to %I', g.privilege_type, g.table_name, g.grantee);
  end loop;
  update storage.buckets b set file_size_limit = k.file_size_limit, allowed_mime_types = k.allowed_mime_types from bb_yedek.kovalar k where k.id = b.id;
  delete from bb_yedek.kovalar; delete from bb_yedek.kurallar; delete from bb_yedek.izinler; -- bir sonraki 90-kapat.sql yeniden saklar
end $$;

commit;
