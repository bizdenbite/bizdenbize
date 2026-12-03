-- BizdenBize — output the live project's structure as a script
-- =============================================================
-- READ ONLY. Changes nothing in the live project, contains no member data.
--
-- Run in the LIVE project (SQL editor). The result is ONE cell holding the
-- complete setup script for the sandbox. Copy the cell, paste it into an
-- empty SQL editor in the SANDBOX project and run it.
--
-- Included: tables, columns, defaults, keys, foreign keys (also to
-- auth.users), indexes, functions, views, triggers, RLS and policies,
-- permissions (GRANT/REVOKE) for anon/authenticated/service_role,
-- storage buckets and storage policies.
-- Not included: data, Edge Functions, secrets, auth settings,
-- cron jobs (use cron-export.sql for those).
--
-- The generated script aborts if the target project is not empty, and at
-- the end checks the count of every object type against the live project.

WITH RECURSIVE
extdep AS (
  SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass
),
extdep_proc AS (
  SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_proc'::regclass
),
extdep_type AS (
  SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_type'::regclass
),
tbl AS (
  SELECT c.oid, c.relname, c.relpersistence, c.relrowsecurity, c.relforcerowsecurity
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relispartition
    AND c.oid NOT IN (SELECT objid FROM extdep)
),
vw AS (
  SELECT c.oid, c.relname, c.relkind, c.reloptions
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')
    AND c.oid NOT IN (SELECT objid FROM extdep)
),
seq AS (
  SELECT c.oid, c.relname
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'S'
    AND c.oid NOT IN (SELECT objid FROM extdep)
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'i')
),
fn AS (
  SELECT p.oid, p.proname, p.prokind, p.proacl, pg_get_function_identity_arguments(p.oid) AS args
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f', 'p')
    AND p.oid NOT IN (SELECT objid FROM extdep_proc)
),
vdep AS (
  SELECT DISTINCT r.ev_class AS view_oid, d.refobjid AS dep_oid
  FROM pg_rewrite r
  JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = r.oid
  WHERE d.refobjid <> r.ev_class
),
lv(oid, lvl) AS (
  SELECT oid, 0 FROM vw
  UNION ALL
  SELECT vd.view_oid, lv.lvl + 1 FROM lv JOIN vdep vd ON vd.dep_oid = lv.oid JOIN vw ON vw.oid = vd.view_oid
),
vlevel AS (SELECT oid, max(lvl) AS lvl FROM lv GROUP BY oid),
pol AS (
  SELECT p.oid, p.polname, p.polcmd, p.polpermissive, p.polroles, p.polqual, p.polwithcheck, p.polrelid,
         n.nspname, c.relname
  FROM pg_policy p
  JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'storage')
),
trg AS (
  SELECT t.oid, t.tgname, t.tgrelid
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE NOT t.tgisinternal
    AND ( c.oid IN (SELECT oid FROM tbl) OR c.oid IN (SELECT oid FROM vw)
          OR (c.relnamespace IN ('auth'::regnamespace, 'storage'::regnamespace) AND p.pronamespace = 'public'::regnamespace) )
),
con AS (
  SELECT co.oid, co.conname, co.contype, co.conrelid
  FROM pg_constraint co WHERE co.conrelid IN (SELECT oid FROM tbl)
),
idx AS (
  SELECT i.indexrelid
  FROM pg_index i
  WHERE i.indrelid IN (SELECT oid FROM tbl)
    AND NOT EXISTS (SELECT 1 FROM pg_constraint co WHERE co.conindid = i.indexrelid AND co.conrelid = i.indrelid AND co.contype IN ('p', 'u', 'x'))
),
typ AS (
  SELECT t.oid, t.typname, t.typtype
  FROM pg_type t
  WHERE t.typnamespace = 'public'::regnamespace AND t.typtype IN ('e', 'd')
    AND t.oid NOT IN (SELECT objid FROM extdep_type)
),
roles_of_interest AS (
  SELECT oid, rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')
),
parts(ord, sub, txt) AS (

  -- 0: Anfang, Schutz gegen versehentliches Ausfuehren im falschen Projekt
  SELECT 0, '', 'BEGIN;' || E'\n' || 'SET LOCAL check_function_bodies = false;'
  UNION ALL
  SELECT 1, '', $guard$
DO $g$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','v','m','S','p')) THEN
    RAISE EXCEPTION 'Aborted: schema public is not empty. This is probably NOT the sandbox project. Nothing was changed.';
  END IF;
END
$g$;$guard$

  -- Warnings for things this script does not rebuild
  UNION ALL
  SELECT 2, '', '-- WARNING: ' || n || ' partitioned tables/partitions are NOT rebuilt.'
  FROM (SELECT count(*) AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND (relkind = 'p' OR relispartition)) x WHERE n > 0
  UNION ALL
  SELECT 2, '', '-- WARNING: ' || n || ' aggregate functions are NOT rebuilt.'
  FROM (SELECT count(*) AS n FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind = 'a' AND oid NOT IN (SELECT objid FROM extdep_proc)) x WHERE n > 0
  UNION ALL
  SELECT 2, '', '-- WARNING: ' || n || ' columns have their own permissions (column ACL) that are NOT rebuilt.'
  FROM (SELECT count(*) AS n FROM pg_attribute a JOIN tbl ON tbl.oid = a.attrelid WHERE a.attacl IS NOT NULL AND NOT a.attisdropped) x WHERE n > 0

  -- 20: Erweiterungen
  UNION ALL
  SELECT 20, e.extname, format('CREATE EXTENSION IF NOT EXISTS %I WITH SCHEMA %I;', e.extname, n.nspname)
  FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname <> 'plpgsql'

  -- 30: Typen
  UNION ALL
  SELECT 30, t.typname,
         format('CREATE TYPE public.%I AS ENUM (%s);', t.typname,
                (SELECT string_agg(quote_literal(e.enumlabel), ', ' ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = t.oid))
  FROM typ t WHERE t.typtype = 'e'
  UNION ALL
  SELECT 30, t.typname,
         format('CREATE DOMAIN public.%I AS %s%s%s;', t.typname,
                format_type(t.typbasetype, t.typtypmod),
                CASE WHEN t.typdefault IS NOT NULL THEN ' DEFAULT ' || t.typdefault ELSE '' END,
                CASE WHEN t.typnotnull THEN ' NOT NULL' ELSE '' END)
  FROM pg_type t WHERE t.oid IN (SELECT oid FROM typ WHERE typtype = 'd')
  UNION ALL
  SELECT 31, t.typname || '.' || co.conname,
         format('ALTER DOMAIN public.%I ADD CONSTRAINT %I %s;', t.typname, co.conname, pg_get_constraintdef(co.oid))
  FROM pg_constraint co JOIN typ t ON t.oid = co.contypid

  -- 40: Sequenzen
  UNION ALL
  SELECT 40, s.sequencename,
         format('CREATE SEQUENCE public.%I AS %s INCREMENT BY %s MINVALUE %s MAXVALUE %s START WITH %s CACHE %s %sCYCLE;',
                s.sequencename, s.data_type, s.increment_by, s.min_value, s.max_value, s.start_value, s.cache_size,
                CASE WHEN s.cycle THEN '' ELSE 'NO ' END)
  FROM pg_sequences s WHERE s.schemaname = 'public' AND s.sequencename IN (SELECT relname FROM seq)

  -- 50: tables (without defaults, which come after the functions)
  UNION ALL
  SELECT 50, t.relname,
         format('CREATE %sTABLE public.%I (' || E'\n  ' || '%s' || E'\n' || ');',
                CASE WHEN t.relpersistence = 'u' THEN 'UNLOGGED ' ELSE '' END,
                t.relname,
                (SELECT string_agg(
                    quote_ident(a.attname) || ' ' || format_type(a.atttypid, a.atttypmod)
                    || CASE a.attidentity WHEN 'a' THEN ' GENERATED ALWAYS AS IDENTITY' WHEN 'd' THEN ' GENERATED BY DEFAULT AS IDENTITY' ELSE '' END
                    || CASE WHEN a.attgenerated = 's' THEN ' GENERATED ALWAYS AS (' || pg_get_expr(ad.adbin, ad.adrelid) || ') STORED' ELSE '' END
                    || CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END,
                    E',\n  ' ORDER BY a.attnum)
                 FROM pg_attribute a
                 LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
                 WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped))
  FROM tbl t

  -- 60: functions and procedures
  UNION ALL
  SELECT 60, f.proname || '(' || f.args || ')', pg_get_functiondef(f.oid) || ';'
  FROM fn f

  -- 70: Standardwerte
  UNION ALL
  SELECT 70, t.relname || '.' || lpad(a.attnum::text, 5, '0'),
         format('ALTER TABLE public.%I ALTER COLUMN %I SET DEFAULT %s;', t.relname, a.attname, pg_get_expr(ad.adbin, ad.adrelid))
  FROM tbl t
  JOIN pg_attrdef ad ON ad.adrelid = t.oid
  JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ad.adnum
  WHERE NOT a.attisdropped AND a.attgenerated = '' AND a.attidentity = ''

  -- 75: Sequenzen gehoeren zu Spalten (serial)
  UNION ALL
  SELECT 75, s.relname,
         format('ALTER SEQUENCE public.%I OWNED BY public.%I.%I;', s.relname, t.relname, a.attname)
  FROM pg_depend d
  JOIN pg_class s ON s.oid = d.objid AND s.relkind = 'S'
  JOIN pg_class t ON t.oid = d.refobjid
  JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
  WHERE d.deptype = 'a' AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass
    AND s.oid IN (SELECT oid FROM seq) AND t.oid IN (SELECT oid FROM tbl)

  -- 80: Primaer-, Unique-, Check-, Exclusion-Bedingungen
  UNION ALL
  SELECT 80, t.relname || '.' || c.conname,
         format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;', t.relname, c.conname, pg_get_constraintdef(c.oid))
  FROM con c JOIN tbl t ON t.oid = c.conrelid WHERE c.contype IN ('p', 'u', 'c', 'x')

  -- 85: Fremdschluessel
  UNION ALL
  SELECT 85, t.relname || '.' || c.conname,
         format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;', t.relname, c.conname, pg_get_constraintdef(c.oid))
  FROM con c JOIN tbl t ON t.oid = c.conrelid WHERE c.contype = 'f'

  -- 90: Indizes
  UNION ALL
  SELECT 90, ic.relname, pg_get_indexdef(i.indexrelid) || ';'
  FROM idx i JOIN pg_class ic ON ic.oid = i.indexrelid

  -- 100: Ansichten (abhaengige zuletzt)
  UNION ALL
  SELECT 100, lpad(vl.lvl::text, 3, '0') || v.relname,
         CASE v.relkind WHEN 'm' THEN format('CREATE MATERIALIZED VIEW public.%I AS %s WITH DATA;', v.relname, trim(trailing ';' from pg_get_viewdef(v.oid)))
                        ELSE format('CREATE VIEW public.%I%s AS %s;', v.relname,
                                    CASE WHEN v.reloptions IS NOT NULL THEN ' WITH (' || array_to_string(v.reloptions, ', ') || ')' ELSE '' END,
                                    trim(trailing ';' from pg_get_viewdef(v.oid))) END
  FROM vw v JOIN vlevel vl ON vl.oid = v.oid

  -- 110: Trigger
  UNION ALL
  SELECT 110, c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || ';'
  FROM trg t JOIN pg_class c ON c.oid = t.tgrelid

  -- 120: row-level security (RLS) and policies
  UNION ALL
  SELECT 120, t.relname, format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t.relname)
  FROM tbl t WHERE t.relrowsecurity
  UNION ALL
  SELECT 121, t.relname, format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t.relname)
  FROM tbl t WHERE t.relforcerowsecurity
  UNION ALL
  SELECT 125, p.nspname || '.' || p.relname || '.' || p.polname,
         format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;',
                p.polname, p.nspname, p.relname,
                CASE WHEN p.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END,
                CASE p.polcmd WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' ELSE 'ALL' END,
                CASE WHEN p.polroles = '{0}'::oid[] THEN 'public'
                     ELSE (SELECT string_agg(quote_ident(r.rolname), ', ' ORDER BY r.rolname) FROM pg_roles r WHERE r.oid = ANY (p.polroles)) END,
                CASE WHEN p.polqual IS NOT NULL THEN E'\n  USING (' || pg_get_expr(p.polqual, p.polrelid) || ')' ELSE '' END,
                CASE WHEN p.polwithcheck IS NOT NULL THEN E'\n  WITH CHECK (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')' ELSE '' END)
  FROM pol p

  -- 130: Berechtigungen. Erst alles entziehen, dann genau das vergeben, was live gilt.
  UNION ALL
  SELECT 130, c.relname, format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role;', c.relname)
  FROM (SELECT oid, relname FROM tbl UNION ALL SELECT oid, relname FROM vw) c
  UNION ALL
  SELECT 131, g.relname || '.' || g.grantee_name,
         format('GRANT %s ON TABLE public.%I TO %s%s;', g.privs, g.relname, g.grantee_name, CASE WHEN g.grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM (
    SELECT c.relname,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
           a.is_grantable AS grantable,
           string_agg(a.privilege_type, ', ' ORDER BY a.privilege_type) AS privs
    FROM (SELECT oid, relname FROM tbl UNION ALL SELECT oid, relname FROM vw) c
    JOIN pg_class pc ON pc.oid = c.oid
    CROSS JOIN LATERAL aclexplode(pc.relacl) a
    LEFT JOIN roles_of_interest r ON r.oid = a.grantee
    WHERE a.grantee = 0 OR r.oid IS NOT NULL
    GROUP BY c.relname, CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END, a.is_grantable
  ) g
  UNION ALL
  SELECT 132, s.relname, format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated, service_role;', s.relname)
  FROM pg_class s WHERE s.relnamespace = 'public'::regnamespace AND s.relkind = 'S'
    AND s.oid NOT IN (SELECT objid FROM extdep)
  UNION ALL
  SELECT 133, g.relname || '.' || g.grantee_name,
         format('GRANT %s ON SEQUENCE public.%I TO %s%s;', g.privs, g.relname, g.grantee_name, CASE WHEN g.grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM (
    SELECT pc.relname,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
           a.is_grantable AS grantable,
           string_agg(a.privilege_type, ', ' ORDER BY a.privilege_type) AS privs
    FROM pg_class pc
    CROSS JOIN LATERAL aclexplode(pc.relacl) a
    LEFT JOIN roles_of_interest r ON r.oid = a.grantee
    WHERE pc.relnamespace = 'public'::regnamespace AND pc.relkind = 'S' AND pc.oid NOT IN (SELECT objid FROM extdep)
      AND (a.grantee = 0 OR r.oid IS NOT NULL)
    GROUP BY pc.relname, CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END, a.is_grantable
  ) g
  UNION ALL
  SELECT 134, f.proname || '(' || f.args || ')',
         format('REVOKE ALL ON %s public.%I(%s) FROM PUBLIC, anon, authenticated, service_role;',
                CASE f.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, f.proname, f.args)
  FROM fn f
  UNION ALL
  SELECT 135, f.proname || '(' || f.args || ')',
         format('GRANT EXECUTE ON %s public.%I(%s) TO PUBLIC;', CASE f.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END, f.proname, f.args)
  FROM fn f WHERE f.proacl IS NULL
  UNION ALL
  SELECT 136, g.sig || '.' || g.grantee_name,
         format('GRANT EXECUTE ON %s public.%I(%s) TO %s%s;', g.kind, g.proname, g.args, g.grantee_name, CASE WHEN g.grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM (
    SELECT f.proname || '(' || f.args || ')' AS sig, f.proname, f.args,
           CASE f.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END AS kind,
           CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
           a.is_grantable AS grantable
    FROM fn f
    CROSS JOIN LATERAL aclexplode(f.proacl) a
    LEFT JOIN roles_of_interest r ON r.oid = a.grantee
    WHERE a.grantee = 0 OR r.oid IS NOT NULL
  ) g

  -- 140: storage buckets (settings only, no files)
  UNION ALL
  SELECT 140, b.id,
         format('INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES (%L, %L, %L, %L, %L) ON CONFLICT (id) DO NOTHING;',
                b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types)
  FROM storage.buckets b

  -- 150: cross-check. Recounts in the sandbox project and aborts if anything is missing.
  UNION ALL
  SELECT 150, '', format($chk$
DO $c$
DECLARE
  bad text := '';
  n bigint;
BEGIN
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relispartition AND c.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass);
  IF n <> %1$s THEN bad := bad || format(' Tables: %%s instead of %1$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v','m') AND c.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass);
  IF n <> %2$s THEN bad := bad || format(' Views: %%s instead of %2$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f','p') AND p.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_proc'::regclass);
  IF n <> %3$s THEN bad := bad || format(' Functions: %%s instead of %3$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace ns ON ns.oid = c.relnamespace WHERE ns.nspname IN ('public','storage');
  IF n <> %4$s THEN bad := bad || format(' Policies: %%s instead of %4$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_constraint co JOIN pg_class c ON c.oid = co.conrelid WHERE co.contype IN ('p','u','c','x','f') AND c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relispartition AND c.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass);
  IF n <> %5$s THEN bad := bad || format(' Constraints: %%s instead of %5$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relispartition AND c.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass);
  IF n <> %6$s THEN bad := bad || format(' Indexes: %%s instead of %6$s;', n); END IF;
  SELECT count(*) INTO n FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity AND NOT c.relispartition AND c.oid NOT IN (SELECT objid FROM pg_depend WHERE deptype = 'e' AND classid = 'pg_class'::regclass);
  IF n <> %7$s THEN bad := bad || format(' Tables with RLS: %%s instead of %7$s;', n); END IF;
  SELECT count(*) INTO n FROM storage.buckets;
  IF n <> %8$s THEN bad := bad || format(' Buckets: %%s instead of %8$s;', n); END IF;
  IF bad <> '' THEN
    RAISE EXCEPTION 'Cross-check failed, everything is rolled back:%%', bad;
  END IF;
END
$c$;$chk$,
     (SELECT count(*) FROM tbl),
     (SELECT count(*) FROM vw),
     (SELECT count(*) FROM fn),
     (SELECT count(*) FROM pol),
     (SELECT count(*) FROM pg_constraint co JOIN tbl ON tbl.oid = co.conrelid WHERE co.contype IN ('p','u','c','x','f')),
     (SELECT count(*) FROM pg_index i JOIN tbl ON tbl.oid = i.indrelid),
     (SELECT count(*) FROM tbl WHERE relrowsecurity),
     (SELECT count(*) FROM storage.buckets))

  -- 160: finish and control query (single column, as always)
  UNION ALL
  SELECT 160, '', 'COMMIT;'
  UNION ALL
  SELECT 161, '', format($fin$SELECT format('%%s tables, %%s functions, %%s policies checked, 0 errors.', %s, %s, %s) AS result;$fin$,
     (SELECT count(*) FROM tbl), (SELECT count(*) FROM fn), (SELECT count(*) FROM pol))
)
SELECT string_agg(txt, E'\n\n' ORDER BY ord, sub) AS sandbox_setup FROM parts;
