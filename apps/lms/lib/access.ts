import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type LmsAccess = {
  role: "super_admin" | "institution_admin" | "lecturer" | "student" | null;
  isSuperAdmin: boolean;
  institutionId: string | null;
  institutionName: string | null;
  /** Whether the user's institution has the LMS switched on. */
  enabled: boolean;
};

/**
 * Who the user is and whether their institution uses the LMS. The database
 * enforces the switch on its own (lms.can_view_course); this is for showing
 * a clear message instead of empty pages.
 */
export async function getLmsAccess(supabase: Supabase, userId: string): Promise<LmsAccess> {
  const { data: roleRow } = await supabase
    .from("user_roles")
    .select("role, institution_id")
    .eq("user_id", userId)
    .maybeSingle();

  const role = (roleRow?.role as LmsAccess["role"]) ?? null;
  const institutionId = (roleRow?.institution_id as string | null) ?? null;
  if (role === "super_admin") {
    return { role, isSuperAdmin: true, institutionId: null, institutionName: null, enabled: true };
  }
  if (!institutionId) {
    return { role, isSuperAdmin: false, institutionId: null, institutionName: null, enabled: false };
  }

  const [{ data: institution }, { data: enabled }] = await Promise.all([
    supabase.from("institutions").select("name").eq("id", institutionId).maybeSingle(),
    supabase.schema("lms").rpc("institution_lms_enabled", { p_institution_id: institutionId }),
  ]);

  return {
    role,
    isSuperAdmin: false,
    institutionId,
    institutionName: (institution?.name as string | undefined) ?? null,
    enabled: Boolean(enabled),
  };
}
