-- BizdenBize 90: geri alma
--
-- NE YAPAR   90-kapat.sql ile gelen her şeyi kaldırır, eski hali geri getirir.
-- NE YAPMAZ  Hiçbir satırı silmez.
-- SIRA       Dosyalar ters sırayla geri alınır: 90, 88, 87, 85, 80, 65, 60, 55, 50, 40, 30, 25, 20, 10. Yeni sayfalar yayındayken geri alma: önce sayfaları geri al.

begin;

-- Önce adres kopyaları boşaltılır, sonra eski kurallar gelir. Asıl adres giriş bilgisinde durur, orada hiçbir şey değişmez.
drop trigger if exists on_auth_user_email_updated on auth.users;
select bb_yedek.geri('sync_user_email', false);
select bb_yedek.tetik_geri('auth.users', 'on_auth_user_email_updated');
update public.profiles set email = null where email is not null;

do $$
declare p record; g record;
begin
  if not exists (select 1 from bb_yedek.kurallar) then raise exception 'Saklanmış eski kural yok. Hiçbir şey değiştirilmedi.'; end if;
  for p in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects') loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
  for p in select * from bb_yedek.kurallar k where (k.schemaname = 'public' or (k.schemaname = 'storage' and k.tablename = 'objects')) and to_regclass(quote_ident(k.schemaname) || '.' || quote_ident(k.tablename)) is not null loop
    execute format('create policy %I on %I.%I as %s for %s to %s %s %s', p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, (select string_agg(case r when 'public' then 'public' else quote_ident(r) end, ', ') from unnest(p.roles) r),
      case when p.qual is not null then 'using (' || p.qual || ')' else '' end, case when p.with_check is not null then 'with check (' || p.with_check || ')' else '' end);
  end loop;
  for g in select i.table_name from bb_yedek.izinler i union select s.table_name from bb_yedek.sutun_izinleri s loop
    if to_regclass('public.' || quote_ident(g.table_name)) is not null then execute format('revoke all on public.%I from anon, authenticated', g.table_name); end if;
  end loop;
  for g in select distinct i.table_name, i.grantee, i.privilege_type from bb_yedek.izinler i where to_regclass('public.' || quote_ident(i.table_name)) is not null loop
    execute format('grant %s on public.%I to %I', g.privilege_type, g.table_name, g.grantee);
  end loop;
  for g in select s.* from bb_yedek.sutun_izinleri s where exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || quote_ident(s.table_name)) and a.attname = s.column_name and not a.attisdropped) loop
    execute format('grant %s (%I) on public.%I to %I', g.privilege_type, g.column_name, g.table_name, g.grantee);
  end loop;
  for g in select k.tablo from bb_yedek.kuralsiz k where k.dosya = '90' and to_regclass('public.' || quote_ident(k.tablo)) is not null loop execute format('alter table public.%I disable row level security', g.tablo); end loop;
  update storage.buckets b set file_size_limit = k.file_size_limit, allowed_mime_types = k.allowed_mime_types from bb_yedek.kovalar k where k.id = b.id;
  delete from bb_yedek.kovalar; delete from bb_yedek.kurallar; delete from bb_yedek.izinler; delete from bb_yedek.sutun_izinleri; delete from bb_yedek.kuralsiz k where k.dosya = '90'; -- bir sonraki 90-kapat.sql yeniden saklar
end $$;

do $$ declare g record; begin -- canlı güncelleme: yalnız 90 dosyasının ekledikleri çıkar
  if to_regclass('bb_yedek.canli') is null then return; end if;
  for g in select c.tablo from bb_yedek.canli c join pg_publication_tables p on p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = c.tablo loop
    execute format('alter publication supabase_realtime drop table public.%I', g.tablo);
  end loop;
  delete from bb_yedek.canli;
end $$;

commit;
