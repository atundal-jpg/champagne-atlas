-- Supabase lager public.rls_auto_enable() (hendelsestrigger for «Enable RLS on new tables automatically»).
-- Den trenger ikke være kallbar fra API-et.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
