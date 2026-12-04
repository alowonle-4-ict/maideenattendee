import Link from "next/link";
import { CreditCard, Receipt } from "lucide-react";

import { CopyButton } from "@/components/admin/copy-button";
import { EmptyState, PageHeader, SectionCard } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatNGN } from "@/lib/utils";

const statusStyle: Record<string, "success" | "warning" | "destructive" | "muted" | "info"> = {
  pending: "warning", success: "success", failed: "destructive", abandoned: "muted", refunded: "info",
};

export default async function LecturerBillingPage() {
  const ctx = await requireAuth(["lecturer"]);
  const supabase = await createClient();
  const { data: payments } = await supabase
    .from("payments")
    .select("id, reference, amount, currency, gateway, status, channel, created_at, paid_at, plan:subscription_plans(name)")
    .eq("institution_id", ctx.institutionId ?? "")
    .order("created_at", { ascending: false })
    .limit(100);
  return (
    <div className="page-shell">
      <PageHeader title="Billing history" description="Track subscription payments and bank transfer confirmation." actions={<Button asChild variant="outline"><Link href="/lecturer/subscription"><CreditCard /> Manage subscription</Link></Button>} />
      <SectionCard title="Payments" contentClassName="p-0">
        {payments?.length ? (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[640px]">
              <thead><tr><th>Date</th><th>Plan</th><th>Method</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead>
              <tbody>{payments.map((payment) => {
                const plan = payment.plan as unknown as { name: string } | null;
                return <tr key={payment.id}>
                  <td className="whitespace-nowrap text-xs">{formatDateTime(payment.created_at)}{payment.paid_at && <span className="block text-success">Paid {formatDateTime(payment.paid_at)}</span>}</td>
                  <td>{plan?.name ?? "—"}</td>
                  <td className="capitalize">{payment.gateway === "bank_transfer" ? "Bank transfer" : payment.gateway}</td>
                  <td className="whitespace-nowrap">{formatNGN(Number(payment.amount))}</td>
                  <td><Badge variant={statusStyle[payment.status] ?? "muted"} className="capitalize">{payment.status}</Badge>{payment.gateway === "bank_transfer" && payment.status === "pending" && <span className="mt-1 block text-[11px] text-muted-foreground">Awaiting transfer confirmation</span>}</td>
                  <td><div className="flex items-center gap-1"><code className="max-w-[155px] truncate text-[11px]">{payment.reference}</code><CopyButton value={payment.reference} /></div></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        ) : (
          <div className="p-5"><EmptyState icon={Receipt} title="No payments yet" description="Subscription payments and transfer status will appear here." action={<Button asChild><Link href="/lecturer/subscription">View plans</Link></Button>} /></div>
        )}
      </SectionCard>
    </div>
  );
}
