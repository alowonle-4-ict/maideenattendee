"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, Info, Loader2, ShieldCheck } from "lucide-react";

import { signIn, type AuthState } from "@/lib/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: AuthState = { ok: false };

export function LoginForm({ notice }: { notice?: string }) {
  const router = useRouter();
  const [state, action, pending] = React.useActionState(signIn, initialState);
  const [showPassword, setShowPassword] = React.useState(false);

  React.useEffect(() => {
    if (state.ok && state.redirect) {
      router.replace(state.redirect);
      router.refresh();
    }
  }, [state, router]);

  return (
    <div>
      <form action={action} className="space-y-5">
        {notice && (
          <div className="flex gap-2.5 rounded-xl border border-brand-200 bg-brand-50 p-3.5 text-sm text-brand-800 dark:border-brand-800 dark:bg-brand-950 dark:text-brand-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            placeholder="you@university.edu.ng"
            className="h-11 rounded-xl px-3.5 text-[15px]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-sm font-medium text-brand-600 hover:text-brand-700 hover:underline dark:text-brand-400"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Enter your password"
              className="h-11 rounded-xl px-3.5 pr-11 text-[15px]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {state.message && !state.ok && (
          <div
            role="alert"
            className="flex gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{state.message}</p>
          </div>
        )}

        <Button type="submit" className="group w-full bg-brand-600 text-white shadow-md shadow-brand-600/25 hover:bg-brand-700" size="lg" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="animate-spin" /> Signing in…
            </>
          ) : (
            <>
              Sign in <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </Button>
      </form>

      <div className="my-7 flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> New to MaideenAttendee? <span className="h-px flex-1 bg-border" />
      </div>

      <Button asChild variant="outline" size="lg" className="w-full">
        <Link href="/register">Register your institution</Link>
      </Button>

      <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 text-success" />
        Your connection is encrypted and your school&apos;s data is kept separate.
      </p>
    </div>
  );
}
