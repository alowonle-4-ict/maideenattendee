import { AppShell } from "@/components/dashboard/app-shell";
import { requireAuth } from "@/lib/auth";
import { NAVIGATION } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function LecturerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAuth(["lecturer"]);
  const supabase = await createClient();
  const { data: institution } = await supabase
    .from("institutions")
    .select("name, logo_url, is_personal_workspace")
    .eq("id", ctx.institutionId ?? "")
    .maybeSingle();

  return (
    <AppShell
      role="lecturer"
      roleLabel="Lecturer"
      user={{
        fullName: ctx.profile?.full_name ?? "Lecturer",
        email: ctx.profile?.email ?? ctx.user.email ?? "",
        avatarUrl: ctx.profile?.avatar_url,
      }}
      institutionName={institution?.name ?? "Institution"}
      institutionLogoUrl={institution?.logo_url ?? null}
      groups={
        institution?.is_personal_workspace
          ? NAVIGATION.lecturer.map((group) =>
              group.title === "Account"
                ? { ...group, items: [...group.items, { label: "Subscription", href: "/lecturer/subscription", icon: "CreditCard" }] }
                : group
            )
          : NAVIGATION.lecturer
      }
      profileHref="/lecturer/profile"
    >
      {children}
    </AppShell>
  );
}
