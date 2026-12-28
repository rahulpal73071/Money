-- =============================================================================
-- Money — Personal Finance OS
-- Migration 0005: Update default Gemini model to gemini-3.5-flash-lite
-- =============================================================================

alter table public.ai_settings
  alter column selected_model set default 'gemini-3.5-flash-lite';

-- Update rows still on deprecated 2.x defaults when no working key has been saved yet
update public.ai_settings
set
  selected_model = 'gemini-3.5-flash-lite',
  last_test_status = 'untested',
  last_error = null
where
  selected_model in ('gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash')
  and encrypted_api_key is null;
