-- ═════════════════════════════════════════════════════════════
-- TaxAbiBot — Steuerrechner: Zahlenspalte für public.tax_facts
--
-- value_text bleibt der Text, den der Bot nennt ('12.348 €').
-- value_num ist dieselbe Zahl zum Rechnen (12348). Der Rechner in
-- abibot-chat benutzt nur geprüfte Zeilen (verified_at gesetzt, active).
-- Wird value_num geändert, wird die Prüfung zurückgesetzt (wie bei value_text).
--
-- VORAUSSETZUNG: tax_facts_migration.sql ist gelaufen. Mehrfach ausführbar.
-- Danach: tax_facts_rechner_werte.sql
-- ═════════════════════════════════════════════════════════════

BEGIN;

ALTER TABLE public.tax_facts ADD COLUMN IF NOT EXISTS value_num numeric;

CREATE OR REPLACE FUNCTION public.tax_facts_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  -- Wert oder Quelle geändert → Prüfung zurücksetzen, außer sie wird im selben Update neu gesetzt.
  IF TG_OP = 'UPDATE'
     AND (NEW.value_text IS DISTINCT FROM OLD.value_text
          OR NEW.value_num IS DISTINCT FROM OLD.value_num
          OR NEW.source_name IS DISTINCT FROM OLD.source_name
          OR NEW.tax_year IS DISTINCT FROM OLD.tax_year)
     AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
  END IF;
  RETURN NEW;
END $$;

COMMIT;
