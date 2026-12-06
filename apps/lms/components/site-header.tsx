import Link from "next/link";

import { signOut } from "@/app/login/actions";
import { createClient } from "@/lib/supabase/server";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** Top bar for the browsing pages (Udemy-style: brand left, links and avatar right). */
export async function SiteHeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: profile }, { data: roleRow }] = user
    ? await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
      ])
    : [{ data: null }, { data: null }];
  // Unread messages from lecturers, shown on the Inbox link.
  const { data: unread } = user ? await supabase.schema("lms").rpc("unread_message_count") : { data: 0 };
  const unreadCount = typeof unread === "number" ? unread : 0;
  const name = (profile?.full_name as string | undefined) ?? user?.email ?? "";
  const isSuperAdmin = roleRow?.role === "super_admin";

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur print:hidden">
      <div className="container flex h-16 items-center gap-6">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-bold">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground">
            M
          </span>
          <span>
            Maideen <span className="text-primary">LMS</span>
          </span>
        </Link>
        <nav className="ml-auto flex items-center gap-4 text-sm">
          {isSuperAdmin ? (
            <Link href="/admin/institutions" className="font-medium hover:text-primary">
              LMS access
            </Link>
          ) : null}
          <Link href="/learn" className="font-medium hover:text-primary">
            My learning
          </Link>
          {user ? (
            <Link href="/learn/calendar" className="font-medium hover:text-primary">
              Calendar
            </Link>
          ) : null}
          {user ? (
            <Link href="/learn/inbox" className="relative font-medium hover:text-primary" aria-label={unreadCount ? `Inbox, ${unreadCount} unread` : "Inbox"}>
              Inbox
              {unreadCount ? (
                <span className="absolute -right-3 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </Link>
          ) : null}
          {user ? (
            <div className="flex items-center gap-3">
              <span
                title={name}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background"
              >
                {initials(name) || "?"}
              </span>
              <form action={signOut}>
                <button type="submit" className="text-muted-foreground hover:text-foreground">
                  Sign out
                </button>
              </form>
            </div>
          ) : (
            <Link href="/login" className="rounded-md border px-3 py-1.5 font-medium hover:bg-muted">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
