"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/actions/admin";
import { clearAccountPayment } from "@/lib/actions/billing";

export type ClearancePlan = {
  id: string;
  name: string;
  price_ngn: number;
  duration_days: number;
  is_active: boolean;
};

export function ClearPaymentDialog({
  institutionId,
  institutionName,
  plans,
  defaultPlanId,
}: {
  institutionId: string;
  institutionName: string;
  plans: ClearancePlan[];
  defaultPlanId?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const initialPlan = plans.find((plan) => plan.id === defaultPlanId && plan.price_ngn > 0) ?? plans.find((plan) => plan.price_ngn > 0) ?? plans[0];
  const [planId, setPlanId] = React.useState(initialPlan?.id ?? "");
  const [amount, setAmount] = React.useState(initialPlan ? String(initialPlan.price_ngn) : "");
  const [state, action, pending] = React.useActionState(clearAccountPayment, { ok: false } as ActionState);

  const selected = plans.find((plan) => plan.id === planId);
  const waived = amount.trim() !== "" && Number(amount) === 0;

  React.useEffect(() => {
    if (!state.message) return;
    if (state.ok) {
      toast.success(state.message);
      setOpen(false);
      router.refresh();
    } else {
      toast.error(state.message);
    }
  }, [state, router]);

  if (plans.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <BadgeCheck /> Clear payment
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Clear {institutionName} manually</DialogTitle>
          <DialogDescription>
            Activate a plan without an online payment, for money received offline or access
            you are granting for free. The period is added on top of any time left on the
            current subscription.
          </DialogDescription>
        </DialogHeader>

        <form
          action={action}
          className="space-y-4"
          onSubmit={(event) => {
            const text = waived
              ? `Activate ${selected?.name ?? "this plan"} for ${institutionName} free of charge?`
              : `Confirm ₦${Number(amount || 0).toLocaleString("en-NG")} was received from ${institutionName} and activate ${selected?.name ?? "this plan"}?`;
            if (!window.confirm(text)) event.preventDefault();
          }}
        >
          <input type="hidden" name="institution_id" value={institutionId} />
          <input type="hidden" name="plan_id" value={planId} />

          <div className="space-y-1.5">
            <Label>Plan to activate</Label>
            <Select
              value={planId}
              onValueChange={(value) => {
                setPlanId(value);
                const plan = plans.find((item) => item.id === value);
                if (plan && !waived) setAmount(String(plan.price_ngn));
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select plan" />
              </SelectTrigger>
              <SelectContent>
                {plans.map((plan) => (
                  <SelectItem key={plan.id} value={plan.id}>
                    {plan.name} · ₦{plan.price_ngn.toLocaleString("en-NG")} · {plan.duration_days} days
                    {plan.is_active ? "" : " (hidden)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {state.fieldErrors?.plan_id && <p className="text-xs text-destructive">{state.fieldErrors.plan_id}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clear-amount">Amount received (₦)</Label>
            <div className="flex gap-2">
              <Input
                id="clear-amount"
                name="amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
              <Button type="button" variant={waived ? "default" : "outline"} onClick={() => setAmount("0")}>
                Waive
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {waived
                ? "Recorded as ₦0 (free access). It does not add to revenue."
                : "Recorded as confirmed revenue. Enter 0 or press Waive for free access."}
            </p>
            {state.fieldErrors?.amount && <p className="text-xs text-destructive">{state.fieldErrors.amount}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clear-note">Note (optional)</Label>
            <Textarea
              id="clear-note"
              name="note"
              maxLength={300}
              rows={3}
              placeholder="e.g. Paid cash at the office on 28 Nov, receipt #104"
            />
            {state.fieldErrors?.note && <p className="text-xs text-destructive">{state.fieldErrors.note}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !planId}>
              {pending ? <Loader2 className="animate-spin" /> : <BadgeCheck />}
              {pending ? "Clearing…" : waived ? "Activate free of charge" : "Mark as paid and activate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
