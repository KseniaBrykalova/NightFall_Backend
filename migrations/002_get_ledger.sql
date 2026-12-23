CREATE OR REPLACE FUNCTION public.get_ledger(
  owner_id integer,
  moscow_today date,
  check_schedule boolean DEFAULT true
)
RETURNS json
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
  SELECT CASE WHEN check_schedule AND (
    EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.user_id = owner_id AND s.date IS NOT NULL
        AND (s.scheduled_through IS NULL OR s.scheduled_through <= moscow_today)
    ) OR EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.user_id = owner_id AND p.automatic AND NOT p.paid AND p.date <= moscow_today
    )
  ) THEN NULL ELSE json_build_object(
    'subscriptions', COALESCE((
      SELECT json_agg(s ORDER BY s.date, s.id) FROM public.subscriptions s WHERE s.user_id = owner_id
    ), '[]'::json),
    'payments', COALESCE((
      SELECT json_agg(p ORDER BY p.date, p.id) FROM public.payments p WHERE p.user_id = owner_id
    ), '[]'::json)
  ) END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_ledger(integer, date, boolean) FROM PUBLIC;

DO $block$
BEGIN
  -- Supabase can grant API roles execution via default privileges.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.get_ledger(integer, date, boolean) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION public.get_ledger(integer, date, boolean) FROM authenticated;
  END IF;
END;
$block$;
