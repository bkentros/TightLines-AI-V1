-- Keep saved reports available to the owner-only Edge Function via service_role.
revoke select on table public.color_picker_reports from public, anon, authenticated;
