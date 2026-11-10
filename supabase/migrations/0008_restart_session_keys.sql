-- Phase 5 adds two sessions: R1 (strength restart, the gym workout) and H1
-- (home fallback). The program-change audit log constrains session_key to the
-- known sessions, so without this the coach's edit_program on R1 — the way each
-- confirmed ladder step gets applied — fails at the audit insert.
--
-- Additive: widens the allowed set, touches no rows.
alter table hrl_program_changes
  drop constraint if exists hrl_program_changes_session_key_check;

alter table hrl_program_changes
  add constraint hrl_program_changes_session_key_check
  check (session_key = any (array['R1','H1','L1','U1','L2','U2','C1','G1']));
