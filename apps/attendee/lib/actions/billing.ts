"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";

import { requireAuth, requireBillingAccount } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  getGatewayAvailability,
  initializeGatewayPayment,
  settlePayment,
  verifyGatewayPayment,
} from "@/lib/payments";
import { PaymentGatewayError, type GatewayName, type VerifiedPayment } from "@/lib/payments/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/utils";
import type { ActionState } from "@/lib/actions/admin";

export interface CheckoutResult {
  ok: boolean;
  message?: string;
  url?: string;
}

const GATEWAYS: GatewayName[] = ["paystack", "flutterwave"];

function paymentReference() {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = randomBytes(4).toString("hex").toUpperCase();
  return `MAI-${stamp}-${suffix}`;
}

function revalidateBilling() {
  revalidatePath("/admin/billing");
  revalidatePath("/admin/subscription");
  revalidatePath("/platform/payments");
  revalidatePath("/platform/subscriptions");
  revalidatePath("/platform/revenue");
  revalidatePath("/platform");
}

export async function startCheckout(
  planId: string,
  gateway: GatewayName
): Promise<CheckoutResult> {
  const ctx = await requireBillingAccount();

  if (!isUuid(planId)) return { ok: false, message: "Choose a valid subscription plan." };
  if (!GATEWAYS.includes(gateway)) return { ok: false, message: "Unsupported payment gateway." };

  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("subscription_plans")
    .select("id, name, slug, price_ngn, duration_days, is_active")
    .eq("id", planId)
    .maybeSingle();

  if (!plan || !plan.is_active) {
    return { ok: false, message: "This plan is no longer available. Refresh the page and try again." };
  }

  const price = Number(plan.price_ngn);
  if (price <= 0) {
    return {
      ok: false,
      message: "This plan does not require payment. Contact the platform administrator to activate it.",
    };
  }

  const availability = (await getGatewayAvailability()).find((item) => item.gateway === gateway);
  if (!availability) return { ok: false, message: "Unsupported payment gateway." };
  if (!availability.enabled) {
    return { ok: false, message: `${availability.label} payments are disabled by the platform administrator.` };
  }
  if (!availability.configured) {
    return {
      ok: false,
      message: `${availability.label} is not configured on this deployment. Missing server variables: ${availability.missing.join(", ")}.`,
    };
  }

  const email = ctx.profile?.email ?? ctx.user.email;
  if (!email) {
    return { ok: false, message: "Your account has no email address. Contact the platform administrator." };
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Server credentials are not configured.",
    };
  }

  const reference = paymentReference();
  const { data: payment, error: insertError } = await admin
    .from("payments")
    .insert({
      institution_id: ctx.institutionId,
      plan_id: plan.id,
      amount: price,
      currency: "NGN",
      gateway,
      reference,
      status: "pending",
      customer_email: email,
      metadata: {
        plan_slug: plan.slug,
        plan_name: plan.name,
        initiated_by: ctx.user.id,
      },
    })
    .select("id")
    .single();

  if (insertError || !payment) {
    return { ok: false, message: insertError?.message ?? "Could not create the payment record." };
  }

  try {
    const initialized = await initializeGatewayPayment(gateway, {
      reference,
      amountNgn: price,
      email,
      customerName: ctx.profile?.full_name,
      planName: `${plan.name} plan`,
      callbackUrl: `${env.appUrl}/api/payments/callback`,
      metadata: {
        payment_id: payment.id,
        institution_id: ctx.institutionId,
        plan_id: plan.id,
        plan_slug: plan.slug,
      },
    });

    await admin
      .from("payments")
      .update({
        authorization_url: initialized.authorizationUrl,
        gateway_reference: initialized.gatewayReference,
      })
      .eq("id", payment.id);

    return { ok: true, url: initialized.authorizationUrl };
  } catch (error) {
    const message =
      error instanceof PaymentGatewayError
        ? error.message
        : "Could not reach the payment gateway. Please try again.";

    await admin
      .from("payments")
      .update({ status: "failed", failure_reason: message })
      .eq("id", payment.id);

    return { ok: false, message };
  }
}

export async function startBankTransfer(planId: string): Promise<CheckoutResult & { reference?: string; amount?: number }> {
  const ctx = await requireBillingAccount();
  if (!isUuid(planId)) return { ok: false, message: "Choose a valid subscription plan." };
  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("subscription_plans")
    .select("id, name, slug, price_ngn, is_active")
    .eq("id", planId)
    .maybeSingle();
  if (!plan || !plan.is_active) return { ok: false, message: "This plan is no longer available. Refresh and try again." };
  const amount = Number(plan.price_ngn);
  if (amount <= 0) return { ok: false, message: "This plan does not require payment." };
  const email = ctx.profile?.email ?? ctx.user.email;
  if (!email) return { ok: false, message: "Your account has no email address." };

  const admin = createAdminClient();
  const reference = paymentReference();
  const { error } = await admin.from("payments").insert({
    institution_id: ctx.institutionId,
    plan_id: plan.id,
    amount,
    currency: "NGN",
    gateway: "bank_transfer",
    reference,
    status: "pending",
    customer_email: email,
    channel: "bank transfer",
    metadata: {
      plan_slug: plan.slug,
      plan_name: plan.name,
      initiated_by: ctx.user.id,
      payment_instructions: "Awaiting manual bank transfer confirmation",
    },
  });
  if (error) return { ok: false, message: error.message };
  revalidateBilling();
  return { ok: true, message: "Transfer details are ready. Your plan activates after the transfer is confirmed.", reference, amount };
}

export async function verifyPayment(reference: string): Promise<ActionState> {
  const ctx = await requireAuth(["institution_admin", "super_admin", "lecturer"]);
  if (ctx.role === "lecturer") await requireBillingAccount();
  if (!reference.trim()) return { ok: false, message: "Payment reference is required." };

  let admin;
  try {
    admin = createAdminClient();
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Server credentials are not configured.",
    };
  }

  const { data: payment } = await admin
    .from("payments")
    .select("id, gateway, institution_id, status, reference")
    .eq("reference", reference.trim())
    .maybeSingle();

  if (!payment) return { ok: false, message: "Payment record not found." };
  if (ctx.role === "lecturer" && (!ctx.institutionId || payment.institution_id !== ctx.institutionId)) {
    return { ok: false, message: "You do not have access to this payment." };
  }
  if (ctx.role === "institution_admin" && payment.institution_id !== ctx.institutionId) {
    return { ok: false, message: "You do not have access to this payment." };
  }
  if (payment.status === "success") {
    return { ok: true, message: "This payment is already confirmed." };
  }

  if (payment.gateway === "bank_transfer") {
    return { ok: false, message: "Bank transfers are confirmed manually after funds are received." };
  }

  try {
    const verified = await verifyGatewayPayment(payment.gateway as GatewayName, payment.reference);
    const result = await settlePayment(verified);
    revalidateBilling();
    return { ok: result.ok, message: result.message };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof PaymentGatewayError
          ? error.message
          : "Could not verify the payment with the gateway. Try again shortly.",
    };
  }
}

export async function confirmBankTransfer(reference: string): Promise<ActionState> {
  const ctx = await requireAuth(["super_admin"]);
  const normalized = reference.trim();
  if (!normalized) return { ok: false, message: "Payment reference is required." };
  const admin = createAdminClient();
  const { data: payment } = await admin
    .from("payments")
    .select("id, institution_id, amount, currency, gateway, status, reference")
    .eq("reference", normalized)
    .maybeSingle();
  if (!payment) return { ok: false, message: "Payment record not found." };
  if (payment.gateway !== "bank_transfer") return { ok: false, message: "This payment is not a bank transfer." };
  if (payment.status === "success") return { ok: true, message: "This transfer was already confirmed." };
  if (payment.status !== "pending") return { ok: false, message: "Only pending bank transfers can be confirmed." };

  const verified: VerifiedPayment = {
    gateway: "bank_transfer",
    reference: payment.reference,
    gatewayReference: null,
    amountNgn: Number(payment.amount),
    currency: payment.currency,
    state: "success",
    channel: "manual bank transfer",
    paidAt: new Date().toISOString(),
    failureReason: null,
    raw: { confirmed_by: ctx.user.id },
  };
  const result = await settlePayment(verified);
  if (!result.ok) return { ok: false, message: result.message };
  await admin.from("audit_logs").insert({
    institution_id: payment.institution_id,
    actor_id: ctx.user.id,
    actor_email: ctx.profile?.email ?? ctx.user.email,
    action: "bank_transfer_manually_confirmed",
    entity_type: "payment",
    entity_id: payment.id,
    metadata: { reference: payment.reference, amount: payment.amount },
  });
  revalidateBilling();
  return { ok: true, message: result.message };
}

/**
 * Super admin clears an account without an online payment: money received offline
 * (cash, direct transfer, cheque) or access granted free of charge. A payment record is
 * written and settled through the normal path, so the subscription, revenue figures,
 * notifications and audit trail stay consistent with gateway payments.
 */
export async function clearAccountPayment(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const ctx = await requireAuth(["super_admin"]);

  const institutionId = String(formData.get("institution_id") ?? "");
  const planId = String(formData.get("plan_id") ?? "");
  const rawAmount = String(formData.get("amount") ?? "").replace(/,/g, "").trim();
  const note = String(formData.get("note") ?? "").trim();

  if (!isUuid(institutionId)) return { ok: false, message: "Account not found." };
  if (!isUuid(planId)) return { ok: false, message: "Choose a plan to activate.", fieldErrors: { plan_id: "Choose a plan" } };
  const amount = rawAmount === "" ? NaN : Number(rawAmount);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    return { ok: false, message: "Enter the amount received in naira (0 if access is free).", fieldErrors: { amount: "Enter 0 or more" } };
  }
  if (note.length > 300) {
    return { ok: false, message: "Keep the note under 300 characters.", fieldErrors: { note: "Too long" } };
  }

  const admin = createAdminClient();
  // select("*") so the lookup still works on databases that predate optional columns
  // such as is_personal_workspace; a real query error is reported instead of "not found".
  const [{ data: institutionRow, error: institutionError }, { data: plan, error: planError }] =
    await Promise.all([
      admin.from("institutions").select("*").eq("id", institutionId).maybeSingle(),
      admin.from("subscription_plans").select("id, name, slug, price_ngn").eq("id", planId).maybeSingle(),
    ]);
  if (institutionError) return { ok: false, message: `Could not load the account: ${institutionError.message}` };
  if (planError) return { ok: false, message: `Could not load the plan: ${planError.message}` };
  if (!institutionRow) return { ok: false, message: "Account not found." };
  if (!plan) return { ok: false, message: "That plan no longer exists." };
  const institution = institutionRow as {
    id: string;
    name: string;
    email: string | null;
    status: string;
    is_personal_workspace?: boolean | null;
  };

  const roundedAmount = Math.round(amount * 100) / 100;
  const waived = roundedAmount === 0;
  const reference = paymentReference();

  const { data: payment, error: insertError } = await admin
    .from("payments")
    .insert({
      institution_id: institution.id,
      plan_id: plan.id,
      amount: roundedAmount,
      currency: "NGN",
      // The payment_gateway enum has no "manual" value; offline clearances are recorded
      // as bank transfers and flagged in channel and metadata.
      gateway: "bank_transfer",
      reference,
      status: "pending",
      customer_email: institution.email || ctx.profile?.email || ctx.user.email || "platform@maideenattendee",
      channel: waived ? "manual clearance (waived)" : "manual clearance",
      metadata: {
        plan_slug: plan.slug,
        plan_name: plan.name,
        plan_price: Number(plan.price_ngn),
        manual_clearance: true,
        waived,
        note: note || null,
        cleared_by: ctx.user.id,
        cleared_by_email: ctx.profile?.email ?? ctx.user.email,
      },
    })
    .select("id")
    .single();

  if (insertError || !payment) {
    if (insertError?.message.includes("payment_gateway")) {
      return {
        ok: false,
        message:
          "The database is missing the bank_transfer payment type. Apply the pending Supabase migrations (20260101000500_bank_transfer_payments.sql), then try again.",
      };
    }
    return { ok: false, message: insertError?.message ?? "Could not record the clearance." };
  }

  const result = await settlePayment({
    gateway: "bank_transfer",
    reference,
    gatewayReference: null,
    amountNgn: roundedAmount,
    currency: "NGN",
    state: "success",
    channel: waived ? "manual clearance (waived)" : "manual clearance",
    paidAt: new Date().toISOString(),
    failureReason: null,
    raw: { cleared_by: ctx.user.id },
  });

  if (!result.ok) {
    await admin
      .from("payments")
      .update({ status: "failed", failure_reason: result.message })
      .eq("id", payment.id);
    return { ok: false, message: result.message };
  }

  await admin.from("audit_logs").insert({
    institution_id: institution.id,
    actor_id: ctx.user.id,
    actor_email: ctx.profile?.email ?? ctx.user.email,
    action: waived ? "payment_manually_waived" : "payment_manually_cleared",
    entity_type: "payment",
    entity_id: payment.id,
    metadata: { reference, plan: plan.name, amount: roundedAmount, note: note || null },
  });

  // Settlement notifies institution admins; a personal lecturer workspace has none, so tell the lecturer.
  if (institution.is_personal_workspace) {
    try {
      const { data: lecturers } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("institution_id", institution.id)
        .eq("role", "lecturer");
      if (lecturers && lecturers.length > 0) {
        await admin.from("notifications").insert(
          lecturers.map((row) => ({
            institution_id: institution.id,
            user_id: row.user_id,
            title: "Subscription activated",
            body: `Your ${plan.name} plan has been activated by the platform administrator. Reference ${reference}.`,
            type: "billing",
            link: "/lecturer/subscription",
          }))
        );
      }
    } catch {
      // Notifications are best-effort; the clearance is already recorded.
    }
  }

  revalidateBilling();
  revalidatePath(`/platform/institutions/${institution.id}`);
  revalidatePath("/lecturer/subscription");
  revalidatePath("/lecturer/billing");

  return {
    ok: true,
    message: `${institution.name} is cleared on the ${plan.name} plan${
      waived ? " (payment waived)" : ` (₦${roundedAmount.toLocaleString("en-NG")} recorded)`
    }. The subscription is now active.`,
  };
}

export async function cancelSubscriptionRenewal(): Promise<ActionState> {
  const { institutionId } = await requireBillingAccount();
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: subscription } = await supabase
    .from("subscriptions")
    .select("id, status")
    .eq("institution_id", institutionId)
    .in("status", ["trialing", "active", "past_due"])
    .maybeSingle();

  if (!subscription) return { ok: false, message: "No active subscription found." };
  if (subscription.status === "trialing") {
    return { ok: false, message: "This subscription is still in its trial period." };
  }

  const { error } = await admin
    .from("subscriptions")
    .update({ auto_renew: false, cancelled_at: new Date().toISOString() })
    .eq("id", subscription.id)
    .eq("institution_id", institutionId);

  if (error) return { ok: false, message: error.message };

  revalidatePath("/admin/subscription");
  return {
    ok: true,
    message: "Automatic renewal cancelled. Your plan stays active until the end of the current period.",
  };
}
