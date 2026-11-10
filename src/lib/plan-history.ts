// Reading the program-change audit for one plan. Pure and client-safe.

export type ProgramChangeLite = {
  id: string;
  created_at: string;
  reverted_at: string | null;
  session_key: string | null;
  phase_id: string | null;
  summary: string;
};

/** Ladder steps are recorded with this prefix, so "reduce" can find the most
 *  recent one to undo. */
export const LADDER_PREFIX = "Ladder step · ";

/**
 * When the full workout's dose last changed (a change made or undone), and the
 * most recent ladder step still in force. Changes recorded before plans carried
 * an id (phase_id null) belong to whichever plan was active then — counted for
 * the active plan, which is the conservative read (more resets, fewer steps).
 */
export function doseHistory(
  changes: ProgramChangeLite[],
  planId: string | null,
  fullSession: string,
): { lastDoseChange: string | null; lastLadderChange: { id: string; summary: string } | null } {
  const mine = changes.filter((c) => c.session_key === fullSession && (!c.phase_id || c.phase_id === planId));
  const lastDoseChange =
    mine
      .flatMap((c) => [c.created_at, c.reverted_at].filter((x): x is string => !!x))
      .sort()
      .pop() ?? null;
  const live = mine
    .filter((c) => !c.reverted_at && c.summary.startsWith(LADDER_PREFIX))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return { lastDoseChange, lastLadderChange: live ? { id: live.id, summary: live.summary.slice(LADDER_PREFIX.length) } : null };
}
