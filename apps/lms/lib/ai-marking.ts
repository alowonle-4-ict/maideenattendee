import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import {
  buildMarkingRequest,
  MARKING_SYSTEM_PROMPT,
  normaliseSuggestion,
  SUGGESTION_SCHEMA,
  type EssayToMark,
  type Suggestion,
} from "@/lib/ai-marking-utils";

// AI-suggested essay marks. Claude only suggests: nothing here writes a
// mark. The lecturer sees the suggestion in the marking form and decides.
// Needs ANTHROPIC_API_KEY in the LMS environment; without it the feature
// is hidden.

export function isAiMarkingConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic();
  return client;
}

export type SuggestResult = { ok: true; suggestion: Suggestion } | { ok: false; message: string };

export async function suggestEssayMark(essay: EssayToMark): Promise<SuggestResult> {
  if (!isAiMarkingConfigured()) return { ok: false, message: "AI marking isn't set up." };
  if (!essay.answer.trim()) return { ok: false, message: "There's no answer to mark." };

  try {
    const response = await anthropic().beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // If Claude declines, Anthropic retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: SUGGESTION_SCHEMA as unknown as Record<string, unknown> },
      },
      system: MARKING_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildMarkingRequest(essay) }],
    });

    if (response.stop_reason === "refusal") {
      return { ok: false, message: "The AI declined to mark this answer. Please mark it yourself." };
    }
    if (response.stop_reason === "max_tokens") {
      return { ok: false, message: "The AI's reply was cut off. Try again." };
    }

    const text = response.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return { ok: false, message: "The AI didn't return a suggestion." };

    let parsed: unknown;
    try {
      parsed = JSON.parse(text.text);
    } catch {
      return { ok: false, message: "The AI's suggestion couldn't be read. Try again." };
    }
    const suggestion = normaliseSuggestion(parsed, essay.maxPoints);
    if (!suggestion) return { ok: false, message: "The AI's suggestion wasn't usable. Try again." };
    return { ok: true, suggestion };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { ok: false, message: "AI marking isn't set up correctly (the API key was rejected)." };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { ok: false, message: "The AI is busy right now. Wait a moment and try again." };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return { ok: false, message: "Couldn't reach the AI service. Try again." };
    }
    if (error instanceof Anthropic.APIError) {
      // Anthropic's own explanation (no secrets in it): logged for Vercel's
      // function logs and shown to the lecturer so a setup problem is clear.
      const detail = apiErrorDetail(error);
      console.error("[ai-marking] Anthropic API error", error.status, detail);
      return {
        ok: false,
        message: `The AI service returned an error (${error.status ?? "unknown"})${detail ? `: ${detail}` : "."}`,
      };
    }
    console.error("[ai-marking] Unexpected error", error instanceof Error ? error.message : error);
    return { ok: false, message: "Something went wrong getting a suggestion." };
  }
}

/** The human-readable message from an Anthropic API error, if there is one. */
export function apiErrorDetail(error: InstanceType<typeof Anthropic.APIError>): string {
  const body = error.error as { error?: { message?: unknown } } | undefined;
  const message = typeof body?.error?.message === "string" ? body.error.message : error.message;
  return String(message ?? "").replace(/sk-ant-[\w-]+/g, "[key]").slice(0, 300);
}
