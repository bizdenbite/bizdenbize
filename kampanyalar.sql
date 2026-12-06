-- ═════════════════════════════════════════════════════════════
-- BizdenBize — Kampanyalar (Rabatt- und Aktionsangebote von Betrieben)
--
-- Legt an:
--   campaigns   Eine Kampanya gehört zu einem Betrieb (businesses.id,
--               als Text gespeichert, damit es zu jedem ID-Typ passt).
--               Name und Logo des Betriebs kommen live aus businesses.
--               badge     kurzer Rabatt-Text, z. B. "%50", "2 für 1"
--               sponsored true = bezahlte Kampanya, wird als
--                         "Reklam" / "Anzeige" gekennzeichnet.
--
-- Wer liest:    alle angemeldeten Mitglieder, nur gültige Kampanyalar
--               (starts_at <= jetzt < expires_at). Admin sieht alles.
-- Wer schreibt: nur Admin (public.bb_is_admin()).
-- Anonyme Besucher: kein Zugriff.
--
-- VORAUSSETZUNG: gorusler_migration.sql ist gelaufen
-- (dort wird public.bb_is_admin() angelegt).
-- Das Skript ist mehrfach ausführbar.
-- ═════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.bb_is_admin()') IS NULL THEN
    RAISE EXCEPTION 'Abbruch: public.bb_is_admin() fehlt. Zuerst gorusler_migration.sql ausfuehren.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.campaigns (
  id             bigserial   PRIMARY KEY,
  business_id    text        NOT NULL
                             CHECK (btrim(business_id) <> '' AND length(business_id) <= 64),
  title_tr       text        CHECK (title_tr       IS NULL OR length(title_tr)       <= 140),
  title_de       text        CHECK (title_de       IS NULL OR length(title_de)       <= 140),
  badge          text        CHECK (badge IS NULL OR length(badge) <= 16),
  description_tr text        CHECK (description_tr IS NULL OR length(description_tr) <= 300),
  description_de text        CHECK (description_de IS NULL OR length(description_de) <= 300),
  sponsored      boolean     NOT NULL DEFAULT false,
  pinned         boolean     NOT NULL DEFAULT false,
  starts_at      timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_by     uuid        DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaigns_title_present
    CHECK (btrim(coalesce(title_tr, '')) <> '' OR btrim(coalesce(title_de, '')) <> ''),
  CONSTRAINT campaigns_window
    CHECK (expires_at > starts_at)
);
CREATE INDEX IF NOT EXISTS campaigns_expires_idx ON public.campaigns (expires_at);
CREATE INDEX IF NOT EXISTS campaigns_business_idx ON public.campaigns (business_id);

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.campaigns FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaigns TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.campaigns_id_seq TO authenticated;

DROP POLICY IF EXISTS campaigns_select ON public.campaigns;
CREATE POLICY campaigns_select ON public.campaigns
  FOR SELECT TO authenticated
  USING (public.bb_is_admin()
         OR (starts_at <= now() AND expires_at > now()));

DROP POLICY IF EXISTS campaigns_insert ON public.campaigns;
CREATE POLICY campaigns_insert ON public.campaigns
  FOR INSERT TO authenticated
  WITH CHECK (public.bb_is_admin() AND created_by = auth.uid());

DROP POLICY IF EXISTS campaigns_update ON public.campaigns;
CREATE POLICY campaigns_update ON public.campaigns
  FOR UPDATE TO authenticated
  USING (public.bb_is_admin())
  WITH CHECK (public.bb_is_admin());

DROP POLICY IF EXISTS campaigns_delete ON public.campaigns;
CREATE POLICY campaigns_delete ON public.campaigns
  FOR DELETE TO authenticated
  USING (public.bb_is_admin());

COMMIT;

-- Kontrolle: drei Zeilen, überall true
SELECT 'campaigns RLS' AS pruefung,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.campaigns'::regclass) AS ok
UNION ALL
SELECT 'campaigns: 4 Regeln',
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'campaigns') = 4
UNION ALL
SELECT 'anon ohne Zugriff auf campaigns',
       NOT has_table_privilege('anon', 'public.campaigns', 'SELECT');
