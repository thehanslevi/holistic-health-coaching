import Anthropic from "@anthropic-ai/sdk";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { buildCoachCore } from "@/lib/coach-context";
import type { COACH_REVIEW_TOOLS, COACH_TOOLS, COACH_UNATTENDED_TOOLS } from "@/lib/coach-tools";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";
import { ZERO_USAGE, addUsage, recordUsage, type Surface, type TokenUsage } from "@/lib/api-usage";

const client = new Anthropic();

// Each tool carries its own argument type, so the toolsets are heterogeneous
// arrays that can't collapse to a single BetaRunnableTool<T>[]. Naming them
// directly keeps full inference and documents what may actually be passed.
// The week writer adds its own submit tool to the review set (src/lib/week-writer.ts).
type CoachToolset =
  | typeof COACH_TOOLS
  | typeof COACH_UNATTENDED_TOOLS
  | typeof COACH_REVIEW_TOOLS
  | ((typeof COACH_REVIEW_TOOLS)[number] | BetaRunnableTool)[];

// One coach, one brain, every surface.
//
// The chat coach got tools and real reasoning; the brief and the weekly review
// were left answering from a frozen digest on a cheaper model with a handful of
// hardcoded flags. That split showed: the coach she talked to could go read her
// runs and push back, while the one that pushed to her phone at 8am recited a
// summary. Same voice, two different levels of intelligence, no reason for it.
//
// This is the non-streaming counterpart to the chat route: same model, same
// thinking, same tools, run to completion instead of streamed.

// The cheapest model that does each job (her call, 2026-11-18): Haiku for the
// narrow, code-checked work (rewrites, next week, the weekly review), Sonnet
// for judgment she asks for (a new block, chat, the program review).
export const HAIKU = "claude-haiku-5-5";
export const SONNET = "claude-sonnet-5-5";
export type CoachModel = typeof HAIKU | typeof SONNET;

/** What the coach saw and did, kept so a wrong answer can be explained. */
export type CoachRun = {
  text: string;
  /** Everything it was told before it did anything. */
  context: string;
  /** What it went and read, in the order it read it — and what came back
   *  (truncated), so a judge can verify a claim against the same evidence. */
  lookups: { name: string; input: unknown; result?: string }[];
  model: string;
  generated_at: string;
  /** Why each model turn ended, in order ("tool_use", "end_turn", "max_tokens"…). */
  stops: string[];
};

export async function runCoach({
  prompt,
  tools,
  maxTokens = 16000,
  extraContext,
  maxIterations = 12,
  stream = false,
  onTurnEnd,
  effort = "medium",
  surface = "other",
  model = HAIKU,
}: {
  prompt: string;
  tools: CoachToolset;
  /**
   * Covers thinking AND output. NOT a length control — the old brief capped this
   * at 300 to keep the brief short, which with adaptive thinking would truncate
   * mid-thought before a word was written. Constrain length in the prompt; leave
   * this generous.
   */
  maxTokens?: number;
  /** Surface-specific context appended after the shared core. */
  extraContext?: string;
  /** Model turns allowed, tool calls included. */
  maxIterations?: number;
  /**
   * Stream each turn. The SDK refuses a non-streaming request whose max_tokens
   * could run past ten minutes (about 21,000), so long work needs this.
   */
  stream?: boolean;
  /**
   * Called when the coach ends a turn without calling a tool. Return a message
   * to send back and keep it working (at most twice), or null to stop.
   */
  onTurnEnd?: (message: Anthropic.Beta.BetaMessage) => string | null;
  /** How hard the model thinks: "medium" unless there's a reason. */
  effort?: "low" | "medium" | "high";
  /** Haiku unless the job needs Sonnet's judgment (see above). */
  model?: CoachModel;
  /** What this run is for, in the API usage record (src/lib/api-usage.ts). */
  surface?: Surface;
}): Promise<CoachRun> {
  const core = await buildCoachCore();
  const context = extraContext ? `${core}\n\n${extraContext}` : core;

  // Wrap each tool's run so its RESULT is captured alongside the call. The
  // runner only yields assistant messages, so this is the one place the
  // evidence the coach actually read can be recorded for "why did it say that?"
  // and for the eval judge (which otherwise calls every log-based claim invented).
  const lookups: { name: string; input: unknown; result?: string }[] = [];
  type Runnable = { name: string; run: (input: never) => unknown };
  const wrapped = (tools as readonly Runnable[]).map((t) => ({
    ...t,
    run: async (input: never) => {
      const entry: { name: string; input: unknown; result?: string } = { name: t.name, input };
      lookups.push(entry);
      const out = await t.run(input);
      entry.result = typeof out === "string" ? out.slice(0, 4000) : JSON.stringify(out)?.slice(0, 4000);
      return out;
    },
  })) as unknown as CoachToolset;

  const params = {
    model,
    max_tokens: maxTokens,
    thinking: { type: "adaptive" as const },
    output_config: { effort },
    tools: wrapped,
    max_iterations: maxIterations,
    system: [
      {
        // Stable prefix — byte-identical with the chat route, so these surfaces
        // share its cached tools+system block rather than paying a cold write.
        type: "text" as const,
        text: SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" as const },
      },
      // Her context is the same on every turn of a run: cached, so turns after
      // the first read it at a tenth of the price instead of paying it again.
      { type: "text" as const, text: context, cache_control: { type: "ephemeral" as const } },
    ],
    messages: [{ role: "user", content: prompt }] as Anthropic.Beta.BetaMessageParam[],
    // The conversation so far (tool results, handed-in plans) is cached too.
    cache_control: { type: "ephemeral" as const },
  };

  // Iterated rather than awaited so a server-tool pause can be resumed. Iteration
  // ends when the coach stops calling tools; the last message is the answer.
  let final: Anthropic.Beta.BetaMessage | undefined;
  const stops: string[] = [];
  let usage: TokenUsage = ZERO_USAGE;
  const started = Date.now();
  let nudges = 0;
  const handle = (
    runner: { pushMessages: (...m: Anthropic.Beta.BetaMessageParam[]) => void },
    message: Anthropic.Beta.BetaMessage,
  ) => {
    final = message;
    stops.push(message.stop_reason ?? "unknown");
    usage = addUsage(usage, message.usage);
    // The runner doesn't auto-resume a server-tool pause; push it back to finish.
    if (message.stop_reason === "pause_turn") {
      runner.pushMessages({ role: "assistant", content: message.content });
      return;
    }
    if (onTurnEnd && nudges < 2 && message.stop_reason === "end_turn") {
      const nudge = onTurnEnd(message);
      if (nudge) {
        nudges += 1;
        runner.pushMessages({ role: "assistant", content: message.content }, { role: "user", content: nudge });
      }
    }
  };
  let ok = false;
  try {
    if (stream) {
      const runner = client.beta.messages.toolRunner({ ...params, stream: true });
      for await (const turn of runner) handle(runner, await turn.finalMessage());
    } else {
      const runner = client.beta.messages.toolRunner(params);
      for await (const message of runner) handle(runner, message);
    }
    ok = true;
  } finally {
    // Recorded whether the run finished or not: a failed run still costs.
    await recordUsage({ surface, model, usage, turns: stops.length, seconds: Math.round((Date.now() - started) / 1000), ok });
  }

  const text = (final?.content ?? [])
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();

  return { text, context, lookups, model, generated_at: new Date().toISOString(), stops };
}
