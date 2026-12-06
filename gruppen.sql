-- ============================================================
-- BizdenBize — Gruppen (Topluluk Grupları)
-- Zunächst legt NUR der Admin Gruppen an (kein Mitglieder-Beitritt in der App).
-- Eine Gruppe = Name, Bild, Kurztext, optional Beitritts-Link (z. B. WhatsApp)
-- und optional eine von Hand gepflegte Mitgliederzahl.
-- Voraussetzung: public.bb_is_admin() (gorusler_migration.sql).
-- Mehrfach ausführbar.
-- ============================================================
BEGIN;
DO $$ BEGIN
  IF to_regprocedure('public.bb_is_admin()') IS NULL THEN
    RAISE EXCEPTION 'Abbruch: public.bb_is_admin() fehlt. Zuerst gorusler_migration.sql ausfuehren.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.community_groups (
  id             bigserial   PRIMARY KEY,
  name_tr        text        CHECK (name_tr IS NULL OR length(name_tr) <= 100),
  name_de        text        CHECK (name_de IS NULL OR length(name_de) <= 100),
  description_tr text        CHECK (description_tr IS NULL OR length(description_tr) <= 300),
  description_de text        CHECK (description_de IS NULL OR length(description_de) <= 300),
  city           text        CHECK (city IS NULL OR length(city) <= 80),
  image_url      text        CHECK (image_url IS NULL OR (image_url LIKE 'https://%' AND length(image_url) <= 500)),
  join_url       text        CHECK (join_url  IS NULL OR (join_url  LIKE 'https://%' AND length(join_url)  <= 500)),
  member_count   integer     CHECK (member_count IS NULL OR member_count >= 0),
  active         boolean     NOT NULL DEFAULT true,
  created_by     uuid        DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_groups_name_present
    CHECK (btrim(coalesce(name_tr, '')) <> '' OR btrim(coalesce(name_de, '')) <> '')
);

ALTER TABLE public.community_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_groups FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_groups TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.community_groups_id_seq TO authenticated;

DROP POLICY IF EXISTS community_groups_select ON public.community_groups;
CREATE POLICY community_groups_select ON public.community_groups
  FOR SELECT TO authenticated USING (public.bb_is_admin() OR active = true);

DROP POLICY IF EXISTS community_groups_insert ON public.community_groups;
CREATE POLICY community_groups_insert ON public.community_groups
  FOR INSERT TO authenticated WITH CHECK (public.bb_is_admin() AND created_by = auth.uid());

DROP POLICY IF EXISTS community_groups_update ON public.community_groups;
CREATE POLICY community_groups_update ON public.community_groups
  FOR UPDATE TO authenticated USING (public.bb_is_admin()) WITH CHECK (public.bb_is_admin());

DROP POLICY IF EXISTS community_groups_delete ON public.community_groups;
CREATE POLICY community_groups_delete ON public.community_groups
  FOR DELETE TO authenticated USING (public.bb_is_admin());
COMMIT;

SELECT 'community_groups RLS' AS pruefung,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.community_groups'::regclass) AS ok
UNION ALL SELECT 'community_groups: 4 Regeln',
       (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='community_groups') = 4
UNION ALL SELECT 'anon ohne Zugriff',
       NOT has_table_privilege('anon','public.community_groups','SELECT');
