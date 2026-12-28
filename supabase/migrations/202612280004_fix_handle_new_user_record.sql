-- =============================================================================
-- Money — Personal Finance OS
-- Migration 0004: Fix unassigned record check in private.handle_new_user()
-- =============================================================================

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_count integer;
  v_role text := 'member';
  v_invite public.user_invitations%rowtype;
  v_has_invite boolean := false;
  v_workspace_id uuid;
  v_full_name text;
begin
  perform pg_advisory_xact_lock(73071001);

  select count(*) into v_user_count from public.profiles;

  if v_user_count >= 5 then
    raise exception 'Maximum of 5 user accounts has been reached on this Money instance.';
  end if;

  if v_user_count = 0 then
    v_role := 'owner';
  else
    select * into v_invite
    from public.user_invitations
    where lower(email) = lower(coalesce(new.email, ''))
      and accepted_at is null
      and revoked_at is null
      and expires_at > now()
    order by created_at desc
    limit 1;

    if not found then
      raise exception 'Registration is invite-only. Ask the Money owner to invite %.', coalesce(new.email, '');
    end if;
    v_has_invite := true;
  end if;

  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'User'), '@', 1));

  insert into public.profiles (id, email, full_name, avatar_url, app_role)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@local.invalid'),
    v_full_name,
    new.raw_user_meta_data ->> 'avatar_url',
    v_role
  );

  insert into public.user_preferences (user_id) values (new.id);
  insert into public.ai_settings (user_id) values (new.id);

  insert into public.workspaces (name, kind, currency, owner_id)
  values ('Personal', 'personal', 'INR', new.id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role, invited_by)
  values (v_workspace_id, new.id, 'owner', new.id);

  perform public.seed_workspace_indian_categories(v_workspace_id, null, false);

  if v_has_invite then
    update public.user_invitations
    set accepted_by = new.id,
        accepted_at = now()
    where id = v_invite.id;

    if v_invite.workspace_id is not null then
      insert into public.workspace_members (workspace_id, user_id, role, invited_by)
      values (v_invite.workspace_id, new.id, coalesce(v_invite.workspace_role, 'editor'), v_invite.invited_by)
      on conflict (workspace_id, user_id) do nothing;
    end if;
  end if;

  return new;
end;
$$;
