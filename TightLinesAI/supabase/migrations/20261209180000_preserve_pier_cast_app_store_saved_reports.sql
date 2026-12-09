create function public.claim_pier_cast_audited_report(
  p_user_id uuid,
  p_report_key text,
  p_envelope jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved_envelope jsonb;
begin
  -- Share the original claim lock and quota across both app versions.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':pier_cast', 0));

  select envelope into saved_envelope
  from public.pier_cast_report_claims
  where user_id = p_user_id and report_key = p_report_key;
  if found then
    return saved_envelope;
  end if;

  -- Preserve a matching report from the pre-migration entitlement table.
  insert into public.pier_cast_report_claims (user_id, report_key, envelope, used_at)
  select user_id, report_key, envelope, used_at
  from public.feature_report_trials
  where user_id = p_user_id and feature = 'pier_cast' and report_key = p_report_key
  returning envelope into saved_envelope;
  if found then
    return saved_envelope;
  end if;

  return public.claim_pier_cast_report(p_user_id, p_report_key, p_envelope);
end;
$$;

revoke all on function public.claim_pier_cast_audited_report(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.claim_pier_cast_audited_report(uuid,text,jsonb) to service_role;
