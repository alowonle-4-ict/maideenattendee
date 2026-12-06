const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const env = {
  supabaseUrl: url,
  supabaseAnonKey: anonKey,
  serviceRole: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  lmsUrl:
    process.env.LMS_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3001"),
  // Email notifications through Resend. Optional: without a key no emails are sent.
  resendKey: process.env.RESEND_API_KEY ?? "",
  emailFrom: process.env.EMAIL_FROM ?? "Maideen LMS <onboarding@resend.dev>",
  // MaideenAttendee, where accounts and passwords are managed.
  attendeeUrl: process.env.ATTENDEE_URL ?? "https://maideenattendee.vercel.app",
};

export function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}
