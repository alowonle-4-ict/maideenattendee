"use client";

import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { useActionState, useState } from "react";

import { signIn, type LoginState } from "./actions";

const initial: LoginState = { message: null };

const field =
  "w-full rounded-xl border border-input bg-background py-3 pl-11 pr-3 text-base shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15";

export function LoginForm({ next, forgotPasswordUrl }: { next?: string; forgotPasswordUrl: string }) {
  const [state, action, pending] = useActionState(signIn, initial);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next ?? ""} />

      <label className="block space-y-2">
        <span className="text-sm font-medium">Email address</span>
        <span className="relative block">
          <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input name="email" type="email" autoComplete="username" placeholder="you@school.edu.ng" required className={field} />
        </span>
      </label>

      <label className="block space-y-2">
        <span className="flex items-center justify-between text-sm font-medium">
          <span>Password</span>
          <a href={forgotPasswordUrl} className="font-normal text-primary hover:underline">
            Forgot password?
          </a>
        </span>
        <span className="relative block">
          <Lock className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Your password"
            required
            className={`${field} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </span>
      </label>

      {state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="group flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3.5 font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition hover:opacity-95 disabled:opacity-70"
      >
        {pending ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> Signing in…
          </>
        ) : (
          <>
            Sign in <ArrowRight className="h-5 w-5 transition group-hover:translate-x-0.5" aria-hidden />
          </>
        )}
      </button>
    </form>
  );
}
