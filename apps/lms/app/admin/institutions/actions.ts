"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

/**
 * Switches the LMS on or off for one institution. Runs as the signed-in user;
 * lms RLS allows only super admins to write lms.institution_access.
 */
export async function setLmsEnabled(formData: FormData) {
  const parsed = z
    .object({ institutionId: z.string().uuid(), enabled: z.enum(["true", "false"]) })
    .safeParse({ institutionId: formData.get("institutionId"), enabled: formData.get("enabled") });
  if (!parsed.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const enabled = parsed.data.enabled === "true";
  await supabase
    .schema("lms")
    .from("institution_access")
    .upsert(
      {
        institution_id: parsed.data.institutionId,
        lms_enabled: enabled,
        enabled_at: enabled ? new Date().toISOString() : null,
        updated_by: user.id,
      },
      { onConflict: "institution_id" }
    );
  revalidatePath("/admin/institutions");
}
