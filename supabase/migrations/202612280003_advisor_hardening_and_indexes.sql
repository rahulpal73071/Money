-- =============================================================================
-- Money — Personal Finance OS
-- Migration 0003: Security Advisor Hardening & Missing FK Indexes
-- =============================================================================

-- Move handle_new_user trigger function out of exposed public schema into private
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_count integer;
  v_role text := 'member';
  v_invite record;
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

  if v_invite.id is not null then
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

drop function if exists public.handle_new_user();
drop function if exists public.needs_initial_owner();

-- Add covering indexes for all remaining foreign keys
create index if not exists account_balance_history_created_by_idx on public.account_balance_history (created_by);
create index if not exists ai_conversations_workspace_idx on public.ai_conversations (workspace_id);
create index if not exists ai_messages_user_idx on public.ai_messages (user_id);
create index if not exists audit_logs_user_idx on public.audit_logs (user_id);
create index if not exists budget_templates_created_by_idx on public.budget_templates (created_by);
create index if not exists debt_payments_tx_idx on public.debt_payments (transaction_id);
create index if not exists financial_challenges_category_idx on public.financial_challenges (category_id);
create index if not exists goal_contributions_tx_idx on public.goal_contributions (transaction_id);
create index if not exists reminders_user_idx on public.reminders (user_id);
create index if not exists transactions_created_by_idx on public.transactions (created_by);
create index if not exists transactions_debt_idx on public.transactions (debt_id);
create index if not exists transactions_goal_idx on public.transactions (goal_id);
create index if not exists transactions_recurring_rule_idx on public.transactions (recurring_rule_id);
create index if not exists transactions_subscription_idx on public.transactions (subscription_id);
create index if not exists user_invitations_accepted_by_idx on public.user_invitations (accepted_by);
create index if not exists workspace_members_invited_by_idx on public.workspace_members (invited_by);
