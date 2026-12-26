"use client";

import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SiteSummary } from "@/features/sites/site-types";
import { formatRemainingTime } from "@/features/sites/access-duration";
import { WorkspaceNavigation } from "@/features/sites/workspace-navigation";
import billingHistoryStyles from "./billing-history-toolbar.module.css";

type Plan = {
  templateId: string;
  durationDays: number;
  priceInr: number;
  limits: {
    storageMb: number;
    trafficGbPer30Days: number;
    productsOrServices: number | null;
    courses: number | null;
    faculty: number | null;
    vehicles: number | null;
    drivers: number | null;
    enquiriesPer30Days: number | null;
    enquiriesMode: "limited" | "whatsapp-based" | "in-app";
    bookingRequestsPer30Days: number | null;
  };
  support: "standard" | "priority";
};
type RefundRequest = {
  id: string;
  billing_order_id: string;
  amount_inr: number;
  reason: string;
  mobile_number: string | null;
  refund_window_eligible: boolean;
  refund_window_reason: string | null;
  status: "pending" | "approved" | "rejected" | "completed";
  review_note: string | null;
  refund_reference: string | null;
  created_at: string;
  reviewed_at?: string | null;
  completed_at?: string | null;
  site_name_snapshot?: string;
  site_name_snapshot_source?: "purchase" | "migration_backfill" | "unknown";
  template_id?: string | null;
  duration_days?: number | null;
  website_identity_available?: boolean;
};
type TrialHistoryItem = {
  id: string;
  site_id: string;
  site_name: string;
  site_name_snapshot_source?: "trial_activation" | "migration_backfill" | "deleted_fallback" | "unknown";
  template_id: string;
  amount_inr: 0;
  record_type: "trial";
  activated_at: string;
  expires_at: string;
  status: "active" | "expired" | "unknown";
  current_entitlement_status: string;
};
type BillingOrder = {
  id: string;
  site_id: string;
  template_id: string;
  duration_days: number;
  base_price_inr: number;
  discount_percent: number;
  amount_due_inr: number;
  currency: string;
  status: string;
  razorpay_payment_id: string | null;
  created_at: string;
  paid_at: string | null;
  failure_code: string | null;
  refund_window_eligible?: boolean;
  refund_window_reason?: string | null;
  refund_deadline_at?: string | null;
  refund_status_available?: boolean;
  refund_request?: { id: string; status: "pending" | "approved" | "rejected" | "completed"; amount_inr: number; refund_reference: string | null; created_at: string } | null;
  site_name_snapshot?: string;
  site_name_snapshot_source?: "purchase" | "migration_backfill" | "unknown";
  expires_at?: string;
  payment_mode?: "test" | "live" | "mixed" | "unknown";
  payment_mode_available?: boolean;
  access_period_available?: boolean;
  access_starts_at?: string | null;
  access_expires_at?: string | null;
};
type PaymentVerificationPayload = { status?: string; error?: string; paymentId?: string; publicationStatus?: string; amountInr?: number; orderId?: string; siteId?: string; manualReviewRequired?: boolean; duplicateCaptureDetected?: boolean };
type PaymentVerificationResult = { ok: boolean; status: number; result: PaymentVerificationPayload } | null;
type CheckoutResponse = {
  status?: "paid";
  siteId?: string;
  paymentId?: string | null;
  amountInr?: number;
  publicationStatus?: string;
  manualReviewRequired?: boolean;
  orderId: string;
  razorpayOrderId: string;
  keyId: string;
  amount: number;
  basePriceInr: number;
  currency: string;
  discountPercent: number;
  expiresAt: string;
  customerEmail: string | null;
  mode: "test" | "live";
};
type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { email?: string };
  notes?: Record<string, string>;
  theme?: { color: string };
  handler: (response: { razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string }) => void;
  modal?: { ondismiss?: () => void };
};
type RazorpayInstance = { open: () => void };
type RazorpayWindow = Window & { Razorpay?: new (options: RazorpayOptions) => RazorpayInstance };

const templateNames: Record<string, string> = {
  tpl_biostudio_v1: "BioStudio",
  tpl_skillbridge_education_v1: "My SkillBridge",
  tpl_rentanything_auto_v1: "RentAnything",
  tpl_gym_membership_manager_v1: "Gym Membership Manager",
};
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value);
const billingStatusLabels: Record<string, string> = { paid: "Paid", pending: "Awaiting payment", created: "Order prepared", failed: "Payment failed", cancelled: "Cancelled", refunded: "Refunded", approved: "Approved", rejected: "Not approved", completed: "Refund completed" };
const statusLabel = (value: string) => billingStatusLabels[value] ?? value.split(/[_-]+/g).map((part) => part ? part[0].toUpperCase() + part.slice(1) : "").join(" ");

// Keep one idempotency key for a logical checkout in this tab. A refresh or
// network retry therefore reuses the same server order; a confirmed payment
// clears the key so a later renewal receives a fresh purchase identity.
function checkoutRequestKey(siteId: string, durationDays: number): string {
  const storageKey = "bringmyweb:checkout:" + siteId + ":" + durationDays;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) return existing;
    const next = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, next);
    return next;
  } catch {
    return crypto.randomUUID();
  }
}
function clearCheckoutRequestKey(siteId: string, durationDays: number): void {
  try {
    window.sessionStorage.removeItem("bringmyweb:checkout:" + siteId + ":" + durationDays);
  } catch {
    // Storage may be disabled; server-side order and receipt checks remain authoritative.
  }
}

function formatCommercialDuration(templateId: string, durationDays: number): string {
  if (templateId === "tpl_gym_membership_manager_v1") {
    const months: Record<number, number> = { 30: 1, 90: 3, 180: 6 };
    const monthCount = months[durationDays];
    return monthCount ? monthCount + (monthCount === 1 ? " month" : " months") + " (" + durationDays + " days)" : durationDays + " days";
  }
  return durationDays === 365 ? "365 days (1 year)" : durationDays + " days";
}
function websiteAccessLabel(site: SiteSummary): string {
  if (site.accountComplimentaryPermanent) return "Complimentary access";
  const serverNow = site.trialStatusAvailable && site.serverNow ? Date.parse(site.serverNow) : Number.NaN;
  if (Number.isFinite(serverNow) && site.trialExpiresAt && Date.parse(site.trialExpiresAt) > serverNow) return "Trial active";
  if (Number.isFinite(serverNow) && site.currentPublishingExpiresAt && Date.parse(site.currentPublishingExpiresAt) > serverNow) return "Live";
  if (site.status === "unknown") return "Access status unavailable";
  if (site.status === "published" || site.status === "expired") return "Offline";
  return "Draft";
}
const billingDateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const date = (value: string | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Date unavailable";
  // ICU versions can differ only in day-period casing (for example, "am"
  // on the server and "AM" in the browser). Normalize that token so SSR
  // and hydration produce byte-for-byte identical date text.
  return billingDateFormatter.formatToParts(parsed)
    .map((part) => (part.type === "dayPeriod" ? part.value.toUpperCase() : part.value).replace(/[\u00a0\u202f]/g, " "))
    .join("") + " IST";
};

export function BillingWorkspace({ sites, plans, plansError = "", initialSiteId, initialOrderId = "", initialDurationDays = 30, siteSelectionNotice = "", returnTo = "", accountLabel = "Your account" }: { sites: SiteSummary[]; plans: Plan[]; plansError?: string; initialSiteId?: string; initialOrderId?: string; initialDurationDays?: number; siteSelectionNotice?: string; returnTo?: string; accountLabel?: string }) {
  const [siteId, setSiteId] = useState(initialSiteId ?? sites[0]?.id ?? "");
  const [showSitePicker, setShowSitePicker] = useState(!initialSiteId);
  const [availablePlans, setAvailablePlans] = useState(plans);
  const [planLoadError, setPlanLoadError] = useState(plansError);
  const [plansLoading, setPlansLoading] = useState(false);
  const automaticPlanRetry = useRef(false);
  const [durationDaysState, setDurationDays] = useState(Number.isSafeInteger(initialDurationDays) && initialDurationDays > 0 && initialDurationDays <= 3650 ? initialDurationDays : 30);
  const [checkoutReady, setCheckoutReady] = useState(false);
  const [checkoutScriptAttempt, setCheckoutScriptAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [checkoutActive, setCheckoutActive] = useState(false);
  const [paymentVerifying, setPaymentVerifying] = useState(false);
  const [verifiedSiteId, setVerifiedSiteId] = useState("");
  const [publishedUrl, setPublishedUrl] = useState("");
  const [publicationMessage, setPublicationMessage] = useState("");
  const [publicationBusy, setPublicationBusy] = useState(false);
  const [verifiedPayment, setVerifiedPayment] = useState<{ orderId: string; paymentId: string | null; amountInr: number; durationDays: number; siteId: string; accessStartsAt?: string | null; accessExpiresAt?: string | null } | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<{ response: CheckoutResponse; amountInr: number; basePriceInr: number; siteName: string; templateId: string; siteId: string; durationDays: number } | null>(null);
  const [message, setMessage] = useState("");
  const [orders, setOrders] = useState<BillingOrder[]>([]);
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [paymentDateFrom, setPaymentDateFrom] = useState("");
  const [paymentDateTo, setPaymentDateTo] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [ordersNextCursor, setOrdersNextCursor] = useState<string | null>(null);
  const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
  const [ordersMoreError, setOrdersMoreError] = useState("");
  const [trials, setTrials] = useState<TrialHistoryItem[]>([]);
  const [trialHistoryAvailable, setTrialHistoryAvailable] = useState(true);
  const [trialHistoryLoading, setTrialHistoryLoading] = useState(true);
  const [trialHistoryNextOffset, setTrialHistoryNextOffset] = useState<number | null>(null);
  const [trialHistoryLoadingMore, setTrialHistoryLoadingMore] = useState(false);
  const [trialHistoryMoreError, setTrialHistoryMoreError] = useState("");
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [refundHistoryError, setRefundHistoryError] = useState("");
  const [refundHistoryLoading, setRefundHistoryLoading] = useState(true);
  const [refundOrderId, setRefundOrderId] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundMobile, setRefundMobile] = useState("");
  const [refundCountryCode, setRefundCountryCode] = useState("+91");
  const [refundsNextOffset, setRefundsNextOffset] = useState<number | null>(null);
  const [refundsLoadingMore, setRefundsLoadingMore] = useState(false);
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [refundMessage, setRefundMessage] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [focusExistingOrderReview, setFocusExistingOrderReview] = useState(false);
  const verificationInFlight = useRef(new Map<string, Promise<PaymentVerificationResult>>());
  const refundDialogRef = useRef<HTMLElement | null>(null);
  const refundTriggerRef = useRef<HTMLButtonElement | null>(null);
  const existingOrderReviewRef = useRef<HTMLElement | null>(null);
  const previousRefundFocus = useRef<HTMLElement | null>(null);
  const selectedSite = sites.find((site) => site.id === siteId);
  const selectedRefundOrder = orders.find((order) => order.id === refundOrderId);
  const selectedSiteComplimentary = Boolean(selectedSite?.templateId !== "tpl_gym_membership_manager_v1" && selectedSite?.accountComplimentaryPermanent);
  const accessStart = selectedSite?.currentPublishingStartsAt ? Date.parse(selectedSite.currentPublishingStartsAt) : Number.NaN;
  const accessEnd = selectedSite?.currentPublishingExpiresAt ? Date.parse(selectedSite.currentPublishingExpiresAt) : Number.NaN;
  const accessNow = selectedSite?.serverNow ? Date.parse(selectedSite.serverNow) : Number.NaN;
  const accessRemainingPercent = Number.isFinite(accessStart) && Number.isFinite(accessEnd) && Number.isFinite(accessNow) && accessEnd > accessStart
    ? Math.round(Math.max(0, Math.min(100, ((accessEnd - accessNow) / (accessEnd - accessStart)) * 100)))
    : null;
  const accessProgressTone = accessRemainingPercent !== null && accessRemainingPercent <= 10 ? "danger" : accessRemainingPercent !== null && accessRemainingPercent <= 40 ? "warning" : "success";
  const existingPendingOrder = orders.find((order) =>
    order.site_id === siteId && order.status === "pending"
  );
  const filteredOrders = useMemo(() => {
    const query = paymentSearch.trim().toLowerCase();    return orders.filter((order) => {
      if (paymentStatusFilter !== "all" && order.status !== paymentStatusFilter) return false;
      const createdDate = Number.isFinite(Date.parse(order.created_at)) ? new Date(order.created_at).toISOString().slice(0, 10) : "";
      if (paymentDateFrom && (!createdDate || createdDate < paymentDateFrom)) return false;
      if (paymentDateTo && (!createdDate || createdDate > paymentDateTo)) return false;
      if (!query) return true;
      const websiteName = order.site_name_snapshot || sites.find((site) => site.id === order.site_id)?.name || "";
      return [websiteName, order.id, order.razorpay_payment_id ?? "", order.template_id, templateNames[order.template_id] ?? ""]
        .some((value) => value.toLowerCase().includes(query));
    });
  }, [orders, paymentSearch, paymentStatusFilter, paymentDateFrom, paymentDateTo, sites]);
  const publicationNeedsRetry = Boolean(verifiedPayment && verifiedSiteId && siteId === verifiedSiteId && !publishedUrl && !sites.find((site) => site.id === verifiedSiteId)?.publishedVersion);
  const availableDurations = useMemo(
    () => [...new Set(availablePlans.filter((plan) => plan.templateId === selectedSite?.templateId).map((plan) => plan.durationDays))].sort((a, b) => a - b),
    [availablePlans, selectedSite?.templateId],
  );
  const durationDays = availableDurations.length && !availableDurations.includes(durationDaysState)
    ? (availableDurations.includes(30) ? 30 : availableDurations[0])
    : durationDaysState;
  const selectedPlan = useMemo(
    () => availablePlans.find((plan) => plan.templateId === selectedSite?.templateId && plan.durationDays === durationDays),
    [availablePlans, selectedSite?.templateId, durationDays],
  );

  const loadHistory = useCallback(async (): Promise<BillingOrder[] | null> => {
    const ordersResponse = await fetch("/api/billing/history", {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);
    const ordersResult = await ordersResponse?.json().catch(() => null) as { orders?: BillingOrder[]; nextCursor?: string | null; error?: string; code?: string } | null | undefined;
    let loadedOrders: BillingOrder[] | null = null;
    if (ordersResponse?.ok && ordersResult && Array.isArray(ordersResult.orders)) {
      loadedOrders = ordersResult.orders;
      setOrders((current) => {
        const merged = new Map(current.map((order) => [order.id, order]));
        ordersResult.orders?.forEach((order) => merged.set(order.id, order));
        return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
      });
      setOrdersNextCursor(typeof ordersResult.nextCursor === "string" ? ordersResult.nextCursor : null);
      setHistoryError("");
      if (initialOrderId) {
        const confirmedOrder = ordersResult.orders.find((order) => order.id === initialOrderId && order.status === "paid");
        if (confirmedOrder) {
          rememberVerifiedPayment({
            orderId: confirmedOrder.id,
            paymentId: confirmedOrder.razorpay_payment_id ?? null,
            amountInr: confirmedOrder.amount_due_inr,
            durationDays: confirmedOrder.duration_days,
            siteId: confirmedOrder.site_id,
            accessStartsAt: confirmedOrder.access_starts_at ?? null,
            accessExpiresAt: confirmedOrder.access_expires_at ?? null,
          });
          setVerifiedSiteId(confirmedOrder.site_id);
          setSiteId(confirmedOrder.site_id);
          setShowSitePicker(false);
          setPublicationMessage("Payment is verified. Check My Sites for the latest website publication status.");
        }
      }
    } else {
      setHistoryError(ordersResult?.code === "SESSION_EXPIRED" || ordersResponse?.status === 401
        ? "Your sign-in session expired. Sign in again to view billing history."
        : "Payment history is temporarily unavailable. Previously loaded records are being kept.");
    }
    setHistoryLoading(false);
    return loadedOrders;
  }, [initialOrderId]);

  const loadRefundHistory = useCallback(async () => {
    setRefundHistoryLoading(true);
    const response = await fetch("/api/billing/refunds?offset=0", {
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { refunds?: RefundRequest[]; nextOffset?: number | null } | null | undefined;
    if (response?.ok && result && Array.isArray(result.refunds)) {
      setRefunds((current) => {
        const merged = new Map(current.map((refund) => [refund.id, refund]));
        result.refunds?.forEach((refund) => merged.set(refund.id, refund));
        return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
      });
      setRefundsNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
      setRefundHistoryError("");
    } else {
      setRefundHistoryError("Refund history is temporarily unavailable. Previously loaded requests are still shown.");
    }
    setRefundHistoryLoading(false);
  }, []);

  const loadTrialHistory = useCallback(async () => {
    const response = await fetch("/api/billing/trials?limit=25&offset=0", { cache: "no-store", signal: AbortSignal.timeout(12_000) }).catch(() => null);
    const result = await response?.json().catch(() => null) as { trials?: TrialHistoryItem[]; nextOffset?: number | null } | null | undefined;
    if (!response?.ok || !result || !Array.isArray(result.trials)) { setTrialHistoryAvailable(false); setTrialHistoryLoading(false); return false; }
    setTrials((current) => {
      const merged = new Map(current.map((trial) => [trial.id, trial]));
      result.trials?.forEach((trial) => merged.set(trial.id, trial));
      return [...merged.values()].sort((a, b) => Date.parse(b.activated_at) - Date.parse(a.activated_at) || b.id.localeCompare(a.id));
    });
    setTrialHistoryNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
    setTrialHistoryAvailable(true);
    setTrialHistoryLoading(false);
    return true;
  }, []);

  const loadMoreTrials = useCallback(async () => {
    if (trialHistoryNextOffset === null || trialHistoryLoadingMore) return;
    setTrialHistoryLoadingMore(true);
    try {
      const response = await fetch("/api/billing/trials?limit=25&offset=" + trialHistoryNextOffset, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const result = await response.json().catch(() => null) as { trials?: TrialHistoryItem[]; nextOffset?: number | null } | null;
      if (!response.ok || !result || !Array.isArray(result.trials)) throw new Error("More trial history could not be loaded.");
      setTrials((current) => {
        const merged = new Map(current.map((trial) => [trial.id, trial]));
        result.trials?.forEach((trial) => merged.set(trial.id, trial));
        return [...merged.values()].sort((a, b) => Date.parse(b.activated_at) - Date.parse(a.activated_at) || b.id.localeCompare(a.id));
      });
      setTrialHistoryNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
      setTrialHistoryMoreError("");
    } catch (cause) { setTrialHistoryMoreError(cause instanceof Error ? cause.message : "More trial history could not be loaded."); }
    finally { setTrialHistoryLoadingMore(false); }
  }, [trialHistoryNextOffset, trialHistoryLoadingMore]);

  const loadMoreOrders = useCallback(async () => {
    if (!ordersNextCursor || ordersLoadingMore) return;
    setOrdersLoadingMore(true);
    try {
      const response = await fetch("/api/billing/history?limit=25&cursor=" + encodeURIComponent(ordersNextCursor), { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const result = await response.json().catch(() => null) as { orders?: BillingOrder[]; nextCursor?: string | null } | null;
      if (!response.ok || !result || !Array.isArray(result.orders)) throw new Error("Payment history is temporarily unavailable.");
      setOrders((current) => {
        const merged = new Map(current.map((order) => [order.id, order]));
        result.orders?.forEach((order) => merged.set(order.id, order));
        return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
      });
      setOrdersNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setOrdersMoreError("");
    } catch {
      setOrdersMoreError("More payment history couldn't be loaded. Check your connection and try again.");
    } finally {
      setOrdersLoadingMore(false);
    }
  }, [ordersNextCursor, ordersLoadingMore]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadHistory(); void loadTrialHistory(); void loadRefundHistory(); }, 0);
    return () => clearTimeout(timer);
  }, [loadHistory, loadTrialHistory, loadRefundHistory]);

  useEffect(() => {
    if (!planLoadError || automaticPlanRetry.current || !sites.length || selectedSiteComplimentary) return;
    const timer = setTimeout(async () => {
      automaticPlanRetry.current = true;
      setPlansLoading(true);
      try {
        const response = await fetch("/api/billing/plans", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
        const result = await response.json().catch(() => null) as { plans?: Plan[]; error?: string } | null;
        if (!response.ok || !result || !Array.isArray(result.plans)) throw new Error(result?.error ?? "Publishing plans are temporarily unavailable.");
        setAvailablePlans(result.plans);
        setPlanLoadError("");
      } catch (cause) {
        setPlanLoadError(cause instanceof Error ? cause.message : "Publishing plans are temporarily unavailable.");
      } finally {
        setPlansLoading(false);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [planLoadError, sites.length, selectedSiteComplimentary]);

  useEffect(() => {
    if (!focusExistingOrderReview || !existingPendingOrder) return;
    const frame = window.requestAnimationFrame(() => {
      const review = existingOrderReviewRef.current;
      review?.scrollIntoView({ behavior: "smooth", block: "center" });
      review?.focus();
      setFocusExistingOrderReview(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusExistingOrderReview, existingPendingOrder]);

  useEffect(() => {
    if (!refundOrderId) {
      const previous = previousRefundFocus.current;
      if (previous?.isConnected) previous.focus();
      previousRefundFocus.current = null;
      return;
    }
    const dialog = refundDialogRef.current;
    if (!dialog) return;
    previousRefundFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter((element) => {
      if (element.getAttribute("aria-hidden") === "true" || element.closest('[aria-hidden="true"], [inert]')) return false;
      const style = window.getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
    });
    const first = getFocusable()[0];
    (first ?? dialog).focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) { event.preventDefault(); dialog.focus(); return; }
      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) { event.preventDefault(); lastElement.focus(); }
      else if (!event.shiftKey && document.activeElement === lastElement) { event.preventDefault(); firstElement.focus(); }
    };
    dialog.addEventListener("keydown", trapFocus);
    return () => dialog.removeEventListener("keydown", trapFocus);
  }, [refundOrderId]);

  async function retryPlans() {
    if (plansLoading) return;
    setPlansLoading(true);
    setPlanLoadError("");
    try {
      const response = await fetch("/api/billing/plans", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const result = await response.json().catch(() => null) as { plans?: Plan[]; error?: string } | null;
      if (!response.ok || !result || !Array.isArray(result.plans)) throw new Error(result?.error ?? "Publishing plans are temporarily unavailable.");
      setAvailablePlans(result.plans);
    } catch (cause) {
      setPlanLoadError(cause instanceof Error ? cause.message : "Publishing plans are temporarily unavailable.");
    } finally {
      setPlansLoading(false);
    }
  }

  async function loadMoreRefunds() {
    if (refundsNextOffset === null || refundsLoadingMore) return;
    setRefundsLoadingMore(true);
    try {
      const response = await fetch("/api/billing/refunds?offset=" + refundsNextOffset, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      const result = await response.json().catch(() => null) as { refunds?: RefundRequest[]; nextOffset?: number | null; error?: string } | null;
      if (!response.ok || !result || !Array.isArray(result.refunds)) throw new Error(result?.error ?? "More refund history could not be loaded.");
      setRefunds((current) => { const merged = new Map(current.map((refund) => [refund.id, refund])); result.refunds?.forEach((refund) => merged.set(refund.id, refund)); return [...merged.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id)); });
      setRefundsNextOffset(typeof result.nextOffset === "number" ? result.nextOffset : null);
      setRefundHistoryError("");
    } catch (cause) {
      setRefundHistoryError(cause instanceof Error ? cause.message : "More refund history could not be loaded.");
    } finally { setRefundsLoadingMore(false); }
  }

  function exportPaymentHistory() {
    if (!orders.length) return;
    const columns = ["Website","Template","Duration days","Status","Amount INR","Currency","Created at","Paid at","Payment mode","Order reference","Payment reference","Refund status","Access starts","Access expires"];
    const values = orders.map((order) => [
      order.site_name_snapshot || sites.find((site) => site.id === order.site_id)?.name || "Website",
      templateNames[order.template_id] ?? order.template_id,
      order.duration_days,
      order.status,
      order.amount_due_inr,
      order.currency,
      order.created_at,      order.paid_at ?? "",
      order.payment_mode ?? "unknown",
      order.id,
      order.razorpay_payment_id ?? "",
      order.refund_request?.status ?? "",
      order.access_starts_at ?? "",
      order.access_expires_at ?? "",
    ]);
    const csvCell = (value: unknown) => {
      const raw = String(value ?? "");
      const safe = /^[\t\r\n ]*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const csv = [columns, ...values].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "bringmyweb-payment-history-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    setCopyFeedback("Exported " + orders.length + " loaded payment records. Load more to include older transactions.");
  }

  function rememberVerifiedPayment(payment: { orderId: string; paymentId: string | null; amountInr: number; durationDays: number; siteId: string; accessStartsAt?: string | null; accessExpiresAt?: string | null }) {
    setVerifiedPayment(payment);
    const url = new URL(window.location.href);
    url.searchParams.set("order", payment.orderId);
    window.history.replaceState({}, "", url);
  }

  async function copyReference(value: string, label: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("CLIPBOARD_UNAVAILABLE");
      await navigator.clipboard.writeText(value);
      setCopyFeedback(label + " copied.");
    } catch {
      setCopyFeedback("Copy is unavailable here. Select the full " + label.toLowerCase() + " shown on screen.");
    }
  }

  function closeRefundDialog() {
    if (refundSubmitting) return;
    if ((refundReason.trim() || refundMobile.trim()) && !window.confirm("Discard the refund request details you entered?")) return;
    setRefundOrderId("");
    setRefundReason("");
    setRefundMobile("");
  }

  async function submitRefund(orderId: string) {
    if (refundReason.trim().length < 10 || refundMobile.replace(/[^0-9]/g, "").length < 8 || refundMobile.replace(/[^0-9]/g, "").length > 15 || refundSubmitting) return;
    setRefundSubmitting(true);
    setRefundMessage("");
    try {
      const response = await fetch("/api/billing/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          reason: refundReason.trim(),
          mobileNumber: (refundMobile.trim().startsWith("+") ? "+" : refundCountryCode) + refundMobile.replace(/\D/g, "").replace(/^0+/, ""),
        }),
      });
      const result = await response.json() as { error?: string; refund?: RefundRequest };
      if (!response.ok || !result.refund) {
        setRefundMessage(result.error ?? "The refund request could not be submitted.");
        return;
      }
      setRefundMessage("Your refund request has been sent for owner review.");
      setRefundOrderId("");
      setRefundReason("");
      setRefundMobile("");
      await loadHistory();
      await loadRefundHistory();
    } catch {
      setRefundMessage("Refund requests are temporarily unavailable.");
    } finally {
      setRefundSubmitting(false);
    }
  }

  async function startCheckout() {
    if (!selectedSite || !selectedPlan || loading || historyLoading || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry || pendingCheckout || existingPendingOrder) return;
    setLoading(true);
    setMessage("");
    setPendingCheckout(null);
    try {
      const response = await fetch("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: selectedSite.id, durationDays, requestKey: checkoutRequestKey(selectedSite.id, durationDays) }),
        signal: AbortSignal.timeout(20_000),
      });
      const result = await response.json() as CheckoutResponse & { error?: string };
      if (response.ok && result.status === "paid" && result.siteId === selectedSite.id &&
          typeof result.orderId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.orderId)) {
        clearCheckoutRequestKey(selectedSite.id, durationDays);
        setVerifiedSiteId(selectedSite.id);
        rememberVerifiedPayment({ orderId: result.orderId, paymentId: result.paymentId ?? null, amountInr: result.amountInr ?? 0, durationDays, siteId: selectedSite.id });
        await completeVerifiedPayment(selectedSite.id, result.publicationStatus);
        setMessage(result.manualReviewRequired
          ? "Your original payment is confirmed and your purchase is being delivered. An additional charge is being reviewed separately. Do not pay again."
          : "Your previous payment was recovered successfully. Your website publication is being confirmed. No further payment is needed.");
        await loadHistory();
        return;
      }
      if (!response.ok || typeof result.orderId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.orderId) ||
          typeof result.razorpayOrderId !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(result.razorpayOrderId) ||
          !Number.isSafeInteger(result.amount) || result.amount <= 0 || !Number.isSafeInteger(result.basePriceInr) || result.basePriceInr <= 0 ||
          result.currency !== "INR" || !Number.isInteger(result.discountPercent) || result.discountPercent < 0 || result.discountPercent > 90 ||
          typeof result.expiresAt !== "string" || !Number.isFinite(Date.parse(result.expiresAt)) ||
          (result.mode !== "test" && result.mode !== "live") || typeof result.keyId !== "string" || !result.keyId.startsWith(result.mode === "live" ? "rzp_live_" : "rzp_test_")) {
        if (response.status === 409 && result.error?.includes("different publishing duration")) {
          const latestOrders = await loadHistory();
          const existing = latestOrders?.find((order) =>
            order.site_id === selectedSite.id && order.status === "pending" && order.duration_days !== durationDays
          );
          if (existing) {
            setDurationDays(existing.duration_days);
            setMessage("An existing " + formatCommercialDuration(selectedSite?.templateId ?? "", existing.duration_days) + " checkout is ready for review. We have brought its order details into view; continue with that order instead of creating another.");
            setFocusExistingOrderReview(true);
          } else {
            setMessage("A different checkout is already pending for this website, but its details could not be loaded. Refresh payment history and do not start another payment until its status is confirmed.");
          }
        } else {
          setMessage(result.error ?? "Checkout could not be started.");
        }
        return;
      }
      // Show the server-confirmed catalogue price and any eligible personal discount before opening Razorpay.
      setPendingCheckout({
        response: result,
        amountInr: result.amount / 100,
        basePriceInr: result.basePriceInr,
        siteName: selectedSite.name,
        templateId: selectedSite.templateId,
        siteId: selectedSite.id,
        durationDays,
      });
      setMessage("Your order is ready. Review the confirmed amount below before continuing to secure payment.");
    } catch {
      await loadHistory();
      setMessage("Order preparation could not be confirmed. Payment has not been opened. Check payment history before trying again.");
    } finally {
      setLoading(false);
    }
  }

  async function checkExistingPendingOrder(order: BillingOrder) {
    if (loading || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry || pendingCheckout) return;
    setLoading(true);
    setMessage("Checking the existing payment with Razorpay. Do not pay again while its status is being confirmed.");
    try {
      const verification = await verifyPaymentOrder(order.id);
      if (!verification) {
        setMessage("The existing payment could not be checked. Do not pay again; check the same order again shortly.");
        return;
      }
      if (verification.result.status === "paid") {
        setVerifiedSiteId(order.site_id);
        setVerifiedPayment({
          orderId: order.id,
          paymentId: verification.result.paymentId ?? null,
          amountInr: order.amount_due_inr,
          durationDays: order.duration_days,
          siteId: order.site_id,
        });
        setMessage("Your previous payment is confirmed. No further payment is needed. We are checking the next step.");
        await completeVerifiedPayment(order.site_id, verification.result.publicationStatus);
        await loadHistory();
        return;
      }
      if (verification.result.status === "refunded") {
        setMessage(verification.result.error ?? "This payment was refunded. No further payment is needed.");
        await loadHistory();
        return;
      }
      if (verification.result.status === "retryable" || verification.result.status === "failed" || verification.result.status === "order_prepared") {
        setMessage("Razorpay confirms that the existing order has no captured payment. You can review that same order; no payment has been started.");
        await resumeExistingCheckout(order, true);
        return;
      }
      setMessage("We're checking your payment. Please don't pay again. Wait a few minutes, then check this same order again.");
    } catch {
      setMessage("We're checking your payment. Please don't pay again. Wait a few minutes, then check this same order again.");
    } finally {
      setLoading(false);
    }
  }

  async function resumeExistingCheckout(order: BillingOrder, afterReconciliation = false) {
    const site = sites.find((item) => item.id === order.site_id);
    if (!site || order.status !== "pending" || order.template_id !== site.templateId ||
        ![7, 30, 90, 180, 365].includes(order.duration_days) || (loading && !afterReconciliation) || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry || pendingCheckout) {
      setMessage("This checkout is no longer available to resume. Refresh payment history and check its latest status.");
      await loadHistory();
      return;
    }
    setLoading(true);
    setMessage("Recovering the existing order securely… Recovering it will not open payment automatically.");
    try {
      const response = await fetch("/api/billing/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: order.site_id, durationDays: order.duration_days, requestKey: checkoutRequestKey(order.site_id, order.duration_days) }),
        signal: AbortSignal.timeout(20_000),
      });
      const result = await response.json() as CheckoutResponse & { error?: string };
      if (response.ok && result.status === "paid" && result.siteId === order.site_id &&
          typeof result.orderId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.orderId)) {
        clearCheckoutRequestKey(order.site_id, order.duration_days);
        setVerifiedSiteId(order.site_id);
        setVerifiedPayment({ orderId: result.orderId, paymentId: result.paymentId ?? null, amountInr: result.amountInr ?? order.amount_due_inr, durationDays: order.duration_days, siteId: order.site_id });
        await completeVerifiedPayment(order.site_id, result.publicationStatus);
        setMessage(result.manualReviewRequired
          ? "Your original payment is confirmed and your purchase is being delivered. An additional charge is being reviewed separately. Do not pay again."
          : "Your previous payment was recovered successfully. Your website publication is being confirmed. No further payment is needed.");
        await loadHistory();
        return;
      }
      if (!response.ok || typeof result.orderId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(result.orderId) ||
          typeof result.razorpayOrderId !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(result.razorpayOrderId) ||
          !Number.isSafeInteger(result.amount) || result.amount <= 0 || !Number.isSafeInteger(result.basePriceInr) || result.basePriceInr <= 0 ||
          result.currency !== "INR" || !Number.isInteger(result.discountPercent) || result.discountPercent < 0 || result.discountPercent > 90 ||
          typeof result.expiresAt !== "string" || !Number.isFinite(Date.parse(result.expiresAt)) ||
          (result.mode !== "test" && result.mode !== "live") || typeof result.keyId !== "string" || !result.keyId.startsWith(result.mode === "live" ? "rzp_live_" : "rzp_test_")) {
        setMessage(result.error ?? "The existing checkout could not be safely recovered. No new payment was started.");
        await loadHistory();
        return;
      }
      setSiteId(site.id);
      setDurationDays(order.duration_days);
      const url = new URL(window.location.href);
      url.searchParams.set("site", site.id);
      url.searchParams.set("duration", String(order.duration_days));
      window.history.replaceState(window.history.state, "", url);
      setPendingCheckout({
        response: result,
        amountInr: result.amount / 100,
        basePriceInr: result.basePriceInr,
        siteName: site.name,
        templateId: site.templateId,
        siteId: site.id,
        durationDays: order.duration_days,
      });
      setMessage("Existing order recovered. Review its confirmed amount below before continuing to secure payment. Recovering it will not open payment automatically.");
    } catch {
      setMessage("The existing checkout could not be recovered. No payment was started; refresh payment history and try again.");    } finally {
      setLoading(false);
    }
  }

  async function confirmPublicWebsiteAvailable(siteId: string): Promise<string | null> {
    const publicPath = "/s/" + encodeURIComponent(siteId);
    try {
      const response = await fetch(publicPath, {
        cache: "no-store",
        headers: { Accept: "text/html" },
        signal: AbortSignal.timeout(12_000),
      });
      const finalUrl = new URL(response.url || publicPath, window.location.origin);
      const isExpectedPage = finalUrl.origin === window.location.origin && finalUrl.pathname.replace(/\/$/, "") === publicPath;
      const isHtml = (response.headers.get("content-type") ?? "").toLowerCase().includes("text/html");
      if (!response.ok || !isExpectedPage || !isHtml) return null;
      const html = await response.text();
      if (!html.trim()) return null;
      return new URL(publicPath, window.location.origin).toString();
    } catch {
      return null;
    }
  }

  async function checkPublicWebsiteAvailability() {
    if (!verifiedSiteId || publicationBusy) return;
    setPublicationBusy(true);
    setPublicationMessage("Checking that visitors can open your public website…");
    try {
      const availableUrl = await confirmPublicWebsiteAvailable(verifiedSiteId);
      if (availableUrl) {
        setPublishedUrl(availableUrl);
        setPublicationMessage("Your public website is available.");
      } else {
        setPublishedUrl("");
        setPublicationMessage("Your payment and publishing access are safe, but the public website is not responding yet. Check again shortly or open the editor to review publication. No new payment is needed.");
      }
    } finally {
      setPublicationBusy(false);
    }
  }

  async function publishVerifiedSite(siteId: string): Promise<void> {
    setPublishedUrl("");
    setPublicationMessage("Payment is verified. Publishing your saved website…");
    try {
      const readinessResponse = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publication-readiness", { cache: "no-store" });
      const readiness = await readinessResponse.json() as { canPublish?: boolean; draftRevision?: number; currentPublicationVersion?: number | null; blockers?: string[]; error?: string };
      if (!readinessResponse.ok || readiness.canPublish !== true || !Number.isSafeInteger(readiness.draftRevision) ||
          !(readiness.currentPublicationVersion === null || (Number.isSafeInteger(readiness.currentPublicationVersion) && Number(readiness.currentPublicationVersion) >= 0))) {
        setPublicationMessage(readiness.blockers?.join(" ") || readiness.error || "Payment is verified, but publication readiness needs attention. Your paid access is protected; open the editor to resolve the publication issue.");
        return;
      }
      const response = await fetch("/api/sites/" + encodeURIComponent(siteId) + "/publications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          expectedDraftRevision: readiness.draftRevision,
          expectedPublicationVersion: readiness.currentPublicationVersion,
        }),
      });
      const result = await response.json() as { ok?: boolean; publicUrl?: string; publication?: { publication_version?: number }; message?: string; error?: string };
      if (!response.ok || result.ok !== true || !result.publication?.publication_version || result.publicUrl !== "/s/" + siteId) {
        setPublicationMessage(result.message || result.error || "Payment is verified, but publication did not complete. Your paid access is safe; retry publication from the editor.");
        return;
      }
      const availableUrl = await confirmPublicWebsiteAvailable(siteId);
      if (!availableUrl) {
        setPublicationMessage("The publication was created, but the public website could not be reached yet. Your paid access is safe. Check availability again or retry from the editor; no new payment is needed.");
        return;
      }
      setPublishedUrl(availableUrl);
      setPublicationMessage("Your website is live and available to visitors.");
    } catch {
      setPublicationMessage("Payment is verified, but publication could not be confirmed. Your paid access is safe; open the editor and retry publication without paying again.");
    }
  }

  async function completeVerifiedPayment(siteId: string, publicationStatus?: string): Promise<void> {
    if (publicationStatus === "published" || publicationStatus === "already_published") {
      setPublicationBusy(true);
      setPublicationMessage("Publication is recorded. Checking that visitors can open your website…");
      try {
        const availableUrl = await confirmPublicWebsiteAvailable(siteId);
        if (availableUrl) {
          setPublishedUrl(availableUrl);
          setPublicationMessage("Your website is live and available to visitors.");
        } else {
          setPublishedUrl("");
          setPublicationMessage("A published version is recorded, but the public website is not responding yet. Your payment and access are safe. Check availability again; no new payment is needed.");
        }
      } finally {
        setPublicationBusy(false);
      }
      return;
    }
    setPublicationBusy(true);
    setPublicationMessage("Publishing your website…");
    try {
      await publishVerifiedSite(siteId);
    } finally {
      setPublicationBusy(false);
    }
  }

  async function retryPublication() {
    if (!verifiedSiteId || publicationBusy) return;
    await completeVerifiedPayment(verifiedSiteId);
  }

  async function verifyPaymentOrder(orderId: string): Promise<PaymentVerificationResult> {
    const existing = verificationInFlight.current.get(orderId);
    if (existing) return existing;

    const verification = (async (): Promise<PaymentVerificationResult> => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await fetch("/api/billing/orders/" + encodeURIComponent(orderId) + "/verify", {
          method: "POST",
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json().catch(() => null) as PaymentVerificationPayload | null;
        if (!result || typeof result !== "object" || typeof result.status !== "string") {
          return { ok: false, status: response.status, result: { error: "Payment status response was invalid. Do not pay again while it is checked." } };
        }
        return { ok: response.ok, status: response.status, result };
      } catch {
        return null;
      } finally {
        window.clearTimeout(timeout);
        verificationInFlight.current.delete(orderId);
      }
    })();

    verificationInFlight.current.set(orderId, verification);
    return verification;
  }
  function confirmCheckout() {
    if (!pendingCheckout || checkoutActive || paymentVerifying || publicationBusy) return;
    const Checkout = (window as RazorpayWindow).Razorpay;
    if (!Checkout) {
      setCheckoutReady(false);
      setMessage("Secure checkout did not load. Use Retry secure checkout, then continue with this same order.");
      return;
    }
    const pending = pendingCheckout;
    if (Date.parse(pending.response.expiresAt) <= Date.now()) {
      setPaymentVerifying(true);
      setMessage("This checkout has expired. We are checking Razorpay before allowing another attempt.");
      void (async () => {
        const verification = await verifyPaymentOrder(pending.response.orderId);
        if (verification?.result.status === "paid") {
          setPendingCheckout(null);
          setPaymentVerifying(false);
          setVerifiedSiteId(pending.siteId);
                setVerifiedPayment({ orderId: pending.response.orderId, paymentId: verification.result.paymentId ?? null, amountInr: pending.amountInr, durationDays: pending.durationDays, siteId: pending.siteId });
                await completeVerifiedPayment(pending.siteId, verification.result.publicationStatus);
          setMessage(pending.templateId === "tpl_gym_membership_manager_v1" ? "Payment verified. Your Gym Manager access is active. Website publication status is shown below." : "Payment verified. Your publishing access is active. The result below shows whether publication is complete or needs a retry.");
        } else if (verification?.result.status === "refunded") {
          setPendingCheckout(null);
          setPaymentVerifying(false);
          setMessage(verification.result.error ?? (pending.templateId === "tpl_gym_membership_manager_v1" ? "This payment was refunded. Gym Manager access was not granted." : "This payment was refunded. Publishing access was not granted."));
          await loadHistory();
        } else if (verification?.result.status === "retryable" || verification?.result.status === "failed") {
          setPendingCheckout(null);
          setPaymentVerifying(false);
          setMessage("Razorpay confirms that no payment was captured for the expired checkout. Review the existing order to prepare a safe retry.");
          await loadHistory();
        } else {
          setMessage(verification?.result.error ?? "The previous payment status is not confirmed. Do not pay again while it is unknown.");
        }
      })();
      return;
    }
    setCheckoutActive(true);
    setMessage("Opening secure payment…");
    try {
      const checkout = new Checkout({
        key: pending.response.keyId,
        amount: pending.response.amount,
        currency: pending.response.currency,
        name: "BringMyWeb",
        description: templateNames[pending.templateId] + " · " + formatCommercialDuration(pending.templateId, pending.durationDays),
        order_id: pending.response.razorpayOrderId,
        prefill: pending.response.customerEmail ? { email: pending.response.customerEmail } : undefined,
        notes: { billingOrderId: pending.response.orderId },
        theme: { color: "#4F46E5" },
        handler: () => {
          setCheckoutActive(false);
          setPaymentVerifying(true);
          setMessage("Payment submitted. We are verifying this exact Razorpay order with the server. Do not pay again.");
          void (async () => {
            for (let attempt = 0; attempt < 8; attempt += 1) {
              const verification = await verifyPaymentOrder(pending.response.orderId);
              if (verification?.result.status === "paid") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setVerifiedSiteId(pending.siteId);
                setVerifiedPayment({ orderId: pending.response.orderId, paymentId: verification.result.paymentId ?? null, amountInr: pending.amountInr, durationDays: pending.durationDays, siteId: pending.siteId });
                await completeVerifiedPayment(pending.siteId, verification.result.publicationStatus);
                setMessage(pending.templateId === "tpl_gym_membership_manager_v1" ? "Payment verified. Your Gym Manager access is active. Website publication status is shown below." : "Payment verified. Your publishing access is active. The result below shows whether publication is complete or needs a retry.");
                await loadHistory();
                return;
              }
              if (verification?.result.status === "refunded") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setMessage(verification.result.error ?? (pending.templateId === "tpl_gym_membership_manager_v1" ? "This payment was refunded. Gym Manager access was not granted." : "This payment was refunded. Publishing access was not granted."));
                await loadHistory();
                return;
              }
              if (verification?.result.status === "retryable" || verification?.result.status === "failed") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setMessage("Razorpay confirms that this checkout has no captured payment. You can review a new checkout.");
                await loadHistory();
                return;
              }
              if (attempt < 7) await new Promise((resolve) => setTimeout(resolve, 2000));
            }
            setMessage("Payment status is still unknown. Do not pay again. Use Check payment status or contact support with this order reference.");
          })();
        },
        modal: {
          ondismiss: () => {
            setCheckoutActive(false);
            setPaymentVerifying(true);
            setMessage("Checkout closed. We are checking the provider status before allowing another payment.");
            void verifyPaymentOrder(pending.response.orderId).then(async (verification) => {
              if (verification?.result.status === "paid") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setVerifiedSiteId(pending.siteId);
                setVerifiedPayment({ orderId: pending.response.orderId, paymentId: verification.result.paymentId ?? null, amountInr: pending.amountInr, durationDays: pending.durationDays, siteId: pending.siteId });
                await completeVerifiedPayment(pending.siteId, verification.result.publicationStatus);
                setMessage(pending.templateId === "tpl_gym_membership_manager_v1" ? "Payment verified. Your Gym Manager access is active. Website publication status is shown below." : "Payment verified. Publishing access is active. Website publication status is shown below.");
                await loadHistory();
              } else if (verification?.result.status === "refunded") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setMessage(verification.result.error ?? (pending.templateId === "tpl_gym_membership_manager_v1" ? "This payment was refunded. Gym Manager access was not granted." : "This payment was refunded. Publishing access was not granted."));
                await loadHistory();
              } else if (verification?.result.status === "retryable" || verification?.result.status === "failed") {
                setPendingCheckout(null);
                setPaymentVerifying(false);
                setMessage("Razorpay confirms that this checkout has no captured payment. You can review a new checkout.");
                await loadHistory();
              } else {
                setMessage(verification?.result.error ?? "Payment status is not confirmed. Do not pay again while it is unknown.");
              }
            });
          },
        },
      });
      checkout.open();
    } catch {
      setCheckoutActive(false);
      setMessage("Secure checkout could not open. Your order is preserved so you can retry without creating another order.");
    }
  }

  async function checkPaymentStatus() {
    if (!pendingCheckout || publicationBusy) return;
    setMessage("Checking this exact Razorpay order with the server…");
    const verification = await verifyPaymentOrder(pendingCheckout.response.orderId);
    if (!verification) {
      setMessage("A payment verification is already running or the server could not be reached. Do not pay again; check again shortly.");
      return;
    }
    if (verification.result.status === "paid") {
      setPendingCheckout(null);
      setPaymentVerifying(false);
      setVerifiedSiteId(pendingCheckout.siteId);
      setVerifiedPayment({ orderId: pendingCheckout.response.orderId, paymentId: verification.result.paymentId ?? null, amountInr: pendingCheckout.amountInr, durationDays: pendingCheckout.durationDays, siteId: pendingCheckout.siteId });
      await completeVerifiedPayment(pendingCheckout.siteId, verification.result.publicationStatus);
      setMessage(pendingCheckout.templateId === "tpl_gym_membership_manager_v1" ? "Payment verified. Your Gym Manager access is active. Website publication status is shown below." : "Payment verified. Publishing access is active. Website publication status is shown below. Continue to publication to confirm whether the website is live.");
      await loadHistory();
    } else if (verification.result.status === "refunded") {
      setPendingCheckout(null);
      setPaymentVerifying(false);
      setMessage(verification.result.error ?? (pendingCheckout.templateId === "tpl_gym_membership_manager_v1" ? "This payment was refunded. Gym Manager access was not granted." : "This payment was refunded. Publishing access was not granted."));
      await loadHistory();
    } else if (verification.result.status === "retryable" || verification.result.status === "failed") {
      setPendingCheckout(null);
      setPaymentVerifying(false);
      setMessage("Razorpay confirms that this checkout has no captured payment. You can review a new checkout.");
      await loadHistory();
    } else {
      setPaymentVerifying(true);
      setMessage(verification.result.error ?? "The payment is not confirmed yet. Do not pay again. Check again shortly.");
    }
  }

  return (
    <>
      <Script id={"razorpay-checkout-" + checkoutScriptAttempt} src="https://checkout.razorpay.com/v1/checkout.js" strategy="lazyOnload"
        onReady={() => setCheckoutReady(true)} onError={() => { setCheckoutReady(false); setMessage("Secure checkout could not load. Use the retry button to try loading it again."); }} />
      <main className="workspace-shell workspace-shell-light">
        <WorkspaceNavigation active="billing" accountLabel={accountLabel} />
        <section className="workspace-main">
          <header className="workspace-topbar workspace-topbar-light">
            <span>Workspace <span aria-hidden="true">/</span> Billing &amp; Plans</span>            <span className="workspace-secure"><i /> PRIVATE WORKSPACE</span>
          </header>
          <div className="workspace-content workspace-content-light billing-content">
            <div className="sites-page-heading">
              <div><p className="sites-eyebrow">PUBLISHING & ACCESS</p><h1>Billing &amp; Plans</h1>
                <p className="sites-subtitle">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Choose how long your gym website and management dashboard stay available." : "Purchase or renew publishing for each website independently."}</p></div>
              <div className="billing-heading-actions">{selectedSite ? <Link className="sites-secondary-button" href={returnTo || "/dashboard"}>{returnTo === "/dashboard" ? "Back to My Sites" : selectedSite.templateId === "tpl_gym_membership_manager_v1" ? "Back to Gym Manager" : "Back to website editor"}</Link> : null}<Link className="sites-secondary-button" href={"/pricing" + (siteId && selectedSite ? "?site=" + encodeURIComponent(siteId) + "&template=" + encodeURIComponent(selectedSite.templateId) + "&duration=" + durationDays : "")}>View all pricing</Link></div>
            </div>

            {siteSelectionNotice ? <p className="billing-notice" role="status">{siteSelectionNotice}</p> : null}
            {selectedSite ? <section className="billing-purchase-card billing-access-overview" aria-labelledby="billing-access-overview-title">
              <div className="billing-purchase-heading">
                <div><p className="sites-eyebrow">ACCOUNT OVERVIEW</p><h2 id="billing-access-overview-title">{selectedSite.name} · Current access</h2>
                  <p className="billing-section-copy">{selectedSite.templateId === "tpl_gym_membership_manager_v1" ? "Review the current Gym Manager subscription and any already-purchased future access." : "Review verified publishing access and any already-purchased future periods."}</p></div>
                <span className="billing-free-editing">{websiteAccessLabel(selectedSite)}</span>
              </div>
              <div className="billing-order-review">
                {selectedSite.accountComplimentaryPermanent && selectedSite.templateId !== "tpl_gym_membership_manager_v1"
                  ? <div><span>Access type</span><strong>Permanent complimentary access</strong></div>
                  : selectedSite.trialExpiresAt
                    ? <div><span>Trial expires</span><strong>{date(selectedSite.trialExpiresAt)}</strong></div>
                    : selectedSite.currentPublishingExpiresAt
                      ? <div><span>Current access expires</span><strong>{date(selectedSite.currentPublishingExpiresAt)}</strong></div>
                      : <div><span>Current access</span><strong>{selectedSite.status === "unknown" ? "Status unavailable" : "No active paid period confirmed"}</strong></div>}
                {websiteAccessLabel(selectedSite) === "Trial active" && selectedSite.trialExpiresAt && selectedSite.serverNow
                  ? <div><span>Free trial remaining</span><strong>{formatRemainingTime(selectedSite.trialExpiresAt, selectedSite.serverNow)}</strong></div>
                  : null}
                {typeof selectedSite.currentPublishingDaysRemaining === "number" && selectedSite.currentPublishingExpiresAt && selectedSite.serverNow
                  ? <div><span>Current access remaining</span><strong>{formatRemainingTime(selectedSite.currentPublishingExpiresAt, selectedSite.serverNow)}</strong></div>
                  : null}
                {selectedSite.upcomingPublishingPlans?.length
                  ? selectedSite.upcomingPublishingPlans.map((plan,index)=><div key={plan.startsAt + "-" + index}>
                      <span>Upcoming purchased access · {date(plan.startsAt)}</span>
                      <strong>{plan.durationDays ? formatCommercialDuration(selectedSite.templateId,plan.durationDays) : "Purchased period"} · {date(plan.expiresAt)}{typeof plan.amountInr==="number"?" · "+money(plan.amountInr)+" paid":""}</strong>
                    </div>)
                  : null}
              </div>
              {accessRemainingPercent !== null ? <div className={"billing-access-progress " + billingHistoryStyles.accessProgress} data-tone={accessProgressTone}>
                <div className={billingHistoryStyles.accessProgressTrack} role="progressbar" aria-label="Purchased access remaining" aria-valuemin={0} aria-valuemax={100} aria-valuenow={accessRemainingPercent}>
                  <span style={{ width: accessRemainingPercent + "%" }} />
                </div>
                <strong>{formatRemainingTime(selectedSite?.currentPublishingExpiresAt, selectedSite?.serverNow)}</strong>
                <small>Remaining purchased access · based on the server entitlement dates</small>
              </div> : null}
              <p className="billing-smallprint">No automatic renewal. Future access shown here is based only on saved entitlement records. Publishing changes during active access does not require another payment.</p>
            </section> : null}
            {selectedSiteComplimentary && selectedSite ? <section className="billing-purchase-card" aria-labelledby="billing-complimentary-title">
              <div className="billing-purchase-heading">
                <div><p className="sites-eyebrow">FREE PUBLISHING ACCESS</p><h2 id="billing-complimentary-title">Free publishing access</h2>
                  <p className="billing-section-copy">This account currently has complimentary publishing access. No payment is required while the entitlement remains active. Eligibility is checked again before each publication.</p></div>
                <span className="billing-free-editing">No payment required</span>
              </div>
              <div className="billing-order-review">
                <div><span>Selected website</span><strong>{selectedSite.name}</strong></div>
                <div><span>Publishing fee</span><strong>₹0</strong></div>
                <div className="billing-order-total"><span>Amount due</span><strong>₹0</strong></div>
              </div>
              <Link className="sites-primary-button billing-checkout-button" href={"/dashboard/sites/" + encodeURIComponent(selectedSite.id) + "/edit"}>Continue to editor</Link>
              <p className="billing-smallprint">Save your latest changes in the editor, then choose Publish. Complimentary access does not automatically publish the website or create its public link.</p>
            </section> : null}
            {planLoadError ? <section className="billing-notice" role="alert">
              <p>{planLoadError}</p>
              <button className="sites-secondary-button" type="button" disabled={plansLoading} onClick={() => void retryPlans()}>{plansLoading ? "Retrying…" : "Retry loading plans"}</button>
            </section> : !sites.length ? <section className="sites-empty-filter">
              <h2>Create a website first</h2><p>Choose a website template, then return here to choose its publishing plan.</p>
              <Link className="sites-primary-button" href="/templates">Browse templates</Link>
            </section> : selectedSiteComplimentary ? null : !availablePlans.length ? <p className="billing-notice" role="status">No publishing plans are currently available for this website. Please check again later.</p> : (
              <section className="billing-purchase-card" aria-labelledby="billing-purchase-title">
                <div className="billing-purchase-heading">
                  <div><p className="sites-eyebrow">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "GYM MANAGER ACCESS" : "PUBLISHING ACCESS"}</p><h2 id="billing-purchase-title">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Gym Manager access" : "Choose your website"}</h2>
                    <p className="billing-section-copy">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "One publishing purchase keeps your gym website and management dashboard available for the selected period. No member accounts or automatic renewals." : "Create and edit for free. Choose a publishing duration only when you are ready to go live."}</p></div>
                  <span className="billing-free-editing">Free editing</span>
                </div>
                {showSitePicker ? <div className="billing-site-picker" role="group" aria-label="Choose a website">
                  {sites.map((site) => <button key={site.id} type="button"
                    className={"billing-site-choice" + (site.id === siteId ? " is-selected" : "")}
                    disabled={loading || historyLoading || checkoutActive || paymentVerifying || Boolean(pendingCheckout) || Boolean(existingPendingOrder) || publicationBusy || publicationNeedsRetry} aria-pressed={site.id === siteId} onClick={() => { setSiteId(site.id); setShowSitePicker(false); setMessage(""); const url = new URL(window.location.href); url.searchParams.set("site", site.id); window.history.replaceState(window.history.state, "", url); }}>
                    <span className="billing-site-choice__icon" aria-hidden="true">{site.templateId === "tpl_biostudio_v1" ? "🎨" : site.templateId === "tpl_skillbridge_education_v1" ? "📚" : site.templateId === "tpl_gym_membership_manager_v1" ? "🏋️" : "🚗"}</span>
                    <span className="billing-site-choice__body"><strong>{site.name}</strong><small>{templateNames[site.templateId] ?? "Website"}</small></span>
                    <span className={"billing-site-state " + (site.status === "published" ? "is-published" : "is-draft")}>{websiteAccessLabel(site)}</span>
                  </button>)}
                </div> : selectedSite ? <div className="billing-confirmation" aria-label="Selected website">
                  <div><span>Selected website</span><strong>{selectedSite.name}</strong></div>
                  <div><span>Website status</span><strong>{websiteAccessLabel(selectedSite)}</strong></div>
                  <button className="sites-secondary-button" type="button" disabled={loading || checkoutActive || paymentVerifying || Boolean(pendingCheckout) || Boolean(existingPendingOrder) || publicationBusy || publicationNeedsRetry} onClick={() => setShowSitePicker(true)}>Change website</button>
                </div> : null}
                {(checkoutActive || paymentVerifying || pendingCheckout || existingPendingOrder || publicationBusy || publicationNeedsRetry) ? <p className="billing-smallprint" role="status">Website selection is temporarily locked while this order or publication is being confirmed. This keeps the payment attached to the correct website and prevents an accidental second checkout.</p> : null}
                <p className="billing-smallprint">“Published” means a saved publication exists; current public access is checked separately before publishing or renewal.</p>
                {existingPendingOrder && !pendingCheckout ? <section ref={existingOrderReviewRef} tabIndex={-1} className="billing-confirmation" aria-labelledby="billing-existing-order-title">
                  <p className="sites-eyebrow">EXISTING CHECKOUT · REVIEW REQUIRED</p>
                  <h3 id="billing-existing-order-title">You have an unfinished payment</h3>
                  <div><span>Website</span><strong>{selectedSite?.name ?? "Selected website"}</strong></div>
                  <div><span>Pending duration</span><strong>{formatCommercialDuration(selectedSite?.templateId ?? "", existingPendingOrder.duration_days)}</strong></div>
                  <div><span>Order amount</span><strong>{money(existingPendingOrder.amount_due_inr)}</strong></div>
                  <p>Review this existing order before choosing another duration. We check Razorpay first so a captured payment is never presented as a new checkout.</p>
                  <button className="sites-secondary-button billing-checkout-button" type="button"
                    disabled={loading || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry || Boolean(pendingCheckout)}
                    onClick={() => void checkExistingPendingOrder(existingPendingOrder)}>
                    {loading ? "Checking existing payment…" : "Check payment status · Do not pay again"}
                  </button>
                </section> : null}
                <div className="billing-duration-heading"><div><p className="sites-eyebrow">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "SUBSCRIPTION DURATION" : "PUBLISHING DURATION"}</p><h3>{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Choose your subscription" : "Choose how long to publish"}</h3></div><span>One-time payment · No auto-renewal</span></div>
                <div className="billing-duration-grid" role="group" aria-label={selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Access duration" : "Publishing duration"}>
                  {availableDurations.map((days) => {
                    const plan = availablePlans.find((item) => item.templateId === selectedSite?.templateId && item.durationDays === days);
                    return <button key={days} type="button"
                      className={"billing-duration-choice" + (durationDays === days ? " is-selected" : "")}
                      disabled={!plan || loading || historyLoading || checkoutActive || paymentVerifying || Boolean(pendingCheckout) || Boolean(existingPendingOrder) || publicationBusy || publicationNeedsRetry} aria-pressed={durationDays === days} onClick={() => { setDurationDays(days); setMessage(""); const url = new URL(window.location.href); url.searchParams.set("duration", String(days)); window.history.replaceState(window.history.state, "", url); }}>
                      <span>{formatCommercialDuration(selectedSite?.templateId ?? "", days)}</span>
                      <strong>{plan ? money(plan.priceInr) : "Unavailable"}</strong>
                      {plan ? <small>{money(plan.priceInr / days)} / day</small> : null}
                    </button>;
                  })}
                </div>
                {selectedPlan && !pendingCheckout && !existingPendingOrder ? <div className="billing-order-review">
                  <div><span>{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Subscription" : "Selected plan"}</span><strong>{templateNames[selectedPlan.templateId]} · {formatCommercialDuration(selectedPlan.templateId, durationDays)}</strong></div>
                  <div><span>{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Subscription price" : "Publishing price"}</span><strong>{money(selectedPlan.priceInr)}</strong></div>
                  <div className="billing-plan-benefits" aria-label="Included plan limits">
                    {selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? <>
                      <div><span>Gym website and dashboard</span><strong>Included</strong></div>
                      <div><span>QR member registration</span><strong>Included</strong></div>
                      <div><span>Membership and renewal management</span><strong>Included</strong></div>
                      <div><span>Manual payment records</span><strong>Included</strong></div>
                      <div><span>WhatsApp communication</span><strong>Owner-sent messages</strong></div>
                    </> : null}
                    <div><span>Images and file storage</span><strong>{selectedPlan.limits.storageMb} MB</strong></div>
                    {selectedPlan.limits.productsOrServices !== null ? <div><span>Items you can list</span><strong>{selectedPlan.limits.productsOrServices}</strong></div> : null}
                    {selectedPlan.limits.courses !== null ? <div><span>Courses</span><strong>{selectedPlan.limits.courses}</strong></div> : null}
                    {selectedPlan.limits.faculty !== null ? <div><span>Faculty</span><strong>{selectedPlan.limits.faculty}</strong></div> : null}
                    {selectedPlan.limits.enquiriesPer30Days !== null ? <div><span>Customer enquiries</span><strong>{selectedPlan.limits.enquiriesPer30Days} per 30 days</strong></div> : null}
                    {selectedPlan.limits.enquiriesMode === "whatsapp-based" ? <div><span>Customer contact</span><strong>WhatsApp-based</strong></div> : selectedPlan.limits.enquiriesMode === "in-app" ? <div><span>Customer contact</span><strong>Website enquiry form · fair-use limit</strong></div> : null}
                    {selectedPlan.limits.bookingRequestsPer30Days !== null ? <div><span>Booking requests</span><strong>{selectedPlan.limits.bookingRequestsPer30Days} every 30 days</strong></div> : null}
                  </div>
                  <p>There is no automatic first-purchase discount. The final amount is confirmed by the server.</p>
                </div> : !pendingCheckout && !existingPendingOrder ? <p className="billing-notice">This plan is not currently available.</p> : null}
                {!existingPendingOrder && !pendingCheckout ? <button className="sites-primary-button billing-checkout-button" type="button"
                  disabled={!selectedPlan || loading || historyLoading || checkoutActive || paymentVerifying || publicationBusy || publicationNeedsRetry} onClick={() => void startCheckout()}>
                  {historyLoading ? "Checking existing orders…" : loading ? "Preparing order…" : checkoutActive ? "Checkout is open…" : paymentVerifying ? "Verifying payment…" : publicationBusy ? "Publishing website…" : selectedPlan ? "Review order" : "Select an available plan"}
                </button> : null}
                <p className="billing-smallprint">{selectedSite?.templateId === "tpl_gym_membership_manager_v1" ? "Your member and payment records remain private to your gym. Payment is verified securely before access changes." : "Your website and saved content remain yours after publishing access expires. Payment is verified securely before access changes."}</p>
                {!checkoutReady ? <button className="billing-refund-button" type="button" onClick={() => { setCheckoutReady(false); setCheckoutScriptAttempt((attempt) => attempt + 1); setMessage("Retrying secure checkout…"); }}>Retry secure checkout</button> : null}
                {paymentVerifying && pendingCheckout ? <section className="billing-payment-processing" role="status" aria-live="polite">
                  <span className="billing-payment-processing__mark" aria-hidden="true">…</span>
                  <p className="sites-eyebrow">PAYMENT PROCESSING</p>
                  <h3>We are verifying your payment</h3>
                  <p>Your order for {pendingCheckout.siteName} is waiting for server confirmation. Do not start another payment. Your website is not considered live until publication is confirmed separately.</p>
                  <button className="sites-secondary-button" type="button" onClick={() => void checkPaymentStatus()}>Check payment status</button>
                </section> : pendingCheckout ? <section className="billing-confirmation" aria-labelledby="billing-confirmation-title">
                  <p className="sites-eyebrow">ORDER REVIEW · BEFORE PAYMENT</p>
                  <h3 id="billing-confirmation-title">Review your publishing order</h3>
                  <div><span>Website</span><strong>{pendingCheckout.siteName}</strong></div>
                  <div><span>{pendingCheckout.templateId === "tpl_gym_membership_manager_v1" ? "Access duration" : "Publishing duration"}</span><strong>{formatCommercialDuration(pendingCheckout.templateId, pendingCheckout.durationDays)}</strong></div>
                  <div><span>Plan price</span><strong>{money(pendingCheckout.basePriceInr)}</strong></div>
                  {pendingCheckout.amountInr < pendingCheckout.basePriceInr ? <div><span>Personal offer savings</span><strong>Save {money(pendingCheckout.basePriceInr - pendingCheckout.amountInr)}{pendingCheckout.response.discountPercent > 0 ? " · " + pendingCheckout.response.discountPercent + "% off" : ""}</strong></div> : null}
                  <div className="billing-confirmation-total"><span>Payable now</span><strong>{money(pendingCheckout.amountInr)}</strong></div>
                  <p>One-time payment. No automatic renewal. Your order amount is confirmed; payment is verified only after you complete secure checkout.</p>
                  <button className="sites-primary-button billing-checkout-button" type="button" disabled={checkoutActive || paymentVerifying || publicationBusy} onClick={confirmCheckout}>
                    {checkoutActive ? "Secure checkout is open…" : paymentVerifying ? "Payment verification in progress…" : "Continue to secure payment · " + money(pendingCheckout.amountInr)}
                  </button>
                  <button className="billing-refund-cancel" type="button" disabled={checkoutActive || paymentVerifying} onClick={() => { setPendingCheckout(null); setMessage("Order review closed. If you already paid, check your payment status before trying again."); }}>Cancel order review</button>
                </section> : null}
                {message ? <p className="billing-notice" role="status">{message}</p> : null}
                {verifiedSiteId && verifiedPayment ? <section className="billing-confirmation billing-payment-success" role="region" aria-labelledby="billing-payment-success-title">
                  <p className="sites-eyebrow">PAYMENT SUCCESSFUL</p>
                  <h3 id="billing-payment-success-title">Payment verified · {money(verifiedPayment.amountInr)}</h3>                  {sites.find((site) => site.id === verifiedPayment.siteId)?.templateId === "tpl_gym_membership_manager_v1"
                    ? <p>{sites.find((site) => site.id === verifiedPayment.siteId)?.name ?? "Your gym"} · {formatCommercialDuration("tpl_gym_membership_manager_v1", verifiedPayment.durationDays)} of Gym Manager and public website access</p>
                    : <p>{sites.find((site) => site.id === verifiedPayment.siteId)?.name ?? "Your website"} · {formatCommercialDuration(sites.find((site) => site.id === verifiedPayment.siteId)?.templateId ?? "", verifiedPayment.durationDays)} publishing plan</p>}
                  <p>Order reference: {verifiedPayment.orderId} <button className="billing-refund-button" type="button" onClick={() => void copyReference(verifiedPayment.orderId, "Order reference")}>Copy</button></p>
                  <p>Payment reference: {verifiedPayment.paymentId ?? "Available in payment history"} {verifiedPayment.paymentId ? <button className="billing-refund-button" type="button" onClick={() => void copyReference(verifiedPayment.paymentId!, "Payment reference")}>Copy</button> : null}</p>
                  {verifiedPayment.accessStartsAt && verifiedPayment.accessExpiresAt ? <p>Purchased access: {date(verifiedPayment.accessStartsAt)} – {date(verifiedPayment.accessExpiresAt)}</p> : null}
                  {publicationMessage ? <p role="status">{publicationMessage}</p> : null}
                  <p>{publishedUrl ? "Your website is live and ready to share." : sites.find((site) => site.id === verifiedPayment.siteId)?.publishedVersion ? "A published version is recorded. Check public availability below before sharing the link." : "Your payment and publishing access are confirmed. If publication is still pending, retry it here without making another payment."}</p>
                  {publishedUrl ? <div><a className="sites-primary-button billing-checkout-button" href={publishedUrl} target="_blank" rel="noopener noreferrer">View published website ↗</a><p>Website address: <code>{publishedUrl}</code></p><button className="sites-secondary-button" type="button" onClick={() => void copyReference(publishedUrl, "Website link")}>Copy website link</button></div> : sites.find((site) => site.id === verifiedPayment.siteId)?.publishedVersion ? <div><button className="sites-primary-button billing-checkout-button" type="button" disabled={publicationBusy} onClick={() => void checkPublicWebsiteAvailability()}>{publicationBusy ? "Checking website…" : "Check public website"}</button><Link className="sites-secondary-button" href="/dashboard/sites">Manage website in My Sites</Link><Link className="sites-secondary-button" href={returnTo === "/dashboard/sites/" + verifiedSiteId + "/edit" ? returnTo : "/dashboard/sites/" + encodeURIComponent(verifiedSiteId) + "/edit"}>Open editor</Link></div> : <div><button className="sites-primary-button billing-checkout-button" type="button" disabled={publicationBusy} onClick={() => void retryPublication()}>{publicationBusy ? "Publishing website…" : "Publish website — no new payment"}</button><Link className="sites-secondary-button" href={returnTo === "/dashboard/sites/" + verifiedSiteId + "/edit" ? returnTo : "/dashboard/sites/" + encodeURIComponent(verifiedSiteId) + "/edit"}>Fix website details</Link></div>}
                  {copyFeedback ? <p role="status">{copyFeedback}</p> : null}
                  {sites.find((site) => site.id === verifiedPayment.siteId)?.templateId === "tpl_gym_membership_manager_v1"
                    ? <Link className="sites-secondary-button" href={"/dashboard/sites/" + encodeURIComponent(verifiedPayment.siteId) + "/gym"}>Open Gym Manager</Link>
                    : null}
                </section> : null}
              </section>
            )}

            <section className="billing-history-section" aria-labelledby="billing-trial-history-title">
              <h2 id="billing-trial-history-title">Free trial history</h2>
              {trialHistoryLoading && !trials.length ? <p>Loading trial history…</p> : null}
              {!trialHistoryAvailable ? <div className="billing-notice" role="alert"><p>Trial history is temporarily unavailable. {trials.length ? "Previously loaded trial records are still shown." : "Please try again to see your trial history."}</p><button className="billing-refund-button" type="button" onClick={() => { setTrialHistoryLoading(true); void loadTrialHistory(); }}>Retry trial history</button></div> : null}
              {trials.length ? (
                <div className={billingHistoryStyles.historyTableWrap}>
                  <table className={billingHistoryStyles.historyTable}>
                    <thead><tr><th>Website</th><th>Template</th><th>Amount</th><th>Activated</th><th>Expiry</th><th>Trial status</th><th>Current access</th></tr></thead>
                    <tbody>{trials.map((trial) => <tr key={trial.id}>
                      <td data-label="Website">{trial.site_name}{trial.site_name_snapshot_source === "migration_backfill" ? <small>Website name recovered during migration</small> : trial.site_name_snapshot_source === "deleted_fallback" ? <small>Original website no longer available</small> : null}</td>
                      <td data-label="Template">{templateNames[trial.template_id] ?? "Other template"}</td>
                      <td data-label="Amount">Free trial</td>
                      <td data-label="Activated">{date(trial.activated_at)}</td>
                      <td data-label="Expiry">{date(trial.expires_at)}</td>
                      <td data-label="Trial status"><span className={"billing-status billing-status--" + trial.status}>{trial.status === "active" ? "Trial active" : trial.status === "expired" ? "Trial expired" : "Trial status unavailable"}</span></td><td data-label="Current access">{statusLabel(trial.current_entitlement_status)}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              ) : trialHistoryAvailable && !trialHistoryLoading ? <p>No free trials have been activated yet. Your trial starts only when your first website publication succeeds.</p> : null}
              {trialHistoryNextOffset !== null ? <div className="billing-load-more"><button className="billing-refund-button" type="button" disabled={trialHistoryLoadingMore} onClick={() => void loadMoreTrials()}>{trialHistoryLoadingMore ? "Loading more trials…" : "Show more trials"}</button>{trialHistoryMoreError ? <p className="billing-notice" role="alert">{trialHistoryMoreError}</p> : null}</div> : null}
            </section>

            <section className="billing-history-section" aria-labelledby="billing-history-title">
              <h2 id="billing-history-title">Payment history</h2>
              {historyError ? <div className="billing-notice" role="alert"><p>{historyError}</p>{historyError.includes("sign-in session expired") ? <Link className="billing-refund-button" href="/login?next=%2Fdashboard%2Fbilling">Sign in again</Link> : <button className="billing-refund-button" type="button" onClick={() => { if (ordersNextCursor !== null && orders.length) void loadMoreOrders(); else { setHistoryLoading(true); void loadHistory(); } }}>Retry loading payment history</button>}</div> : null}
              {orders.length ? <div className={billingHistoryStyles.toolbar}>
                <label className={billingHistoryStyles.control}>Search transactions<input type="search" value={paymentSearch} onChange={(event) => setPaymentSearch(event.target.value)} placeholder="Website, order or payment reference"/></label>
                <label className={billingHistoryStyles.control}>Payment status<select value={paymentStatusFilter} onChange={(event) => setPaymentStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="paid">Paid</option><option value="pending">Pending</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="refunded">Refunded</option></select></label>
                <label className={billingHistoryStyles.control}>From date<input type="date" value={paymentDateFrom} max={paymentDateTo || undefined} onChange={(event) => setPaymentDateFrom(event.target.value)}/></label>
                <label className={billingHistoryStyles.control}>To date<input type="date" value={paymentDateTo} min={paymentDateFrom || undefined} onChange={(event) => setPaymentDateTo(event.target.value)}/></label>
                <span className={billingHistoryStyles.count}>{filteredOrders.length} of {orders.length} loaded</span><button className="billing-refund-button" type="button" onClick={exportPaymentHistory}>Export loaded CSV</button>
              </div> : null}
              {historyLoading && !orders.length ? <p>Loading payment history…</p> : orders.length ? filteredOrders.length ? <div className="billing-history-table-wrap">
                <table className="billing-history-table">
                  <thead><tr><th>Website</th><th>Plan</th><th>Amount</th><th>Status</th><th>Payment date</th><th>Payment mode</th><th>Razorpay payment reference</th><th>Refund eligibility</th><th>Receipt</th></tr></thead>
                  <tbody>{filteredOrders.map((order) => <tr key={order.id}>
                    <td data-label="Website">{order.site_name_snapshot || sites.find((site) => site.id === order.site_id)?.name || "Website"}{order.site_name_snapshot_source === "migration_backfill" ? <small>Website name recovered during migration</small> : null}</td>
                    <td data-label="Plan">{templateNames[order.template_id] ?? "Website"} · {formatCommercialDuration(order.template_id, order.duration_days)}
                      <small>{order.access_period_available && order.access_starts_at && order.access_expires_at ? "Access: " + date(order.access_starts_at) + " – " + date(order.access_expires_at) : "Purchased access dates unavailable"}</small>
                    </td>
                    <td data-label={order.status === "paid" || order.status === "refunded" ? "Amount paid" : "Amount due"}>{order.status === "paid" || order.status === "refunded" ? money(order.amount_due_inr) : "Not paid · " + money(order.amount_due_inr) + " due"}</td>
                    <td data-label="Status"><span className={"billing-status billing-status--" + order.status}>{statusLabel(order.status)}</span></td>
                    <td data-label="Payment date">{order.paid_at ? date(order.paid_at) : order.status === "pending" && order.expires_at ? "Created " + date(order.created_at) + " · expires " + date(order.expires_at) : "Created " + date(order.created_at)}</td>
                    <td data-label="Payment mode">{order.payment_mode === "test" ? "Test Mode" : order.payment_mode === "live" ? "Live Mode" : order.payment_mode === "mixed" ? "Mixed · review required" : "Mode not recorded"}</td>
                    <td data-label="Razorpay payment reference"><span>{order.razorpay_payment_id ?? "Not available"}</span>{order.razorpay_payment_id ? <button className="billing-refund-button" type="button" onClick={() => void copyReference(order.razorpay_payment_id!, "Payment reference")}>Copy payment reference</button> : null}<small>Order: {order.id}</small><button className="billing-refund-button" type="button" onClick={() => void copyReference(order.id, "Order reference")}>Copy order reference</button></td>
                    <td data-label="Refund">
                      {(() => {
                        const refund = order.refund_request ?? refunds.find((item) => item.billing_order_id === order.id);
                        if (!order.refund_status_available) return <span>Refund status unavailable · refresh before requesting</span>;
                        if (refund) return <span className={"billing-status billing-status--" + refund.status}>{statusLabel(refund.status)}</span>;
                        if (order.status !== "paid") return "—";
                        if (refundOrderId !== order.id) return <><button className="billing-refund-button" type="button" ref={refundTriggerRef} onClick={() => { setRefundOrderId(order.id); setRefundReason(""); setRefundMobile(""); setRefundMessage(""); }}>{order.refund_window_eligible ? "Request refund" : "Request exception"}</button>{!order.refund_window_eligible ? <small>{order.refund_window_reason ?? "Outside the standard 72-hour window; owner discretion required."}{order.refund_deadline_at ? " Deadline: " + date(order.refund_deadline_at) : ""}</small> : null}</>;
                        return <span>Refund form open</span>;
                      })()}
                    </td>
                    <td data-label="Receipt">{order.status === "paid" || order.status === "refunded" ? <a className="billing-refund-button" href={"/api/billing/orders/" + encodeURIComponent(order.id) + "/receipt"} download>Download receipt</a> : "Available after payment"}</td>
                  </tr>)}</tbody>
                </table>
              </div> : <p>No transactions match this search or status filter.</p> : historyError ? null : <p>No payment records yet. You can edit your website without a publishing subscription; purchase access only when you are ready to publish.</p>}
              {copyFeedback && !verifiedPayment ? <p className="billing-notice" role="status">{copyFeedback}</p> : null}
              {ordersNextCursor ? <div className="billing-load-more"><button className="billing-refund-button" type="button" disabled={ordersLoadingMore} onClick={() => void loadMoreOrders()}>{ordersLoadingMore ? "Loading payment history…" : ordersMoreError ? "Retry loading more" : "Load more payment history"}</button>{ordersMoreError ? <p className="billing-notice" role="alert">{ordersMoreError}</p> : null}</div> : null}
              {refundOrderId ? <div className="billing-refund-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeRefundDialog() }}>
                <section ref={refundDialogRef} tabIndex={-1} className="billing-refund-dialog" role="dialog" aria-modal="true" aria-labelledby="billing-refund-dialog-title" onKeyDown={(event) => { if (event.key === "Escape") closeRefundDialog() }}>
                  <p className="sites-eyebrow">PAYMENT SUPPORT</p>
                  <h3 id="billing-refund-dialog-title">Request a refund</h3>
                  <small>Full order reference: <code>{refundOrderId}</code> <button className="billing-refund-button" type="button" onClick={() => void copyReference(refundOrderId, "Order reference")}>Copy</button></small>
                  <p>{selectedRefundOrder ? selectedRefundOrder.site_name_snapshot || sites.find((site) => site.id === selectedRefundOrder.site_id)?.name || "Website" : "Website details unavailable"} · Order {refundOrderId.slice(0, 8)} · {selectedRefundOrder ? money(selectedRefundOrder.amount_due_inr) : "Order details unavailable"}</p>
                  {selectedRefundOrder ? <p>Plan amount: {money(selectedRefundOrder.base_price_inr)} · Discount: {money(selectedRefundOrder.base_price_inr - selectedRefundOrder.amount_due_inr)} · Requested amount: {money(selectedRefundOrder.amount_due_inr)}</p> : <p role="alert">The verified order amount could not be loaded. Refresh payment history before submitting.</p>}
                  <form className="billing-refund-form" onSubmit={(event) => { event.preventDefault(); if (selectedRefundOrder) void submitRefund(refundOrderId); }}>                    <label htmlFor="billing-refund-country">Country code</label>
                    <select id="billing-refund-country" value={refundCountryCode} onChange={(event) => setRefundCountryCode(event.target.value)}>
                      <option value="+91">India (+91)</option><option value="+1">United States / Canada (+1)</option><option value="+44">United Kingdom (+44)</option><option value="+971">United Arab Emirates (+971)</option><option value="+61">Australia (+61)</option>
                    </select>
                    <label htmlFor="billing-refund-mobile">Mobile number</label>
                    <input id="billing-refund-mobile" type="tel" inputMode="tel" autoComplete="tel-national" maxLength={24} required value={refundMobile}
                      onChange={(event) => setRefundMobile(event.target.value)} placeholder="Mobile number" aria-describedby="billing-refund-mobile-help"/>
                    <small id="billing-refund-mobile-help">If you enter a number beginning with +, its country code is used instead of the selection.</small>
                    {refundMobile && (refundMobile.replace(/[^0-9]/g, "").length < 8 || refundMobile.replace(/[^0-9]/g, "").length > 15) ? <small role="alert">Enter a mobile number containing 8 to 15 digits.</small> : null}
                    <label htmlFor="billing-refund-reason">Why are you requesting a refund?</label>
                    <textarea id="billing-refund-reason" value={refundReason} minLength={10} maxLength={1000} required
                      onChange={(event) => setRefundReason(event.target.value)} placeholder="Explain your request (at least 10 characters)…" aria-describedby="billing-refund-reason-help"/>
                    <small id="billing-refund-reason-help">{refundReason.trim().length < 10 ? (10 - refundReason.trim().length) + " more characters needed · " : ""}{refundReason.length}/1000 characters.</small>
                    {refundReason.trim().length > 0 && refundReason.trim().length < 10 ? <small role="alert">Please provide at least 10 characters so the owner can review the request.</small> : null}
                    <p>Requests submitted within 72 hours follow the standard refund window. Later requests may be submitted as exceptions for owner discretion, but approval is not guaranteed. If approved, the refund is processed separately and access changes only after completion is recorded.</p>
                    {refundMessage ? <p role="alert">{refundMessage}</p> : null}
                    <div className="billing-refund-dialog-actions">
                      <button className="billing-refund-cancel" type="button" disabled={refundSubmitting} onClick={closeRefundDialog}>Cancel</button>
                      <button className="billing-refund-button" type="submit" disabled={refundSubmitting || refundReason.trim().length < 10 || refundMobile.replace(/[^0-9]/g, "").length < 8 || refundMobile.replace(/[^0-9]/g, "").length > 15}>
                        {refundSubmitting ? "Submitting…" : "Submit refund request"}
                      </button>
                    </div>
                  </form>
                </section>
              </div> : null}
              <section className="billing-refund-history" aria-labelledby="billing-refund-history-title">
                <h3 id="billing-refund-history-title">Refund requests</h3>
                {refundHistoryLoading && !refunds.length ? <p>Loading refund history…</p> : null}{refundHistoryError ? <div className="billing-notice" role="alert"><p>{refundHistoryError}</p><button className="billing-refund-button" type="button" onClick={() => { if (refundsNextOffset !== null && refunds.length) void loadMoreRefunds(); else void loadRefundHistory(); }}>Retry refund history</button></div> : null}{refunds.length ? <div className="billing-refund-history-list">{refunds.map((refund) => (
                  <article className="billing-refund-history-card" key={refund.id}>
                    <div><strong>{money(refund.amount_inr)}</strong><span>{date(refund.created_at)}</span></div>
                    <span className={"billing-status billing-status--" + refund.status}>{statusLabel(refund.status)}</span>
                    {refund.refund_window_eligible === false ? <small>Late request · owner exception review required</small> : null}
                    <p><strong>{refund.site_name_snapshot || "Website identity unavailable"}</strong>{refund.site_name_snapshot_source === "migration_backfill" ? <small>Website name recovered during migration</small> : null}{refund.template_id ? " · " + (templateNames[refund.template_id] ?? "Website") : ""}{refund.duration_days ? " · " + formatCommercialDuration(refund.template_id ?? "",refund.duration_days) : ""}</p>
                    <details className="billing-refund-reason"><summary>View request reason</summary><p>{refund.reason}</p></details>
                    {refund.review_note ? <small>Owner update: {refund.review_note}{refund.reviewed_at ? " · " + date(refund.reviewed_at) : ""}</small> : null}
                    {refund.completed_at ? <small>Refund completed: {date(refund.completed_at)}</small> : null}
                    {refund.refund_reference ? <small>Refund reference: <code>{refund.refund_reference}</code> <button className="billing-refund-button" type="button" onClick={() => void copyReference(refund.refund_reference!, "Refund reference")}>Copy</button></small> : null}
                  </article>
                ))}</div> : refundsNextOffset === null && !refundHistoryError && !refundHistoryLoading ? <p>No refund requests yet.</p> : null}
              </section>
              {refundsNextOffset !== null ? <button className="sites-secondary-button" type="button" disabled={refundsLoadingMore} onClick={() => void loadMoreRefunds()}>{refundsLoadingMore ? "Loading…" : "Load more refund history"}</button> : null}
              {refundMessage ? <p className="billing-notice" role="status">{refundMessage}</p> : null}
              <p className="billing-smallprint">Requests made within 72 hours follow the standard refund review window. Later requests may be submitted for owner discretion, but approval is not guaranteed. Every request is reviewed by the BringMyWeb owner; approval is not automatic. Approved refunds are processed separately, and access changes only after completion is recorded.</p>
            </section>
          </div>
        </section>
      </main>
    </>
  );
}