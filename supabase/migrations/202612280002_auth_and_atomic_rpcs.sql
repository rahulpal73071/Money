-- =============================================================================
-- Money — Personal Finance OS
-- Migration 0002: Auth Guard (Max 5 Users), Triggers, Atomic RPCs & Seeding
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Generic updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  tbl text;
  ts_tables text[] := array[
    'profiles', 'user_preferences', 'workspaces', 'accounts',
    'category_groups', 'categories', 'budget_months', 'budget_allocations',
    'budget_targets', 'budget_templates', 'merchants', 'savings_goals',
    'debts', 'subscriptions', 'recurring_rules', 'transactions',
    'investment_assets', 'financial_challenges', 'ai_settings', 'ai_conversations'
  ];
begin
  foreach tbl in array ts_tables loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', tbl, tbl);
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function private.set_updated_at()', tbl, tbl);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Seed Indian Category Template Helper
-- -----------------------------------------------------------------------------
create or replace function public.seed_workspace_indian_categories(
  p_workspace_id uuid,
  p_selected_groups text[] default null,
  p_is_demo boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_group_id uuid;
  v_all boolean := (p_selected_groups is null or array_length(p_selected_groups, 1) is null);
begin
  if (select auth.uid()) is not null and not private.can_write_workspace(p_workspace_id) then
    raise exception 'Permission denied for workspace %', p_workspace_id;
  end if;

  if exists (
    select 1 from public.category_groups
    where workspace_id = p_workspace_id and is_demo = p_is_demo
  ) then
    return;
  end if;

  if v_all or 'Housing & Utilities' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Housing & Utilities', 1, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Rent & Maintenance', 'home', '#2563eb', 'expense', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Electricity & Gas', 'zap', '#d97706', 'expense', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'Internet & Wi-Fi', 'wifi', '#0891b2', 'expense', 3, p_is_demo),
      (p_workspace_id, v_group_id, 'Mobile Recharge', 'smartphone', '#7c3aed', 'expense', 4, p_is_demo);
  end if;

  if v_all or 'Daily Living & Food' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Daily Living & Food', 2, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Groceries & Dairy', 'shopping-basket', '#15803d', 'expense', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Dining & Food Delivery', 'utensils', '#ea580c', 'expense', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'Domestic Help & Services', 'sparkles', '#64748b', 'expense', 3, p_is_demo),
      (p_workspace_id, v_group_id, 'Miscellaneous', 'package', '#71717a', 'expense', 4, p_is_demo);
  end if;

  if v_all or 'Transport & Fuel' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Transport & Fuel', 3, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Petrol & Diesel', 'fuel', '#dc2626', 'expense', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Metro, Auto & Cab', 'car', '#0284c7', 'expense', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'Vehicle Service & FASTag', 'wrench', '#475569', 'expense', 3, p_is_demo);
  end if;

  if v_all or 'Health & Education' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Health & Education', 4, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Medical & Pharmacy', 'heart-pulse', '#be123c', 'expense', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Gym & Fitness', 'dumbbell', '#059669', 'expense', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'Education & Upskilling', 'graduation-cap', '#4f46e5', 'expense', 3, p_is_demo),
      (p_workspace_id, v_group_id, 'Insurance Premiums', 'shield-check', '#0f766e', 'expense', 4, p_is_demo);
  end if;

  if v_all or 'Lifestyle & Subscriptions' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Lifestyle & Subscriptions', 5, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Subscriptions & OTT', 'tv', '#9333ea', 'expense', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Shopping & Personal Care', 'shopping-bag', '#db2777', 'expense', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'Entertainment & Outings', 'film', '#c026d3', 'expense', 3, p_is_demo),
      (p_workspace_id, v_group_id, 'Travel & Holidays', 'plane', '#0369a1', 'expense', 4, p_is_demo);
  end if;

  if v_all or 'Savings & Investments' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Savings & Investments', 6, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Emergency Fund', 'shield', '#15803d', 'savings', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Mutual Funds & SIP', 'trending-up', '#166534', 'savings', 2, p_is_demo),
      (p_workspace_id, v_group_id, 'PPF / NPS / Gold', 'landmark', '#ca8a04', 'savings', 3, p_is_demo),
      (p_workspace_id, v_group_id, 'Goal Savings', 'target', '#0d9488', 'savings', 4, p_is_demo);
  end if;

  if v_all or 'Debt & EMIs' = any(p_selected_groups) then
    insert into public.category_groups (workspace_id, name, sort_order, is_demo)
    values (p_workspace_id, 'Debt & EMIs', 7, p_is_demo)
    returning id into v_group_id;

    insert into public.categories (workspace_id, group_id, name, icon, color, kind, sort_order, is_demo) values
      (p_workspace_id, v_group_id, 'Loan EMIs', 'credit-card', '#b91c1c', 'debt', 1, p_is_demo),
      (p_workspace_id, v_group_id, 'Credit Card Repayment', 'receipt', '#991b1b', 'debt', 2, p_is_demo);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Bootstrap Status, Shared Workspace Invite & Strict 5-User Auth Trigger
-- -----------------------------------------------------------------------------
create or replace function public.needs_initial_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles);
$$;

create or replace function public.handle_new_user()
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
  for each row execute function public.handle_new_user();

create or replace function public.add_existing_user_to_workspace(
  p_workspace_id uuid,
  p_email text,
  p_role text default 'editor'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_user record;
  v_ws record;
begin
  if not private.is_workspace_owner(p_workspace_id) then
    raise exception 'Only the workspace owner can add members';
  end if;

  if p_role not in ('editor', 'viewer') then
    raise exception 'Role must be editor or viewer';
  end if;

  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found or v_ws.kind <> 'shared' then
    raise exception 'Members can only be added to shared household workspaces';
  end if;

  select id, full_name, email into v_target_user
  from public.profiles
  where lower(email) = lower(trim(p_email))
  limit 1;

  if not found then
    return jsonb_build_object('added', false, 'reason', 'user_not_registered');
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, invited_by)
  values (p_workspace_id, v_target_user.id, p_role, (select auth.uid()))
  on conflict (workspace_id, user_id) do update set role = excluded.role;

  return jsonb_build_object(
    'added', true,
    'user_id', v_target_user.id,
    'full_name', v_target_user.full_name,
    'role', p_role
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Atomic Balance Recomputation & Transaction RPCs
-- -----------------------------------------------------------------------------
create or replace function private.recompute_account_balance(p_account_id uuid)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opening numeric(14,2);
  v_delta numeric(14,2);
  v_new_balance numeric(14,2);
  v_is_demo boolean;
begin
  select opening_balance, is_demo
  into v_opening, v_is_demo
  from public.accounts
  where id = p_account_id
  for update;

  if not found then
    return 0;
  end if;

  select coalesce(sum(
    case
      when t.account_id = p_account_id and t.type in ('income', 'refund') then t.amount
      when t.account_id = p_account_id and t.type in ('expense', 'transfer') then -t.amount
      when t.transfer_account_id = p_account_id and t.type = 'transfer' then t.amount
      else 0
    end
  ), 0)
  into v_delta
  from public.transactions t
  where t.deleted_at is null
    and t.is_demo = v_is_demo
    and (t.account_id = p_account_id or t.transfer_account_id = p_account_id);

  v_new_balance := v_opening + v_delta;

  update public.accounts
  set current_balance = v_new_balance,
      updated_at = now()
  where id = p_account_id;

  return v_new_balance;
end;
$$;

revoke execute on function private.recompute_account_balance(uuid) from public, anon;
grant execute on function private.recompute_account_balance(uuid) to authenticated;

create or replace function public.create_transaction_atomic(
  p_workspace_id uuid,
  p_type text,
  p_amount numeric,
  p_transaction_date date,
  p_description text,
  p_merchant_name text,
  p_category_id uuid,
  p_account_id uuid,
  p_transfer_account_id uuid default null,
  p_payment_method text default 'upi',
  p_notes text default '',
  p_is_cleared boolean default true,
  p_is_recurring boolean default false,
  p_import_hash text default null,
  p_is_demo boolean default false,
  p_splits jsonb default '[]'::jsonb,
  p_tag_names text[] default '{}',
  p_goal_id uuid default null,
  p_debt_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tx_id uuid;
  v_split jsonb;
  v_split_sum numeric(14,2) := 0;
  v_is_split boolean := false;
  v_merchant_id uuid;
  v_norm_merchant text;
  v_tag text;
  v_tag_id uuid;
  v_new_bal numeric(14,2);
  v_dest_bal numeric(14,2);
begin
  if not private.can_write_workspace(p_workspace_id) then
    raise exception 'Write access denied for workspace';
  end if;

  if p_amount <= 0 then
    raise exception 'Transaction amount must be positive';
  end if;

  if p_type = 'transfer' and (p_transfer_account_id is null or p_transfer_account_id = p_account_id) then
    raise exception 'Transfers require a distinct destination account';
  end if;

  if jsonb_typeof(p_splits) = 'array' and jsonb_array_length(p_splits) > 0 then
    v_is_split := true;
    for v_split in select * from jsonb_array_elements(p_splits) loop
      v_split_sum := v_split_sum + round((v_split ->> 'amount')::numeric, 2);
    end loop;
    if v_split_sum <> round(p_amount, 2) then
      raise exception 'Split amounts (%) must equal total transaction amount (%)', v_split_sum, p_amount;
    end if;
  end if;

  v_norm_merchant := lower(trim(coalesce(p_merchant_name, '')));
  if v_norm_merchant <> '' then
    insert into public.merchants (workspace_id, name, normalized_name, default_category_id, default_payment_method, transaction_count, is_demo)
    values (p_workspace_id, trim(p_merchant_name), v_norm_merchant, p_category_id, p_payment_method, 1, p_is_demo)
    on conflict (workspace_id, normalized_name, is_demo)
    do update set
      transaction_count = public.merchants.transaction_count + 1,
      default_category_id = coalesce(excluded.default_category_id, public.merchants.default_category_id),
      updated_at = now()
    returning id into v_merchant_id;
  end if;

  insert into public.transactions (
    workspace_id, created_by, type, amount, transaction_date, description,
    merchant_id, merchant_name, category_id, account_id, transfer_account_id,
    payment_method, notes, is_split, is_recurring, goal_id, debt_id,
    is_cleared, import_hash, is_demo
  )
  values (
    p_workspace_id, (select auth.uid()), p_type, round(p_amount, 2), p_transaction_date,
    coalesce(p_description, ''), v_merchant_id, coalesce(trim(p_merchant_name), ''),
    case when p_type = 'transfer' or v_is_split then null else p_category_id end,
    p_account_id,
    case when p_type = 'transfer' then p_transfer_account_id else null end,
    coalesce(p_payment_method, 'upi'), coalesce(p_notes, ''), v_is_split, p_is_recurring,
    p_goal_id, p_debt_id, coalesce(p_is_cleared, true), p_import_hash, p_is_demo
  )
  returning id into v_tx_id;

  if v_is_split then
    for v_split in select * from jsonb_array_elements(p_splits) loop
      insert into public.transaction_splits (workspace_id, transaction_id, category_id, amount, notes, is_demo)
      values (
        p_workspace_id,
        v_tx_id,
        (v_split ->> 'category_id')::uuid,
        round((v_split ->> 'amount')::numeric, 2),
        coalesce(v_split ->> 'notes', ''),
        p_is_demo
      );
    end loop;
  end if;

  if p_tag_names is not null and array_length(p_tag_names, 1) > 0 then
    foreach v_tag in array p_tag_names loop
      v_tag := trim(v_tag);
      if v_tag <> '' then
        insert into public.tags (workspace_id, name, is_demo)
        values (p_workspace_id, v_tag, p_is_demo)
        on conflict (workspace_id, name, is_demo) do update set name = excluded.name
        returning id into v_tag_id;

        insert into public.transaction_tags (transaction_id, tag_id, workspace_id)
        values (v_tx_id, v_tag_id, p_workspace_id)
        on conflict do nothing;
      end if;
    end loop;
  end if;

  v_new_bal := private.recompute_account_balance(p_account_id);
  insert into public.account_balance_history (workspace_id, account_id, balance, source, note, is_demo, created_by)
  values (p_workspace_id, p_account_id, v_new_bal, 'transaction', coalesce(p_description, p_type), p_is_demo, (select auth.uid()));

  if p_type = 'transfer' and p_transfer_account_id is not null then
    v_dest_bal := private.recompute_account_balance(p_transfer_account_id);
    insert into public.account_balance_history (workspace_id, account_id, balance, source, note, is_demo, created_by)
    values (p_workspace_id, p_transfer_account_id, v_dest_bal, 'transaction', 'Transfer in: ' || coalesce(p_description, ''), p_is_demo, (select auth.uid()));
  end if;

  if p_goal_id is not null then
    insert into public.goal_contributions (workspace_id, goal_id, transaction_id, amount, contribution_date, note, is_demo)
    values (p_workspace_id, p_goal_id, v_tx_id, round(p_amount, 2), p_transaction_date, coalesce(p_description, ''), p_is_demo);

    update public.savings_goals
    set current_amount = current_amount + round(p_amount, 2),
        status = case when current_amount + round(p_amount, 2) >= target_amount then 'completed' else status end
    where id = p_goal_id and workspace_id = p_workspace_id;
  end if;

  if p_debt_id is not null then
    insert into public.debt_payments (workspace_id, debt_id, transaction_id, amount, principal_component, interest_component, payment_date, note, is_demo)
    values (p_workspace_id, p_debt_id, v_tx_id, round(p_amount, 2), round(p_amount, 2), 0, p_transaction_date, coalesce(p_description, ''), p_is_demo);

    update public.debts
    set outstanding_amount = greatest(0, outstanding_amount - round(p_amount, 2))
    where id = p_debt_id and workspace_id = p_workspace_id;
  end if;

  insert into public.audit_logs (workspace_id, user_id, action, entity_type, entity_id, after_state)
  values (
    p_workspace_id, (select auth.uid()), 'create', 'transaction', v_tx_id,
    jsonb_build_object('type', p_type, 'amount', p_amount, 'account_id', p_account_id, 'transfer_account_id', p_transfer_account_id, 'date', p_transaction_date)
  );

  return v_tx_id;
end;
$$;

create or replace function public.update_transaction_atomic(
  p_tx_id uuid,
  p_type text,
  p_amount numeric,
  p_transaction_date date,
  p_description text,
  p_merchant_name text,
  p_category_id uuid,
  p_account_id uuid,
  p_transfer_account_id uuid default null,
  p_payment_method text default 'upi',
  p_notes text default '',
  p_is_cleared boolean default true,
  p_splits jsonb default '[]'::jsonb,
  p_tag_names text[] default '{}'
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old record;
  v_split jsonb;
  v_split_sum numeric(14,2) := 0;
  v_is_split boolean := false;
  v_tag text;
  v_tag_id uuid;
begin
  select * into v_old from public.transactions where id = p_tx_id for update;
  if not found then
    raise exception 'Transaction not found';
  end if;

  if not private.can_write_workspace(v_old.workspace_id) then
    raise exception 'Write access denied';
  end if;

  if p_amount <= 0 then
    raise exception 'Amount must be positive';
  end if;

  if p_type = 'transfer' and (p_transfer_account_id is null or p_transfer_account_id = p_account_id) then
    raise exception 'Transfers require a distinct destination account';
  end if;

  if jsonb_typeof(p_splits) = 'array' and jsonb_array_length(p_splits) > 0 then
    v_is_split := true;
    for v_split in select * from jsonb_array_elements(p_splits) loop
      v_split_sum := v_split_sum + round((v_split ->> 'amount')::numeric, 2);
    end loop;
    if v_split_sum <> round(p_amount, 2) then
      raise exception 'Split amounts must equal total amount';
    end if;
  end if;

  update public.transactions
  set type = p_type,
      amount = round(p_amount, 2),
      transaction_date = p_transaction_date,
      description = coalesce(p_description, ''),
      merchant_name = coalesce(trim(p_merchant_name), ''),
      category_id = case when p_type = 'transfer' or v_is_split then null else p_category_id end,
      account_id = p_account_id,
      transfer_account_id = case when p_type = 'transfer' then p_transfer_account_id else null end,
      payment_method = coalesce(p_payment_method, 'upi'),
      notes = coalesce(p_notes, ''),
      is_split = v_is_split,
      is_cleared = coalesce(p_is_cleared, true)
  where id = p_tx_id;

  delete from public.transaction_splits where transaction_id = p_tx_id;
  if v_is_split then
    for v_split in select * from jsonb_array_elements(p_splits) loop
      insert into public.transaction_splits (workspace_id, transaction_id, category_id, amount, notes, is_demo)
      values (
        v_old.workspace_id,
        p_tx_id,
        (v_split ->> 'category_id')::uuid,
        round((v_split ->> 'amount')::numeric, 2),
        coalesce(v_split ->> 'notes', ''),
        v_old.is_demo
      );
    end loop;
  end if;

  delete from public.transaction_tags where transaction_id = p_tx_id;
  if p_tag_names is not null and array_length(p_tag_names, 1) > 0 then
    foreach v_tag in array p_tag_names loop
      v_tag := trim(v_tag);
      if v_tag <> '' then
        insert into public.tags (workspace_id, name, is_demo)
        values (v_old.workspace_id, v_tag, v_old.is_demo)
        on conflict (workspace_id, name, is_demo) do update set name = excluded.name
        returning id into v_tag_id;

        insert into public.transaction_tags (transaction_id, tag_id, workspace_id)
        values (p_tx_id, v_tag_id, v_old.workspace_id)
        on conflict do nothing;
      end if;
    end loop;
  end if;

  perform private.recompute_account_balance(v_old.account_id);
  if v_old.transfer_account_id is not null then
    perform private.recompute_account_balance(v_old.transfer_account_id);
  end if;
  if p_account_id <> v_old.account_id then
    perform private.recompute_account_balance(p_account_id);
  end if;
  if p_transfer_account_id is not null and p_transfer_account_id <> coalesce(v_old.transfer_account_id, '00000000-0000-0000-0000-000000000000'::uuid) then
    perform private.recompute_account_balance(p_transfer_account_id);
  end if;

  insert into public.audit_logs (workspace_id, user_id, action, entity_type, entity_id, before_state, after_state)
  values (
    v_old.workspace_id, (select auth.uid()), 'update', 'transaction', p_tx_id,
    jsonb_build_object('type', v_old.type, 'amount', v_old.amount, 'account_id', v_old.account_id),
    jsonb_build_object('type', p_type, 'amount', p_amount, 'account_id', p_account_id)
  );
end;
$$;

create or replace function public.delete_transaction_atomic(
  p_tx_id uuid,
  p_hard boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tx record;
  v_goal_contrib record;
  v_debt_pay record;
begin
  select * into v_tx from public.transactions where id = p_tx_id for update;
  if not found then
    raise exception 'Transaction not found';
  end if;

  if not private.can_write_workspace(v_tx.workspace_id) then
    raise exception 'Write access denied';
  end if;

  -- Revert any linked goal contribution or debt payment
  for v_goal_contrib in select * from public.goal_contributions where transaction_id = p_tx_id loop
    update public.savings_goals
    set current_amount = greatest(0, current_amount - v_goal_contrib.amount),
        status = case when status = 'completed' and greatest(0, current_amount - v_goal_contrib.amount) < target_amount then 'active' else status end
    where id = v_goal_contrib.goal_id;
    delete from public.goal_contributions where id = v_goal_contrib.id;
  end loop;

  for v_debt_pay in select * from public.debt_payments where transaction_id = p_tx_id loop
    update public.debts
    set outstanding_amount = outstanding_amount + v_debt_pay.amount
    where id = v_debt_pay.debt_id;
    delete from public.debt_payments where id = v_debt_pay.id;
  end loop;

  if p_hard then
    delete from public.transactions where id = p_tx_id;
  else
    update public.transactions set deleted_at = now() where id = p_tx_id;
  end if;

  perform private.recompute_account_balance(v_tx.account_id);
  if v_tx.transfer_account_id is not null then
    perform private.recompute_account_balance(v_tx.transfer_account_id);
  end if;

  insert into public.audit_logs (workspace_id, user_id, action, entity_type, entity_id, before_state)
  values (
    v_tx.workspace_id, (select auth.uid()), 'delete', 'transaction', p_tx_id,
    jsonb_build_object('type', v_tx.type, 'amount', v_tx.amount, 'account_id', v_tx.account_id)
  );
end;
$$;

create or replace function public.reconcile_account_atomic(
  p_account_id uuid,
  p_actual_balance numeric,
  p_note text default 'Account reconciliation'
)
returns numeric
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_acc record;
  v_diff numeric(14,2);
  v_tx_type text;
begin
  select * into v_acc from public.accounts where id = p_account_id for update;
  if not found then
    raise exception 'Account not found';
  end if;

  if not private.can_write_workspace(v_acc.workspace_id) then
    raise exception 'Write access denied';
  end if;

  v_diff := round(p_actual_balance, 2) - v_acc.current_balance;

  if v_diff <> 0 then
    v_tx_type := case when v_diff > 0 then 'income' else 'expense' end;
    perform public.create_transaction_atomic(
      v_acc.workspace_id,
      v_tx_type,
      abs(v_diff),
      current_date,
      coalesce(nullif(trim(p_note), ''), 'Reconciliation Adjustment'),
      'Reconciliation',
      null,
      p_account_id,
      null,
      'other',
      'Balance reconciled from ' || v_acc.current_balance::text || ' to ' || round(p_actual_balance, 2)::text,
      true,
      false,
      null,
      v_acc.is_demo,
      '[]'::jsonb,
      array['reconciliation'],
      null,
      null
    );
  end if;

  update public.transactions
  set is_reconciled = true
  where account_id = p_account_id and deleted_at is null and is_cleared = true;

  update public.accounts
  set last_reconciled_at = now()
  where id = p_account_id;

  insert into public.account_balance_history (workspace_id, account_id, balance, source, note, is_demo, created_by)
  values (v_acc.workspace_id, p_account_id, round(p_actual_balance, 2), 'reconciliation', coalesce(p_note, 'Reconciled'), v_acc.is_demo, (select auth.uid()));

  insert into public.audit_logs (workspace_id, user_id, action, entity_type, entity_id, before_state, after_state)
  values (
    v_acc.workspace_id, (select auth.uid()), 'reconcile', 'account', p_account_id,
    jsonb_build_object('balance', v_acc.current_balance),
    jsonb_build_object('balance', round(p_actual_balance, 2), 'adjustment', v_diff)
  );

  return round(p_actual_balance, 2);
end;
$$;

create or replace function public.move_budget_money(
  p_workspace_id uuid,
  p_month_key text,
  p_from_category_id uuid,
  p_to_category_id uuid,
  p_amount numeric,
  p_is_demo boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_from_assigned numeric(14,2) := 0;
begin
  if not private.can_write_workspace(p_workspace_id) then
    raise exception 'Write access denied';
  end if;

  if p_amount <= 0 or p_from_category_id = p_to_category_id then
    raise exception 'Invalid budget transfer parameters';
  end if;

  select coalesce(assigned_amount, 0) into v_from_assigned
  from public.budget_allocations
  where workspace_id = p_workspace_id
    and month_key = p_month_key
    and category_id = p_from_category_id;

  if v_from_assigned < round(p_amount, 2) then
    raise exception 'Source category only has % assigned this month', v_from_assigned;
  end if;

  update public.budget_allocations
  set assigned_amount = assigned_amount - round(p_amount, 2)
  where workspace_id = p_workspace_id
    and month_key = p_month_key
    and category_id = p_from_category_id;

  insert into public.budget_allocations (workspace_id, month_key, category_id, assigned_amount, is_demo)
  values (p_workspace_id, p_month_key, p_to_category_id, round(p_amount, 2), p_is_demo)
  on conflict (workspace_id, month_key, category_id)
  do update set assigned_amount = public.budget_allocations.assigned_amount + round(p_amount, 2);

  insert into public.audit_logs (workspace_id, user_id, action, entity_type, entity_id, after_state)
  values (
    p_workspace_id, (select auth.uid()), 'move_money', 'budget_allocation', p_to_category_id,
    jsonb_build_object('month', p_month_key, 'from', p_from_category_id, 'to', p_to_category_id, 'amount', round(p_amount, 2))
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Demo Data Seeder & Clearer (Strictly Separated via is_demo = true)
-- -----------------------------------------------------------------------------
create or replace function public.clear_demo_workspace_data(p_workspace_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not private.can_write_workspace(p_workspace_id) then
    raise exception 'Write access denied';
  end if;

  delete from public.transaction_splits where workspace_id = p_workspace_id and is_demo = true;
  delete from public.transactions where workspace_id = p_workspace_id and is_demo = true;
  delete from public.goal_contributions where workspace_id = p_workspace_id and is_demo = true;
  delete from public.debt_payments where workspace_id = p_workspace_id and is_demo = true;
  delete from public.investment_transactions where workspace_id = p_workspace_id and is_demo = true;
  delete from public.investment_assets where workspace_id = p_workspace_id and is_demo = true;
  delete from public.subscriptions where workspace_id = p_workspace_id and is_demo = true;
  delete from public.debts where workspace_id = p_workspace_id and is_demo = true;
  delete from public.savings_goals where workspace_id = p_workspace_id and is_demo = true;
  delete from public.budget_targets where workspace_id = p_workspace_id and is_demo = true;
  delete from public.budget_allocations where workspace_id = p_workspace_id and is_demo = true;
  delete from public.budget_months where workspace_id = p_workspace_id and is_demo = true;
  delete from public.budget_templates where workspace_id = p_workspace_id and is_demo = true;
  delete from public.recurring_rules where workspace_id = p_workspace_id and is_demo = true;
  delete from public.reminders where workspace_id = p_workspace_id and is_demo = true;
  delete from public.financial_challenges where workspace_id = p_workspace_id and is_demo = true;
  delete from public.financial_snapshots where workspace_id = p_workspace_id and is_demo = true;
  delete from public.merchants where workspace_id = p_workspace_id and is_demo = true;
  delete from public.tags where workspace_id = p_workspace_id and is_demo = true;
  delete from public.account_balance_history where workspace_id = p_workspace_id and is_demo = true;
  delete from public.accounts where workspace_id = p_workspace_id and is_demo = true;
  delete from public.categories where workspace_id = p_workspace_id and is_demo = true;
  delete from public.category_groups where workspace_id = p_workspace_id and is_demo = true;

  update public.profiles set is_demo_enabled = false where id = (select auth.uid());
end;
$$;

create or replace function public.seed_demo_workspace_data(p_workspace_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_hdfc uuid;
  v_cash uuid;
  v_cc uuid;
  v_zerodha uuid;
  v_loan_acc uuid;
  v_cat_rent uuid;
  v_cat_groceries uuid;
  v_cat_dining uuid;
  v_cat_petrol uuid;
  v_cat_elec uuid;
  v_cat_internet uuid;
  v_cat_subs uuid;
  v_cat_emergency uuid;
  v_cat_sip uuid;
  v_cat_emi uuid;
  v_goal_ef uuid;
  v_goal_trip uuid;
  v_debt_car uuid;
  v_curr_month text := to_char(current_date, 'YYYY-MM');
  v_prev_month text := to_char((date_trunc('month', current_date) - interval '1 month')::date, 'YYYY-MM');
  v_m_start date := date_trunc('month', current_date)::date;
  v_prev_start date := (date_trunc('month', current_date) - interval '1 month')::date;
begin
  if not private.can_write_workspace(p_workspace_id) then
    raise exception 'Write access denied';
  end if;

  if exists (select 1 from public.accounts where workspace_id = p_workspace_id and is_demo = true) then
    update public.profiles set is_demo_enabled = true where id = v_uid;
    return;
  end if;

  perform public.seed_workspace_indian_categories(p_workspace_id, null, true);

  select id into v_cat_rent from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Rent & Maintenance' limit 1;
  select id into v_cat_groceries from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Groceries & Dairy' limit 1;
  select id into v_cat_dining from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Dining & Food Delivery' limit 1;
  select id into v_cat_petrol from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Petrol & Diesel' limit 1;
  select id into v_cat_elec from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Electricity & Gas' limit 1;
  select id into v_cat_internet from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Internet & Wi-Fi' limit 1;
  select id into v_cat_subs from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Subscriptions & OTT' limit 1;
  select id into v_cat_emergency from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Emergency Fund' limit 1;
  select id into v_cat_sip from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Mutual Funds & SIP' limit 1;
  select id into v_cat_emi from public.categories where workspace_id = p_workspace_id and is_demo = true and name = 'Loan EMIs' limit 1;

  insert into public.accounts (workspace_id, user_id, name, type, institution, opening_balance, current_balance, is_budget_account, is_demo, sort_order)
  values (p_workspace_id, v_uid, 'HDFC Salary Savings', 'savings', 'HDFC Bank', 145000, 145000, true, true, 1)
  returning id into v_hdfc;

  insert into public.accounts (workspace_id, user_id, name, type, institution, opening_balance, current_balance, is_budget_account, is_demo, sort_order)
  values (p_workspace_id, v_uid, 'Cash Wallet', 'cash', 'Wallet', 6500, 6500, true, true, 2)
  returning id into v_cash;

  insert into public.accounts (workspace_id, user_id, name, type, institution, opening_balance, current_balance, credit_limit, is_budget_account, is_demo, sort_order)
  values (p_workspace_id, v_uid, 'ICICI Amazon Pay Card', 'credit_card', 'ICICI Bank', -8400, -8400, 150000, true, true, 3)
  returning id into v_cc;

  insert into public.accounts (workspace_id, user_id, name, type, institution, opening_balance, current_balance, is_budget_account, is_demo, sort_order)
  values (p_workspace_id, v_uid, 'Zerodha & MF Cash', 'investment', 'Zerodha', 25000, 25000, false, true, 4)
  returning id into v_zerodha;

  insert into public.accounts (workspace_id, user_id, name, type, institution, opening_balance, current_balance, is_budget_account, is_demo, sort_order)
  values (p_workspace_id, v_uid, 'Car Loan Account', 'loan', 'SBI', -215000, -215000, false, true, 5)
  returning id into v_loan_acc;

  insert into public.savings_goals (workspace_id, name, category_id, target_amount, current_amount, target_date, priority, monthly_contribution, icon, color, is_demo)
  values (p_workspace_id, '6-Month Emergency Fund', v_cat_emergency, 300000, 145000, (current_date + 300), 'high', 15000, 'shield', '#15803d', true)
  returning id into v_goal_ef;

  insert into public.savings_goals (workspace_id, name, category_id, target_amount, current_amount, target_date, priority, monthly_contribution, icon, color, is_demo)
  values (p_workspace_id, 'Japan Autumn Trip', null, 180000, 48000, (current_date + 365), 'medium', 11000, 'plane', '#0284c7', true)
  returning id into v_goal_trip;

  insert into public.debts (workspace_id, account_id, name, debt_type, lender, principal_amount, outstanding_amount, interest_rate, emi_amount, remaining_tenure_months, start_date, is_demo)
  values (p_workspace_id, v_loan_acc, 'SBI Car Loan', 'vehicle_loan', 'State Bank of India', 420000, 226450, 8.95, 11450, 21, (current_date - 540), true)
  returning id into v_debt_car;

  insert into public.subscriptions (workspace_id, name, amount, frequency, next_due_date, account_id, category_id, payment_method, is_demo) values
    (p_workspace_id, 'JioFiber 300Mbps', 1179, 'monthly', (current_date + 4), v_hdfc, v_cat_internet, 'upi', true),
    (p_workspace_id, 'Netflix Standard', 649, 'monthly', (current_date + 9), v_cc, v_cat_subs, 'credit_card', true),
    (p_workspace_id, 'Spotify Duo', 149, 'monthly', (current_date + 14), v_hdfc, v_cat_subs, 'upi', true),
    (p_workspace_id, 'Annual Term Insurance', 14800, 'yearly', (current_date + 45), v_hdfc, v_cat_emergency, 'netbanking', true);

  insert into public.investment_assets (workspace_id, account_id, name, symbol, asset_class, quantity, average_buy_price, current_price, invested_amount, current_value, is_demo) values
    (p_workspace_id, v_zerodha, 'Nifty 50 Index Direct', 'UTI-N50', 'mutual_funds', 1850, 128.50, 152.40, 237725, 281940, true),
    (p_workspace_id, v_zerodha, 'Parag Parikh Flexi Cap', 'PPFCF', 'mutual_funds', 1420, 68.00, 84.50, 96560, 119990, true),
    (p_workspace_id, v_zerodha, 'Sovereign Gold Bond', 'SGB2029', 'gold', 12, 5600, 7450, 67200, 89400, true),
    (p_workspace_id, v_zerodha, 'PPF Account', 'PPF', 'ppf', 1, 100000, 118500, 100000, 118500, true);

  perform public.create_transaction_atomic(p_workspace_id, 'income', 95000, v_prev_start + 0, 'Monthly Salary', 'TechCorp India', null, v_hdfc, null, 'neft', 'Net salary credited', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 22000, v_prev_start + 2, 'Apartment Rent', 'Landlord UPI', v_cat_rent, v_hdfc, null, 'upi', '', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 6850, v_prev_start + 5, 'Monthly Groceries', 'BigBasket', v_cat_groceries, v_hdfc, null, 'upi', '', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 3200, v_prev_start + 9, 'Petrol Full Tank', 'IndianOil', v_cat_petrol, v_cc, null, 'credit_card', '', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 11450, v_prev_start + 10, 'Car Loan EMI', 'SBI Auto Debit', v_cat_emi, v_hdfc, null, 'auto_debit', '', true, true, null, true, '[]'::jsonb, '{}', null, v_debt_car);

  perform public.create_transaction_atomic(p_workspace_id, 'income', 95000, v_m_start + 0, 'Monthly Salary', 'TechCorp India', null, v_hdfc, null, 'neft', 'Net salary credited', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 22000, v_m_start + 1, 'Apartment Rent', 'Landlord UPI', v_cat_rent, v_hdfc, null, 'upi', '', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 4850, v_m_start + 3, 'Weekly Produce & Staples', 'Blinkit & DMart', v_cat_groceries, v_hdfc, null, 'upi', '', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 2480, v_m_start + 4, 'Electricity Bill', 'BESCOM', v_cat_elec, v_hdfc, null, 'upi', '', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 1650, v_m_start + 6, 'Dinner with Friends', 'Third Wave & Swiggy', v_cat_dining, v_cc, null, 'credit_card', '', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'transfer', 8400, v_m_start + 7, 'Credit Card Bill Payment', 'ICICI Bank', null, v_hdfc, v_cc, 'upi', 'Cleared opening statement', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 1179, v_m_start + 8, 'JioFiber Broadband', 'Jio', v_cat_internet, v_hdfc, null, 'upi', '', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 649, v_m_start + 10, 'Netflix Plan', 'Netflix', v_cat_subs, v_cc, null, 'credit_card', '', true, true, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'expense', 850, v_m_start + 11, 'Local Market & Vegetables', 'Cash Vendor', v_cat_groceries, v_cash, null, 'cash', '', true, false, null, true);
  perform public.create_transaction_atomic(p_workspace_id, 'transfer', 15000, v_m_start + 12, 'Monthly Mutual Fund SIP', 'Zerodha Coin', null, v_hdfc, v_zerodha, 'auto_debit', 'Nifty 50 + PPFCF SIP', true, true, null, true);

  insert into public.budget_months (workspace_id, month_key, expected_income, is_demo) values
    (p_workspace_id, v_prev_month, 95000, true),
    (p_workspace_id, v_curr_month, 95000, true);

  insert into public.budget_allocations (workspace_id, month_key, category_id, assigned_amount, is_demo) values
    (p_workspace_id, v_curr_month, v_cat_rent, 22000, true),
    (p_workspace_id, v_curr_month, v_cat_groceries, 9000, true),
    (p_workspace_id, v_curr_month, v_cat_dining, 4000, true),
    (p_workspace_id, v_curr_month, v_cat_petrol, 3500, true),
    (p_workspace_id, v_curr_month, v_cat_elec, 3000, true),
    (p_workspace_id, v_curr_month, v_cat_internet, 1200, true),
    (p_workspace_id, v_curr_month, v_cat_subs, 1000, true),
    (p_workspace_id, v_curr_month, v_cat_emergency, 15000, true),
    (p_workspace_id, v_curr_month, v_cat_sip, 15000, true),
    (p_workspace_id, v_curr_month, v_cat_emi, 11450, true)
  on conflict (workspace_id, month_key, category_id) do nothing;

  insert into public.budget_targets (workspace_id, category_id, target_type, target_amount, is_demo) values
    (p_workspace_id, v_cat_rent, 'monthly_spending', 22000, true),
    (p_workspace_id, v_cat_groceries, 'monthly_spending', 9000, true),
    (p_workspace_id, v_cat_emergency, 'emergency_fund', 300000, true),
    (p_workspace_id, v_cat_sip, 'monthly_savings', 15000, true)
  on conflict (category_id) do nothing;

  insert into public.reminders (workspace_id, user_id, title, reminder_type, due_date, amount, is_demo) values
    (p_workspace_id, v_uid, 'JioFiber Broadband Renewal', 'subscription', current_date + 4, 1179, true),
    (p_workspace_id, v_uid, 'Car Loan EMI Due', 'emi', current_date + 7, 11450, true),
    (p_workspace_id, v_uid, 'Salary Credit Expected', 'salary', current_date + 15, 95000, true);

  insert into public.financial_challenges (workspace_id, title, challenge_type, target_amount, target_days, progress_days, category_id, is_demo) values
    (p_workspace_id, 'No Food Delivery Week', 'no_shopping_week', 2000, 7, 4, v_cat_dining, true),
    (p_workspace_id, 'Save ₹15,000 Emergency Buffer', 'save_target', 15000, 30, 15, v_cat_emergency, true);

  update public.profiles set is_demo_enabled = true where id = v_uid;
end;
$$;

revoke execute on function public.seed_workspace_indian_categories(uuid, text[], boolean) from public, anon;
grant execute on function public.seed_workspace_indian_categories(uuid, text[], boolean) to authenticated;

revoke execute on function public.needs_initial_owner() from public;
grant execute on function public.needs_initial_owner() to anon, authenticated;

revoke execute on function public.add_existing_user_to_workspace(uuid, text, text) from public, anon;
grant execute on function public.add_existing_user_to_workspace(uuid, text, text) to authenticated;

revoke execute on function public.create_transaction_atomic(uuid, text, numeric, date, text, text, uuid, uuid, uuid, text, text, boolean, boolean, text, boolean, jsonb, text[], uuid, uuid) from public, anon;
grant execute on function public.create_transaction_atomic(uuid, text, numeric, date, text, text, uuid, uuid, uuid, text, text, boolean, boolean, text, boolean, jsonb, text[], uuid, uuid) to authenticated;

revoke execute on function public.update_transaction_atomic(uuid, text, numeric, date, text, text, uuid, uuid, uuid, text, text, boolean, jsonb, text[]) from public, anon;
grant execute on function public.update_transaction_atomic(uuid, text, numeric, date, text, text, uuid, uuid, uuid, text, text, boolean, jsonb, text[]) to authenticated;

revoke execute on function public.delete_transaction_atomic(uuid, boolean) from public, anon;
grant execute on function public.delete_transaction_atomic(uuid, boolean) to authenticated;

revoke execute on function public.reconcile_account_atomic(uuid, numeric, text) from public, anon;
grant execute on function public.reconcile_account_atomic(uuid, numeric, text) to authenticated;

revoke execute on function public.move_budget_money(uuid, text, uuid, uuid, numeric, boolean) from public, anon;
grant execute on function public.move_budget_money(uuid, text, uuid, uuid, numeric, boolean) to authenticated;

revoke execute on function public.clear_demo_workspace_data(uuid) from public, anon;
grant execute on function public.clear_demo_workspace_data(uuid) to authenticated;

revoke execute on function public.seed_demo_workspace_data(uuid) from public, anon;
grant execute on function public.seed_demo_workspace_data(uuid) to authenticated;
