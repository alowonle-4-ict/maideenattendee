import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { apiErrorDetail, isAiMarkingConfigured } from "@/lib/ai-marking";
import {
  GENERATION_SCHEMA,
  GENERATION_SYSTEM_PROMPT,
  buildGenerationRequest,
  normaliseGenerated,
  type GeneratedQuestion,
  type GenerationRequest,
} from "@/lib/question-gen-utils";

// Drafts quiz questions from a lecturer's notes with Claude. Nothing is
// saved here: the lecturer reviews, edits and chooses what to keep. Uses the
// same ANTHROPIC_API_KEY as AI essay marking.

export const isQuestionGenerationConfigured = isAiMarkingConfigured;

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic();
  return client;
}

export type GenerateResult =
  | { ok: true; questions: GeneratedQuestion[]; truncated: boolean }
  | { ok: false; message: string };

export async function generateQuestions(request: GenerationRequest): Promise<GenerateResult> {
  if (!isQuestionGenerationConfigured()) return { ok: false, message: "AI question generation isn't set up." };
  const { text, truncated } = buildGenerationRequest(request);

  try {
    // Streamed so a long set of questions can't hit a request timeout.
    const response = await anthropic()
      .beta.messages.stream({
        model: "claude-opus-5-5",
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: {
          effort: "medium",
          format: { type: "json_schema", schema: GENERATION_SCHEMA as unknown as Record<string, unknown> },
        },
        system: GENERATION_SYSTEM_PROMPT,
        messages: [{ role: "user", content: text }],
      })
      .finalMessage();

    if (response.stop_reason === "refusal") {
      return { ok: false, message: "The AI declined to write questions from these notes." };
    }
    if (response.stop_reason === "max_tokens") {
      return { ok: false, message: "The AI's reply was cut off. Ask for fewer questions at a time." };
    }
    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return { ok: false, message: "The AI didn't return any questions." };

    let parsed: unknown;
    try {
      parsed = JSON.parse(block.text);
    } catch {
      return { ok: false, message: "The AI's questions couldn't be read. Try again." };
    }
    const questions = normaliseGenerated(parsed, request);
    if (!questions.length) return { ok: false, message: "The AI didn't return usable questions. Try again." };
    return { ok: true, questions, truncated };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return { ok: false, message: "AI isn't set up correctly (the API key was rejected)." };
    }
    if (error instanceof Anthropic.RateLimitError) {
      return { ok: false, message: "The AI is busy right now. Wait a moment and try again." };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return { ok: false, message: "Couldn't reach the AI service. Try again." };
    }
    if (error instanceof Anthropic.APIError) {
      const detail = apiErrorDetail(error);
      console.error("[question-gen] Anthropic API error", error.status, detail);
      return { ok: false, message: `The AI service returned an error (${error.status ?? "unknown"})${detail ? `: ${detail}` : "."}` };
    }
    console.error("[question-gen] Unexpected error", error instanceof Error ? error.message : error);
    return { ok: false, message: "Something went wrong generating questions." };
  }
}
