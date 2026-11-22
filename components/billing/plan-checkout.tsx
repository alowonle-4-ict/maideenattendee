"use client";

import * as React from "react";
import { Building2, CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { startBankTransfer, startCheckout } from "@/lib/actions/billing";
import type { GatewayAvailability } from "@/lib/payments/types";
import { CopyButton } from "@/components/admin/copy-button";
import { formatNGN } from "@/lib/utils";

export function PlanCheckout({
  planId,
  planName,
  gateways,
}: {
  planId: string;
  planName: string;
  gateways: GatewayAvailability[];
}) {
  const [pending, setPending] = React.useState<string | null>(null);
  const [transfer, setTransfer] = React.useState<{ reference: string; amount: number } | null>(null);

  async function checkout(gateway: GatewayAvailability["gateway"]) {
    setPending(gateway);
    try {
      const result = await startCheckout(planId, gateway);
      if (!result.ok || !result.url) {
        toast.error(result.message ?? "Could not start checkout.");
        return;
      }
      window.location.assign(result.url);
    } catch {
      toast.error("Could not start checkout. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  async function prepareTransfer() {
    setPending("bank_transfer");
    try {
      const result = await startBankTransfer(planId);
      if (!result.ok || !result.reference || result.amount == null) {
        toast.error(result.message ?? "Could not prepare bank transfer.");
        return;
      }
      setTransfer({ reference: result.reference, amount: result.amount });
      toast.success("Bank transfer instructions are ready.");
    } catch {
      toast.error("Could not prepare bank transfer. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mt-4 space-y-2">
      {gateways.map((gateway) => {
        const unavailable = !gateway.enabled || !gateway.configured;
        const reason = !gateway.enabled
          ? `${gateway.label} is disabled by the platform administrator.`
          : `Not configured: ${gateway.missing.join(", ")}`;
        return (
          <Button
            key={gateway.gateway}
            className="w-full"
            variant={gateway.gateway === "paystack" ? "default" : "outline"}
            disabled={unavailable || pending !== null}
            title={unavailable ? reason : undefined}
            onClick={() => checkout(gateway.gateway)}
          >
            {pending === gateway.gateway ? <Loader2 className="animate-spin" /> : <CreditCard />}
            {pending === gateway.gateway
              ? "Opening checkout…"
              : `Pay for ${planName} with ${gateway.label}`}
          </Button>
        );
      })}
      <Button
        className="w-full"
        variant="outline"
        disabled={pending !== null}
        onClick={prepareTransfer}
      >
        {pending === "bank_transfer" ? <Loader2 className="animate-spin" /> : <Building2 />}
        {pending === "bank_transfer" ? "Preparing transfer…" : "Pay by bank transfer"}
      </Button>
      {transfer && (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-3 text-xs">
          <p className="font-semibold text-foreground">Transfer the exact amount</p>
          <p className="text-muted-foreground">Your subscription activates after the transfer is confirmed by our team.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
            <dt className="text-muted-foreground">Bank</dt><dd className="font-medium">Moniepoint</dd>
            <dt className="text-muted-foreground">Account name</dt><dd className="font-medium">Maideen Info Tech</dd>
            <dt className="text-muted-foreground">Account number</dt><dd className="font-mono font-medium">8000352359</dd>
            <dt className="text-muted-foreground">Amount</dt><dd className="font-semibold">{formatNGN(transfer.amount)}</dd>
            <dt className="text-muted-foreground">Payment reference</dt><dd className="font-mono font-medium">{transfer.reference}</dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <CopyButton value="8000352359" label="Copy account number" />
            <CopyButton value={transfer.reference} label="Copy reference" />
          </div>
          <p className="text-[11px] text-muted-foreground">Include the reference in your transfer narration. Keep your receipt until confirmation.</p>
        </div>
      )}
      {gateways.some((gateway) => !gateway.enabled || !gateway.configured) && (
        <p className="text-[11px] text-muted-foreground">
          {gateways
            .filter((gateway) => !gateway.enabled || !gateway.configured)
            .map((gateway) =>
              !gateway.enabled
                ? `${gateway.label} is disabled by the platform administrator.`
                : `${gateway.label} needs ${gateway.missing.join(", ")}.`
            )
            .join(" ")}
        </p>
      )}
    </div>
  );
}
