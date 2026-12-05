import "server-only";

import { CODE_LANGUAGES, type CodeLanguage } from "@/lib/code-languages";

// Client for a Judge0 CE server, which runs student code in an isolated
// sandbox on its own machine. Student code never runs on the LMS servers.
//
// Configure with environment variables:
//   JUDGE0_URL          e.g. https://judge0.example.com  (self-hosted)
//                       or https://judge0-ce.p.rapidapi.com (hosted on RapidAPI)
//   JUDGE0_API_KEY      optional; sent as X-RapidAPI-Key (RapidAPI) or
//   JUDGE0_AUTH_HEADER  the header name to send it in (default X-Auth-Token
//                       for self-hosted Judge0's AUTHN_TOKEN).

export function isJudgeConfigured() {
  return Boolean(process.env.JUDGE0_URL);
}

export type RunResult = {
  status: "accepted" | "wrong_answer" | "compile_error" | "runtime_error" | "time_limit" | "error";
  stdout: string;
  stderr: string;
  timeSeconds: number | null;
  memoryKb: number | null;
};

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s: string | null | undefined) => (s ? Buffer.from(s, "base64").toString("utf8") : "");

function headers() {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const url = process.env.JUDGE0_URL ?? "";
  const key = process.env.JUDGE0_API_KEY;
  if (key) {
    if (url.includes("rapidapi.com")) {
      h["X-RapidAPI-Key"] = key;
      h["X-RapidAPI-Host"] = new URL(url).host;
    } else {
      h[process.env.JUDGE0_AUTH_HEADER || "X-Auth-Token"] = key;
    }
  }
  return h;
}

/**
 * Runs one program against one input and waits for the result.
 * Judge0 enforces the time and memory limits in its sandbox.
 */
export async function runCode(options: {
  language: CodeLanguage;
  source: string;
  stdin: string;
  timeLimitMs: number;
  memoryLimitKb: number;
}): Promise<RunResult> {
  const base = process.env.JUDGE0_URL;
  if (!base) return { status: "error", stdout: "", stderr: "The code runner isn't set up.", timeSeconds: null, memoryKb: null };

  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/submissions?base64_encoded=true&wait=true`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        language_id: CODE_LANGUAGES[options.language].judge0Id,
        source_code: b64(options.source),
        stdin: b64(options.stdin),
        cpu_time_limit: Math.max(0.1, options.timeLimitMs / 1000),
        wall_time_limit: Math.max(1, (options.timeLimitMs / 1000) * 3),
        memory_limit: options.memoryLimitKb,
        // Keep output small: a runaway print loop shouldn't flood the LMS.
        max_file_size: 1024,
        enable_network: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      return { status: "error", stdout: "", stderr: `Code runner error (${response.status}).`, timeSeconds: null, memoryKb: null };
    }
    const data = (await response.json()) as {
      status?: { id: number };
      stdout?: string | null;
      stderr?: string | null;
      compile_output?: string | null;
      message?: string | null;
      time?: string | null;
      memory?: number | null;
    };

    // Judge0 status ids: 3 accepted, 4 wrong answer (we compare ourselves),
    // 5 time limit, 6 compile error, 7-12 runtime errors, 13-14 internal.
    const id = data.status?.id ?? 13;
    const status: RunResult["status"] =
      id === 3 || id === 4 ? "accepted" : id === 5 ? "time_limit" : id === 6 ? "compile_error" : id >= 7 && id <= 12 ? "runtime_error" : "error";

    return {
      status,
      stdout: unb64(data.stdout).slice(0, 10_000),
      stderr: (unb64(data.compile_output) || unb64(data.stderr) || unb64(data.message)).slice(0, 4_000),
      timeSeconds: data.time ? Number(data.time) : null,
      memoryKb: data.memory ?? null,
    };
  } catch {
    return { status: "error", stdout: "", stderr: "The code runner didn't respond. Try again.", timeSeconds: null, memoryKb: null };
  }
}
