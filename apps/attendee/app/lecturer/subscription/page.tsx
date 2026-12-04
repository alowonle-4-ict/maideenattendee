import { redirect } from "next/navigation";
import Link from "next/link";
import { CreditCard, Receipt } from "lucide-react";

import { PlanCheckout } from "@/components/billing/plan-checkout";
import { PageHeader, SectionCard } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireAuth } from "@/lib/auth";
import { getGatewayAvailability } from "@/lib/payments";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNGN } from "@/lib/utils";
import type { SubscriptionPlan } from "@/lib/types";

export default async function LecturerSubscriptionPage() {
  const ctx = await requireAuth(["lecturer"]);
  if (!ctx.institutionId) redirect("/lecturer");
  const supabase = await createClient();
  const [{ data: workspace }, { data: subscription }, { data: plans }, gateways] = await Promise.all([
    supabase.from("institutions").select("is_personal_workspace").eq("id", ctx.institutionId).maybeSingle(),
    supabase.from("subscriptions").select("*, plan:subscription_plans(*)").eq("institution_id", ctx.institutionId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("subscription_plans").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
    getGatewayAvailability(),
  ]);
  if (!workspace?.is_personal_workspace) redirect("/lecturer");
  const currentPlan = subscription?.plan as unknown as SubscriptionPlan | null;

  return (
    <div className="page-shell">
      <PageHeader
        title="Subscription"
        description="Manage your individual lecturer plan and subscription payments."
        actions={<Button asChild variant="outline"><Link href="/lecturer/billing"><Receipt /> Billing history</Link></Button>}
      />

      <SectionCard title="Current plan" description="Bank transfers activate after the platform team confirms receipt.">
        {subscription && currentPlan ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-display text-xl font-semibold">{currentPlan.name}</p>
              <p className="text-sm text-muted-foreground">{formatNGN(currentPlan.price_ngn)} · {subscription.status === "trialing" ? `Trial ends ${formatDate(subscription.trial_ends_at ?? subscription.ends_at)}` : `Ends ${formatDate(subscription.ends_at)}`}</p>
            </div>
            <Badge variant={subscription.status === "active" ? "success" : "info"} className="capitalize">{subscription.status}</Badge>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No subscription yet. Select a plan below to continue.</p>
        )}
      </SectionCard>

      <div className="mb-4 mt-8 flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-brand-600" />
        <h2 className="font-display text-lg font-semibold">Available plans</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(plans ?? []).map((plan) => {
          const current = subscription?.plan_id === plan.id && subscription.status !== "expired";
          return (
            <div key={plan.id} className="flex flex-col rounded-xl border bg-card p-5 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div><p className="font-display text-base font-semibold">{plan.name}</p><p className="mt-1 text-sm text-muted-foreground">{formatNGN(plan.price_ngn)} / {plan.billing_cycle}</p></div>
                {current && <Badge variant="success">Current</Badge>}
              </div>
              {plan.description && <p className="mt-2 text-xs text-muted-foreground">{plan.description}</p>}
              <p className="mt-4 flex-1 text-xs text-muted-foreground">Up to {plan.max_students} students, {plan.max_courses} courses.</p>
              {current ? <Button className="mt-4 w-full" variant="outline" disabled>Current plan</Button> : <PlanCheckout planId={plan.id} planName={plan.name} gateways={gateways} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
