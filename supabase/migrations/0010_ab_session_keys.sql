-- Phase 6 adds Workout A and Workout B (session keys 'A' and 'B'). The program
-- change audit constrains session_key to the known sessions; without this, a
-- confirmed weight step on an A/B lift would fail at the audit insert.
--
-- Additive: widens the allowed set, touches no rows.
alter table hrl_program_changes drop constraint if exists hrl_program_changes_session_key_check;
alter table hrl_program_changes
  add constraint hrl_program_changes_session_key_check
  check (session_key is null or session_key = any (array['A','B','R1','S1','H1','L1','U1','L2','U2','C1','G1']));
