import type { SessionLogData, SessionMode, SetEntry } from "@/lib/types";

// In-progress guided session, kept in localStorage so backgrounding the PWA
// (which iOS may reload from scratch) doesn't wipe already-logged sets. Cleared
// on save.

const DRAFT_KEY = "volt_session_draft";
// A workout is often started one evening and finished the next — an 18h window
// silently dropped the draft in between, so re-entering re-ran the prescription
// and reset typed weights to the previous load. 48h covers a return-next-day.
const DRAFT_MAX_AGE = 48 * 3600 * 1000;

export type SessionDraft = {
  sessionKey: string;
  /** Started from the coached plan: its session id and title, so Resume
   *  reopens the same lifts. */
  planSessionId?: string | null;
  planTitle?: string | null;
  /** Full, short (core only) or home. A resumed session keeps the mode it was
   *  started in, so a Core-only day can't come back and save as a full one. */
  mode?: SessionMode;
  stage: { name: string; idx?: number };
  log: SessionLogData;
  doneSets: Record<string, boolean>;
  /** Set rows she changed herself (as opposed to the app's prefill). */
  touched?: Record<string, boolean>;
  /** The suggested numbers shown greyed in each empty set (not her entries). */
  hints?: Record<string, SetEntry>;
  /** When Begin was pressed, so the auto-filled duration survives a reload. */
  startedAt?: number | null;
  /** A rest countdown that was still running when the page went away. */
  restEndsAt?: number | null;
  restLabel?: string | null;
  savedAt: number;
};

export function readSessionDraft(): SessionDraft | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as SessionDraft;
    if (!d?.sessionKey || !d.stage || !d.log) return null;
    if (Date.now() - (d.savedAt ?? 0) > DRAFT_MAX_AGE) return null;
    return d;
  } catch {
    return null;
  }
}

export function writeSessionDraft(d: Omit<SessionDraft, "savedAt">) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: Date.now() }));
  } catch {
    /* storage full or unavailable — non-fatal */
  }
}

export function clearSessionDraft() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
