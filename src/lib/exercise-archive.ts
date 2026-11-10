// Names for exercises that were logged under an earlier template and no longer
// exist in any session. Recovered from program.ts's git history (Nov 2026).
//
// Before this, a retired lift's sets were still in the database but rendered as
// nothing: history and the CSV export walked the CURRENT template, so dropping
// an exercise (or trimming its set count) made old work silently disappear from
// view. Every logged set now renders from the log itself; this table only
// supplies a readable name when an old log didn't record one.
//
// `session` + `position` keep old sessions in the order they were done.

export type ArchivedExercise = {
  name: string;
  session: string;
  position: number;
  loadType?: "external" | "assistance" | "bodyweight" | "band" | "timed";
};

export const EXERCISE_ARCHIVE: Record<string, ArchivedExercise> = {
  l1_hip_thrust: { name: "Barbell / Machine Hip Thrust", session: "L1", position: 3 },
  l1_hip_abd: { name: "Hip Abduction / Adduction", session: "L1", position: 6 },
  l1_pallof: { name: "Pallof Press", session: "L1", position: 8, loadType: "bodyweight" },
  l1_tor_rot: { name: "Torso Rotation (machine)", session: "L1", position: 9 },
  l2_glute_brdg: { name: "Glute Bridge / Hip Thrust", session: "L2", position: 2 },
  l2_calf: { name: "Seated / Standing Calf Raise", session: "L2", position: 6 },
  l2_tib: { name: "Tibialis Raises", session: "L2", position: 7, loadType: "bodyweight" },
  l2_dead_bug: { name: "Dead Bugs", session: "L2", position: 8, loadType: "bodyweight" },
  l2_tor_rot: { name: "Torso Rotation (machine)", session: "L2", position: 9 },
  u1_sh_press: { name: "Shoulder Press (DB)", session: "U1", position: 3 },
  u1_hammer: { name: "Hammer Curl (DB, neutral)", session: "U1", position: 6 },
  u1_tricep: { name: "Tricep (machine)", session: "U1", position: 7 },
  u2_pallof: { name: "Pallof Press", session: "U2", position: 7, loadType: "bodyweight" },
};

/** "u1_chest_supported_row" → "Chest Supported Row" — the last resort, so a set
 *  is never shown without some name. */
export function humanizeId(id: string): string {
  const words = id.replace(/^[a-z]\d_/, "").split(/[_\s]+/).filter(Boolean);
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") || id;
}
