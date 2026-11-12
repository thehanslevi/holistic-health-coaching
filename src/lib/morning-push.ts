// The 8am push, composed from what the app computes itself. The coach's brief
// rides along when the model answers; when it doesn't, the push still goes out
// with the next workout and any check that's due, so a coach outage can't make
// the morning go silent again (it did, 2026-09-27 → 11-12, with nothing on screen).
//
// Pure: inputs in, title and body out. The route gathers the inputs.

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const dayIndex = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

function addDaysISO(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "today", "tomorrow", "Friday" (within a week), else "Fri, Nov 20". */
export function dayWord(iso: string, today: string): string {
  if (iso === today) return "today";
  if (iso === addDaysISO(today, 1)) return "tomorrow";
  if (iso > today && iso <= addDaysISO(today, 6)) return DAY_NAMES[dayIndex(iso)];
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DAY_SHORT[d.getUTCDay()]}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

export type MorningPushInput = {
  /** The athlete's local date (ISO). */
  today: string;
  /** The coach's brief, or null when the model couldn't be reached. */
  brief: string | null;
  /** The plan's next workout. */
  next: { label: string; date: string; minutes: string } | null;
  /** The oldest full session still waiting on its next-morning stairs answer. */
  stairs: { date: string; label: string } | null;
  /** A run still waiting on its next-morning knee/ankle scores. */
  run: { dist: string } | null;
};

export function composeMorningPush(input: MorningPushInput): { title: string; body: string } {
  const dow = DAY_SHORT[dayIndex(input.today)];
  const parts: string[] = [];

  // The stairs answer gates every lower-body step, and it only gets answered
  // when something asks: first.
  if (input.stairs) {
    const when = input.stairs.date === addDaysISO(input.today, -1) ? "yesterday's" : `${DAY_NAMES[dayIndex(input.stairs.date)]}'s`;
    parts.push(`Stairs check after ${when} ${input.stairs.label}: steadier, same or shakier? Answer once you've taken a flight.`);
  }

  if (input.brief) {
    parts.push(input.brief);
  } else if (input.next) {
    const n = input.next;
    parts.push(
      n.date <= input.today
        ? `${n.label} is up today, about ${n.minutes} min.`
        : `${n.label} opens ${dayWord(n.date, input.today)}.`,
    );
  }

  if (input.run) {
    parts.push(`Reminder: log next-morning scores for your ${input.run.dist ? `${input.run.dist} mi ` : ""}run.`);
  }

  return {
    title: input.brief ? `Coach · ${dow} morning` : `Volt · ${dow} morning`,
    body: parts.join("\n\n").trim() || "Open Volt to see today's plan.",
  };
}

/** Plain words for why the coach can't answer, from the model client's error. */
export function coachFailureReason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (/credit balance/i.test(msg)) return "The Anthropic account is out of credits.";
  if (/x-api-key|authentication|invalid api key|401/i.test(msg)) return "The Anthropic API key was rejected.";
  if (/overloaded|529|rate limit|429/i.test(msg)) return "Anthropic is overloaded; it should come back on its own.";
  return "It can't reach its model.";
}
