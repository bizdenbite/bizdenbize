-- ═══════════════════════════════════════════════════════════════════════
-- BizdenBize — Charta-Zustimmung + 7-Tage-Nachweisfrist (Migration)
-- Supabase → SQL Editor → New query → ALLES markieren → Run.
--
-- Was das Skript tut (idempotent, mehrfach ausführbar):
--   1. profiles: Spalten für Rolle, Charta-Zustimmung, Verifizierung, Frist
--   2. charta_acceptances: unveränderliches Protokoll jeder Zustimmung
--   3. verification_documents + privater Bucket "verification-docs"
--   4. Trigger auf profiles: übernimmt die Zustimmung AUS DEM SIGNUP und setzt
--      Zeitstempel serverseitig (der Browser kann sie nicht fälschen)
--   5. Schutz: Mitglieder können ihre eigenen Verifizierungs-Spalten nicht ändern
--   6. process_verification_deadlines(): Erinnerungen Tag 3 / Tag 6 + Löschung
--   7. RPCs: start_business_verification() (für bestehende Mitglieder),
--            admin_set_verification() (Freigabe/Ablehnung durch Admin)
--
-- NICHT enthalten (bewusst): der Cron-Job. Siehe Abschnitt 9 am Ende — erst
-- nach einem Probelauf (dry run) einschalten.
-- ═══════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────
-- 1. profiles: neue Spalten
-- ─────────────────────────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_role                  text        NOT NULL DEFAULT 'member',
  ADD COLUMN IF NOT EXISTS charta_accepted_at            timestamptz,
  ADD COLUMN IF NOT EXISTS charta_version                text,
  ADD COLUMN IF NOT EXISTS business_charta_accepted_at   timestamptz,
  ADD COLUMN IF NOT EXISTS business_charta_version       text,
  -- Eigene Spalte, NICHT profiles.status: status steuert Freischaltung/Sperre
  -- (pending/approved/suspended/deactivated) und soll unberührt bleiben.
  ADD COLUMN IF NOT EXISTS verification_status           text        NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS verification_deadline         timestamptz,
  ADD COLUMN IF NOT EXISTS verification_reminder_day3_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_reminder_day6_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_account_role_chk') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_account_role_chk
      CHECK (account_role IN ('member','business','expert'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_verification_status_chk') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_verification_status_chk
      CHECK (verification_status IN ('not_required','pending_verification','verified','rejected'));
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.verification_status IS
  'not_required = normales Mitglied / Altbestand; pending_verification = Unternehmen/Experte wartet auf Nachweis (nicht öffentlich listen); verified; rejected';
COMMENT ON COLUMN public.profiles.verification_deadline IS
  'created_at + 7 Tage. Danach löscht process_verification_deadlines() Profile ohne Nachweis-Upload.';

-- ─────────────────────────────────────────────────────────────────────
-- 2. Zustimmungs-Protokoll (revisionssicher: nur anhängen, nie ändern)
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.charta_acceptances (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  charta       text        NOT NULL CHECK (charta IN ('neighborhood','business')),
  version      text        NOT NULL,
  account_role text        NOT NULL,
  accepted_at  timestamptz NOT NULL DEFAULT now(),
  source       text        NOT NULL DEFAULT 'signup'   -- signup | upgrade
);
CREATE INDEX IF NOT EXISTS charta_acceptances_user_idx ON public.charta_acceptances(user_id);

ALTER TABLE public.charta_acceptances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "charta_acceptances: eigene lesen" ON public.charta_acceptances;
CREATE POLICY "charta_acceptances: eigene lesen" ON public.charta_acceptances
  FOR SELECT TO authenticated USING (user_id = auth.uid());
-- Absichtlich KEINE Insert/Update/Delete-Richtlinie: nur die Trigger/RPCs unten
-- (SECURITY DEFINER) schreiben hinein.
REVOKE ALL ON public.charta_acceptances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.charta_acceptances TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 3. Nachweis-Uploads
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.verification_documents (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id    uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doc_type      text        NOT NULL DEFAULT 'other'
                CHECK (doc_type IN ('gewerbe','kammer','diplom','zulassung','other')),
  storage_path  text        NOT NULL,
  original_name text,
  status        text        NOT NULL DEFAULT 'submitted'
                CHECK (status IN ('submitted','accepted','rejected')),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at   timestamptz,
  reviewed_by   uuid,
  review_note   text
);
CREATE INDEX IF NOT EXISTS verification_documents_profile_idx ON public.verification_documents(profile_id);

ALTER TABLE public.verification_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "verification_documents: eigene lesen"   ON public.verification_documents;
DROP POLICY IF EXISTS "verification_documents: eigene anlegen" ON public.verification_documents;
DROP POLICY IF EXISTS "verification_documents: admin lesen"    ON public.verification_documents;
CREATE POLICY "verification_documents: eigene lesen" ON public.verification_documents
  FOR SELECT TO authenticated USING (profile_id = auth.uid());
CREATE POLICY "verification_documents: eigene anlegen" ON public.verification_documents
  FOR INSERT TO authenticated
  WITH CHECK (profile_id = auth.uid() AND status = 'submitted'
              AND storage_path LIKE auth.uid()::text || '/%');
CREATE POLICY "verification_documents: admin lesen" ON public.verification_documents
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles a WHERE a.id = auth.uid() AND a.is_admin));
REVOKE ALL ON public.verification_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.verification_documents TO authenticated;

-- Privater Bucket (nicht öffentlich!). Dateien liegen unter <user_id>/<datei>.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('verification-docs', 'verification-docs', false, 10485760,
        ARRAY['application/pdf','image/jpeg','image/png'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "verification-docs: eigene hochladen" ON storage.objects;
DROP POLICY IF EXISTS "verification-docs: eigene lesen"     ON storage.objects;
DROP POLICY IF EXISTS "verification-docs: admin lesen"      ON storage.objects;
CREATE POLICY "verification-docs: eigene hochladen" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'verification-docs' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "verification-docs: eigene lesen" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'verification-docs' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "verification-docs: admin lesen" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'verification-docs'
         AND EXISTS (SELECT 1 FROM public.profiles a WHERE a.id = auth.uid() AND a.is_admin));

-- ─────────────────────────────────────────────────────────────────────
-- 4. Zustimmung aus dem Signup übernehmen (Trigger auf profiles)
--
-- Das Registrierungsformular schickt in signUp(options.data) nur Flags:
--   charta_ack, charta_version, account_role, business_charta_ack, business_charta_version
-- Den ZEITSTEMPEL setzt hier der Server (now()), nicht der Browser.
-- Der Trigger hängt an profiles (nicht an auth.users): dort ist die Zeile
-- garantiert da, egal in welcher Reihenfolge Supabase die Trigger feuert.
-- ─────────────────────────────────────────────────────────────────────

-- Schalter "Charta ist Pflicht". Solange false, werden Anmeldungen OHNE Charta
-- noch angenommen (nötig in der Übergangszeit: alte login.html im Browser-
-- Cache). Nach dem Upload der neuen login.html und einem Test:
--   CREATE OR REPLACE FUNCTION public.charta_enforced() RETURNS boolean
--   LANGUAGE sql IMMUTABLE AS $f$ SELECT true $f$;
CREATE OR REPLACE FUNCTION public.charta_enforced()
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT false $$;

CREATE OR REPLACE FUNCTION public.apply_charta_from_signup()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  m          jsonb;
  v_role     text;
  v_ack      boolean;
  v_bus_ack  boolean;
  v_ver      text;
  v_bus_ver  text;
BEGIN
  SELECT raw_user_meta_data INTO m FROM auth.users WHERE id = NEW.id;
  m := COALESCE(m, '{}'::jsonb);

  v_role    := CASE WHEN m->>'account_role' IN ('business','expert') THEN m->>'account_role' ELSE 'member' END;
  v_ack     := COALESCE((m->>'charta_ack')::boolean, false);
  v_bus_ack := COALESCE((m->>'business_charta_ack')::boolean, false);
  v_ver     := NULLIF(left(m->>'charta_version', 40), '');
  v_bus_ver := NULLIF(left(m->>'business_charta_version', 40), '');

  IF public.charta_enforced() THEN
    IF NOT v_ack OR v_ver IS NULL THEN
      RAISE EXCEPTION 'charta_required' USING ERRCODE = 'P0001';
    END IF;
    IF v_role <> 'member' AND (NOT v_bus_ack OR v_bus_ver IS NULL) THEN
      RAISE EXCEPTION 'business_charta_required' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.profiles SET
    account_role                = v_role,
    charta_accepted_at          = CASE WHEN v_ack AND v_ver IS NOT NULL THEN now() END,
    charta_version              = CASE WHEN v_ack THEN v_ver END,
    business_charta_accepted_at = CASE WHEN v_role <> 'member' AND v_bus_ack AND v_bus_ver IS NOT NULL THEN now() END,
    business_charta_version     = CASE WHEN v_role <> 'member' AND v_bus_ack THEN v_bus_ver END,
    verification_status         = CASE WHEN v_role <> 'member' THEN 'pending_verification' ELSE verification_status END,
    verification_deadline       = CASE WHEN v_role <> 'member' THEN COALESCE(created_at, now()) + interval '7 days' END
  WHERE id = NEW.id;

  IF v_ack AND v_ver IS NOT NULL THEN
    INSERT INTO public.charta_acceptances(user_id, charta, version, account_role, source)
    VALUES (NEW.id, 'neighborhood', v_ver, v_role, 'signup');
  END IF;
  IF v_role <> 'member' AND v_bus_ack AND v_bus_ver IS NOT NULL THEN
    INSERT INTO public.charta_acceptances(user_id, charta, version, account_role, source)
    VALUES (NEW.id, 'business', v_bus_ver, v_role, 'signup');
  END IF;

  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.apply_charta_from_signup() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_profile_created_charta ON public.profiles;
CREATE TRIGGER on_profile_created_charta
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.apply_charta_from_signup();

-- ─────────────────────────────────────────────────────────────────────
-- 5. Schutz: Mitglieder dürfen diese Spalten nicht selbst ändern
--    (sonst könnte jemand per Browser verification_status='verified' setzen)
--    SQL-Editor / service_role / Admins dürfen.
-- ─────────────────────────────────────────────────────────────────────
-- Hilfsfunktion: ist der aufrufende Nutzer Admin? (SECURITY DEFINER, damit sie
-- auch dann lesen darf, wenn RLS die eigene Zeile nicht freigibt)
CREATE OR REPLACE FUNCTION public._bb_is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT is_admin FROM public.profiles WHERE id = auth.uid()), false)
$$;
REVOKE ALL ON FUNCTION public._bb_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._bb_is_admin() TO authenticated;

-- WICHTIG: bewusst SECURITY INVOKER. current_user ist dann 'authenticated',
-- wenn der Browser DIREKT die Tabelle ändert — aber der Tabellenbesitzer, wenn
-- eine unserer SECURITY-DEFINER-Funktionen (RPCs, Cleanup) ändert. So blockt
-- der Schutz Fälschungen, nicht unsere eigenen Funktionen.
CREATE OR REPLACE FUNCTION public.guard_verification_columns()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('authenticated','anon')
     AND NOT public._bb_is_admin()
     AND ( NEW.account_role                IS DISTINCT FROM OLD.account_role
        OR NEW.charta_accepted_at          IS DISTINCT FROM OLD.charta_accepted_at
        OR NEW.charta_version              IS DISTINCT FROM OLD.charta_version
        OR NEW.business_charta_accepted_at IS DISTINCT FROM OLD.business_charta_accepted_at
        OR NEW.business_charta_version     IS DISTINCT FROM OLD.business_charta_version
        OR NEW.verification_status         IS DISTINCT FROM OLD.verification_status
        OR NEW.verification_deadline       IS DISTINCT FROM OLD.verification_deadline
        OR NEW.verification_reminder_day3_at IS DISTINCT FROM OLD.verification_reminder_day3_at
        OR NEW.verification_reminder_day6_at IS DISTINCT FROM OLD.verification_reminder_day6_at )
  THEN
    RAISE EXCEPTION 'verification_columns_protected' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- (Trigger-Funktion: braucht kein EXECUTE-Recht für Clients)

DROP TRIGGER IF EXISTS guard_verification_columns ON public.profiles;
CREATE TRIGGER guard_verification_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_verification_columns();

-- ─────────────────────────────────────────────────────────────────────
-- 6. Auto-Cleanup: Erinnerungen + Löschung abgelaufener Fristen
-- ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.verification_cleanup_log (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  deleted_at  timestamptz NOT NULL DEFAULT now(),
  user_id     uuid        NOT NULL,          -- bewusst OHNE Fremdschlüssel (Konto ist gelöscht)
  account_role text,
  registered_at timestamptz,
  deadline    timestamptz,
  reason      text        NOT NULL DEFAULT 'no_valid_proof_within_7_days'
  -- Keine E-Mail, kein Name: Datensparsamkeit. Die user_id genügt als Beleg.
);
ALTER TABLE public.verification_cleanup_log ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'account_deleted'; -- account_deleted | application_reverted
ALTER TABLE public.verification_cleanup_log ENABLE ROW LEVEL SECURITY;   -- keine Richtlinie = nur service_role/SQL-Editor
REVOKE ALL ON public.verification_cleanup_log FROM PUBLIC, anon, authenticated;

-- Aufruf:  SELECT * FROM public.process_verification_deadlines();        -- Probelauf, ändert NICHTS
--          SELECT * FROM public.process_verification_deadlines(false);   -- echt
--
-- Regeln (alle gelten nur für verification_status = 'pending_verification'):
--   • "gültiger Nachweis" = mind. 1 Zeile in verification_documents mit
--     status 'submitted' (wartet auf Prüfung) oder 'accepted'. 'rejected' zählt nicht.
--   • Erinnerung Tag 3: ab Frist − 4 Tage, einmalig, nur ohne Nachweis.
--   • Erinnerung Tag 6: ab Frist − 1 Tag, einmalig, nur ohne Nachweis.
--   • Frist überschritten UND kein gültiger Nachweis:
--       – Registrierung als Unternehmen/Experte (Charta bei Anmeldung, source='signup')
--         → Konto löschen (DELETE auf auth.users; Verknüpfungen per CASCADE).
--       – BESTEHENDES Mitglied, das später Unternehmen/Experte werden wollte
--         (source='upgrade') → Konto bleibt! Profil zurück auf Mitglied, nur die
--         noch offenen Anträge (experts/businesses mit status 'pending') werden gelöscht.
--   • Mit Nachweis in Prüfung bleibt das Profil bestehen, bis ein Admin entscheidet.
-- Erinnerungen werden als In-App-Benachrichtigung (Tabelle notifications) angelegt.
-- E-Mail-Versand ist NICHT enthalten (siehe Übergabehinweis).
CREATE OR REPLACE FUNCTION public.process_verification_deadlines(p_dry_run boolean DEFAULT true)
RETURNS TABLE(out_user_id uuid, out_action text, out_detail text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.id, p.account_role,
           (EXISTS (SELECT 1 FROM public.charta_acceptances a WHERE a.user_id = p.id AND a.charta = 'business' AND a.source = 'upgrade')
            AND NOT EXISTS (SELECT 1 FROM public.charta_acceptances a WHERE a.user_id = p.id AND a.charta = 'business' AND a.source = 'signup')) AS is_upgrade, p.created_at, p.verification_deadline AS dl,
           p.verification_reminder_day3_at AS d3, p.verification_reminder_day6_at AS d6,
           EXISTS (SELECT 1 FROM public.verification_documents d
                    WHERE d.profile_id = p.id AND d.status IN ('submitted','accepted')) AS has_proof
      FROM public.profiles p
     WHERE p.verification_status = 'pending_verification'
       AND p.verification_deadline IS NOT NULL
  LOOP
    IF r.has_proof THEN
      CONTINUE;                                  -- Nachweis liegt vor: nichts tun
    END IF;

    IF r.dl < now() THEN
      IF r.is_upgrade THEN
        -- ── Bestehendes Mitglied: Konto bleibt, nur der Antrag wird zurückgenommen ──
        out_user_id := r.id; out_action := 'revert_application';
        out_detail  := 'Frist ' || to_char(r.dl, 'YYYY-MM-DD HH24:MI') || ' abgelaufen, kein Nachweis – Konto bleibt, offener Antrag wird entfernt';
        RETURN NEXT;
        IF NOT p_dry_run THEN
          INSERT INTO public.verification_cleanup_log(user_id, account_role, registered_at, deadline, reason, action)
          VALUES (r.id, r.account_role, r.created_at, r.dl, 'no_valid_proof_within_7_days', 'application_reverted');
          IF to_regclass('public.experts') IS NOT NULL THEN
            EXECUTE 'DELETE FROM public.experts WHERE profile_id = $1 AND status = ''pending''' USING r.id;
          END IF;
          IF to_regclass('public.businesses') IS NOT NULL THEN
            EXECUTE 'DELETE FROM public.businesses WHERE owner_id = $1 AND status = ''pending''' USING r.id;
          END IF;
          UPDATE public.profiles SET account_role = 'member', verification_status = 'not_required',
                 verification_deadline = NULL, verification_reminder_day3_at = NULL, verification_reminder_day6_at = NULL
           WHERE id = r.id;
        END IF;
      ELSE
        -- ── Löschung ───────────────────────────────────────────────
        out_user_id := r.id; out_action := 'delete';
        out_detail  := 'Frist ' || to_char(r.dl, 'YYYY-MM-DD HH24:MI') || ' abgelaufen, kein Nachweis';
        RETURN NEXT;
        IF NOT p_dry_run THEN
          INSERT INTO public.verification_cleanup_log(user_id, account_role, registered_at, deadline)
          VALUES (r.id, r.account_role, r.created_at, r.dl);
          DELETE FROM auth.users WHERE id = r.id;
        END IF;
      END IF;

    ELSIF r.dl - now() <= interval '1 day' AND r.d6 IS NULL THEN
      -- ── Erinnerung Tag 6 ───────────────────────────────────────
      out_user_id := r.id; out_action := 'remind_day6';
      out_detail  := 'Frist endet ' || to_char(r.dl, 'YYYY-MM-DD HH24:MI');
      RETURN NEXT;
      IF NOT p_dry_run THEN
        INSERT INTO public.notifications(user_id, type, title, body, link) VALUES (
          r.id, 'verification_reminder',
          'Son gün yaklaşıyor: belgelerini yükle / Letzte Erinnerung: Nachweis hochladen',
          CASE WHEN r.is_upgrade THEN 'Belgelerini yarına kadar yüklemezsen başvurun otomatik geri alınır (hesabın kalır).' || E'\n' ||
               'Wenn du deine Nachweise nicht bis morgen hochlädst, wird dein Antrag automatisch zurückgenommen (dein Konto bleibt).'
          ELSE 'Belgelerini yarın sona erecek süre içinde yüklemezsen başvurun otomatik silinir.' || E'\n' ||
               'Wenn du deine Nachweise nicht bis morgen hochlädst, wird deine Registrierung automatisch gelöscht.' END,
          'nachweis.html');
        UPDATE public.profiles SET verification_reminder_day6_at = now(),
               verification_reminder_day3_at = COALESCE(verification_reminder_day3_at, now())
         WHERE id = r.id;
      END IF;

    ELSIF r.dl - now() <= interval '4 days' AND r.d3 IS NULL THEN
      -- ── Erinnerung Tag 3 ───────────────────────────────────────
      out_user_id := r.id; out_action := 'remind_day3';
      out_detail  := 'Frist endet ' || to_char(r.dl, 'YYYY-MM-DD HH24:MI');
      RETURN NEXT;
      IF NOT p_dry_run THEN
        INSERT INTO public.notifications(user_id, type, title, body, link) VALUES (
          r.id, 'verification_reminder',
          'Belgelerini yüklemeyi unutma / Nachweis noch offen',
          'Başvurunun listelenmesi için resmi belgelerini 7 gün içinde yüklemelisin. 4 günün kaldı.' || E'\n' ||
          'Für die Freischaltung musst du deine Nachweise innerhalb von 7 Tagen hochladen. Dir bleiben 4 Tage.',
          'nachweis.html');
        UPDATE public.profiles SET verification_reminder_day3_at = now() WHERE id = r.id;
      END IF;
    END IF;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.process_verification_deadlines(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_verification_deadlines(boolean) TO service_role;

-- ─────────────────────────────────────────────────────────────────────
-- 7. RPCs
-- ─────────────────────────────────────────────────────────────────────

-- Für BESTEHENDE Mitglieder, die später Unternehmen/Experte werden wollen
-- (z. B. von uzman-basvuru.html aus). Setzt Rolle, Charta-Zustimmung und Frist.
CREATE OR REPLACE FUNCTION public.start_business_verification(p_role text, p_charta_version text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_dl  timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF p_role NOT IN ('business','expert') THEN RAISE EXCEPTION 'invalid_role'; END IF;
  IF COALESCE(length(p_charta_version),0) = 0 THEN RAISE EXCEPTION 'charta_version_required'; END IF;

  UPDATE public.profiles SET
      account_role = p_role,
      business_charta_accepted_at = now(),
      business_charta_version = left(p_charta_version, 40),
      verification_status = CASE WHEN verification_status = 'verified' THEN 'verified' ELSE 'pending_verification' END,
      -- laufende Frist bleibt bestehen (kein Verlängern durch erneutes Absenden); abgelaufene/neue Frist: 7 Tage ab jetzt
      verification_deadline = CASE WHEN verification_status = 'verified' THEN verification_deadline
                                   WHEN verification_status = 'pending_verification' AND verification_deadline > now() THEN verification_deadline
                                   ELSE now() + interval '7 days' END,
      verification_reminder_day3_at = CASE WHEN verification_status = 'verified' THEN verification_reminder_day3_at
                                           WHEN verification_status = 'pending_verification' AND verification_deadline > now() THEN verification_reminder_day3_at END,
      verification_reminder_day6_at = CASE WHEN verification_status = 'verified' THEN verification_reminder_day6_at
                                           WHEN verification_status = 'pending_verification' AND verification_deadline > now() THEN verification_reminder_day6_at END
    WHERE id = v_uid
    RETURNING verification_deadline INTO v_dl;

  INSERT INTO public.charta_acceptances(user_id, charta, version, account_role, source)
  VALUES (v_uid, 'business', left(p_charta_version, 40), p_role, 'upgrade');
  RETURN v_dl;
END $$;
REVOKE ALL ON FUNCTION public.start_business_verification(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_business_verification(text, text) TO authenticated;

-- Admin entscheidet. p_status: 'verified' oder 'rejected'.
CREATE OR REPLACE FUNCTION public.admin_set_verification(p_user uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles a WHERE a.id = auth.uid() AND a.is_admin) THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('verified','rejected') THEN RAISE EXCEPTION 'invalid_status'; END IF;

  UPDATE public.profiles SET verification_status = p_status WHERE id = p_user;
  UPDATE public.verification_documents
     SET status = CASE WHEN p_status = 'verified' THEN 'accepted' ELSE 'rejected' END,
         reviewed_at = now(), reviewed_by = auth.uid(), review_note = p_note
   WHERE profile_id = p_user AND status = 'submitted';
END $$;
REVOKE ALL ON FUNCTION public.admin_set_verification(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_verification(uuid, text, text) TO authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 8. Kontrolle — EINE Zeile
-- ─────────────────────────────────────────────────────────────────────
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema='public' AND table_name='profiles'
      AND column_name IN ('account_role','charta_accepted_at','charta_version','business_charta_accepted_at',
                          'business_charta_version','verification_status','verification_deadline',
                          'verification_reminder_day3_at','verification_reminder_day6_at')) || '/9 Spalten, '
  || (SELECT count(*) FROM pg_trigger WHERE tgname IN ('on_profile_created_charta','guard_verification_columns')) || '/2 Trigger, '
  || (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='public' AND p.proname IN ('process_verification_deadlines','start_business_verification',
             'admin_set_verification','apply_charta_from_signup','guard_verification_columns','charta_enforced','_bb_is_admin')) || '/7 Funktionen, '
  || (SELECT count(*) FROM storage.buckets WHERE id='verification-docs') || '/1 Bucket'
  AS kontrolle;

-- ═══════════════════════════════════════════════════════════════════════
-- 9. SPÄTER, NACH DEM PROBELAUF (nicht jetzt ausführen!)
--
--   a) Probelauf ansehen:   SELECT * FROM public.process_verification_deadlines();
--   b) Cron täglich 3:15 Uhr einschalten:
--        SELECT cron.schedule('verification-deadlines', '15 3 * * *',
--          $c$ SELECT public.process_verification_deadlines(false) $c$);
--   c) Charta zur Pflicht machen (erst NACH Upload der neuen login.html):
--        CREATE OR REPLACE FUNCTION public.charta_enforced() RETURNS boolean
--        LANGUAGE sql IMMUTABLE AS $f$ SELECT true $f$;
-- ═══════════════════════════════════════════════════════════════════════
