-- ═════════════════════════════════════════════════════════════
-- TaxAbiBot — Steuerformular: gespeicherte Angaben pro Nutzer und Steuerjahr
--
-- Legt an:
--   tax_returns   Eine Zeile pro Nutzer und Steuerjahr. data = die Angaben
--                 (gleiche Feldnamen wie taxData im Chat). Formular
--                 (vergi-formu.html) und Chat (abibot-chat) lesen und
--                 schreiben dieselbe Zeile.
--
-- Wer liest/schreibt: NUR der Nutzer selbst (RLS). Kein Admin-Zugriff, keine
--                 anderen Nutzer. Die Edge Function nutzt den Service-Key und
--                 filtert selbst auf user_id.
-- Löschen:        Der Nutzer löscht im Formular ein Jahr oder alles. Wird das
--                 Konto gelöscht, verschwinden die Zeilen mit (ON DELETE CASCADE).
--
-- Mehrfach ausführbar.
-- ═════════════════════════════════════════════════════════════

BEGIN;

CREATE TABLE IF NOT EXISTS public.tax_returns (
  user_id     uuid        NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tax_year    integer     NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  data        jsonb       NOT NULL DEFAULT '{}'::jsonb
                          CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 16384),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tax_year)
);

CREATE OR REPLACE FUNCTION public.tax_returns_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS tax_returns_touch ON public.tax_returns;
CREATE TRIGGER tax_returns_touch
  BEFORE INSERT OR UPDATE ON public.tax_returns
  FOR EACH ROW EXECUTE FUNCTION public.tax_returns_touch();

ALTER TABLE public.tax_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tax_returns_own ON public.tax_returns;
CREATE POLICY tax_returns_own ON public.tax_returns
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.tax_returns FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tax_returns TO authenticated;

COMMIT;
