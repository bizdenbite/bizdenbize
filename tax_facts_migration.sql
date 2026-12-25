-- ═════════════════════════════════════════════════════════════
-- BizdenBize — TaxAbiBot: geprüfte Steuerwerte (tax_facts)
--
-- Legt an:
--   tax_facts   Steuerwerte, die AbiBOT in der Kategorie "tax"
--               nennen DARF (Grundfreibetrag, Pauschbeträge, Fristen …).
--               Jeder Wert gehört zu einem Steuerjahr und hat eine Quelle.
--               Nur Werte mit verified_by + verified_at UND active = true
--               werden an den Bot gegeben (siehe supabase/functions/abibot-chat).
--
-- Wer pflegt:   der Steuerberater / Admin (public.bb_is_admin()).
-- Wer liest:    die Edge Function abibot-chat mit dem Service-Key.
--               Angemeldete Mitglieder dürfen geprüfte Werte lesen
--               (z. B. für eine spätere Übersicht im Frontend).
-- Anonyme Besucher: kein Zugriff.
--
-- WICHTIG: Dieses Skript legt KEINE Werte an. Alle Zahlen trägt der
-- Steuerberater selbst ein und prüft sie. Beispiel ganz unten.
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

CREATE TABLE IF NOT EXISTS public.tax_facts (
  id           bigserial   PRIMARY KEY,
  -- Stabiler Schlüssel, z. B. 'grundfreibetrag', 'arbeitnehmer_pauschbetrag'
  fact_key     text        NOT NULL
                           CHECK (fact_key ~ '^[a-z0-9_]{2,64}$'),
  tax_year     integer     NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  label_de     text        NOT NULL CHECK (btrim(label_de) <> '' AND length(label_de) <= 160),
  label_tr     text        CHECK (label_tr IS NULL OR length(label_tr) <= 160),
  -- Der Wert genau so, wie der Bot ihn nennen soll, z. B. '12.096 €' oder '31. Juli 2026'
  value_text   text        NOT NULL CHECK (btrim(value_text) <> '' AND length(value_text) <= 120),
  -- Bedingungen / Hinweis, z. B. 'pro Person; bei Zusammenveranlagung doppelt'
  note         text        CHECK (note IS NULL OR length(note) <= 400),
  source_name  text        NOT NULL CHECK (btrim(source_name) <> '' AND length(source_name) <= 160),
  source_url   text        CHECK (source_url IS NULL OR source_url ~ '^https://'),
  verified_by  text        CHECK (verified_by IS NULL OR length(verified_by) <= 120),
  verified_at  timestamptz,
  active       boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fact_key, tax_year)
);

CREATE INDEX IF NOT EXISTS tax_facts_usable_idx
  ON public.tax_facts (tax_year DESC)
  WHERE active AND verified_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.tax_facts_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  -- Wert oder Quelle geändert → Prüfung zurücksetzen, außer sie wird im selben Update neu gesetzt.
  IF TG_OP = 'UPDATE'
     AND (NEW.value_text IS DISTINCT FROM OLD.value_text
          OR NEW.source_name IS DISTINCT FROM OLD.source_name
          OR NEW.tax_year IS DISTINCT FROM OLD.tax_year)
     AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tax_facts_touch ON public.tax_facts;
CREATE TRIGGER tax_facts_touch
  BEFORE INSERT OR UPDATE ON public.tax_facts
  FOR EACH ROW EXECUTE FUNCTION public.tax_facts_touch();

ALTER TABLE public.tax_facts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tax_facts_member_read ON public.tax_facts;
CREATE POLICY tax_facts_member_read ON public.tax_facts
  FOR SELECT TO authenticated
  USING ((active AND verified_at IS NOT NULL) OR public.bb_is_admin());

DROP POLICY IF EXISTS tax_facts_admin_write ON public.tax_facts;
CREATE POLICY tax_facts_admin_write ON public.tax_facts
  FOR ALL TO authenticated
  USING (public.bb_is_admin())
  WITH CHECK (public.bb_is_admin());

REVOKE ALL ON public.tax_facts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_facts TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.tax_facts_id_seq TO authenticated;

COMMIT;

-- ─────────────────────────────────────────────────────────────
-- BEISPIEL (nicht ausgeführt). Der Steuerberater ersetzt <…>
-- durch den aktuellen, selbst geprüften Wert:
--
-- INSERT INTO public.tax_facts
--   (fact_key, tax_year, label_de, label_tr, value_text, note,
--    source_name, source_url, verified_by, verified_at)
-- VALUES
--   ('grundfreibetrag', 2026, 'Grundfreibetrag', 'Vergiden muaf temel tutar',
--    '<Betrag> €', 'pro Person; bei Zusammenveranlagung doppelt',
--    '§ 32a EStG', 'https://www.gesetze-im-internet.de/estg/__32a.html',
--    '<Name Steuerberater>', now());
-- ─────────────────────────────────────────────────────────────
