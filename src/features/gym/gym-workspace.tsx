"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import "./gym-workspace.css";
import { SiteTrialCountdown } from "@/features/sites/site-trial-countdown";
import { buildWhatsAppHref, getWhatsAppActionState } from "@/features/gym/whatsapp";

type Profile = { site_id: string; gym_name: string; whatsapp_number: string; email: string; location: string };
type Plan = { id: string; name: string; duration_months: number; price_inr: number; is_active: boolean };
type Member = { id: string; name: string; whatsapp_number: string; email: string; location: string; whatsapp_consent: boolean; whatsapp_general_consent?: boolean; whatsapp_marketing_consent?: boolean; created_at: string; membership_summary_available?: boolean; membership_summary?: { membership_id: string; plan_id: string; starts_on: string; expires_on: string; created_at: string; membership_count: number; plan_name_snapshot: string | null; duration_months_snapshot: number | null } | null };
type Payment = { id: string; member_id: string; plan_id: string; amount_inr: number; plan_name_snapshot: string; duration_months_snapshot: number; payment_method: string; status: "paid" | "pending" | "cancelled"; note: string; requested_starts_on?: string | null; created_at: string; paid_at: string | null; cancelled_at?: string | null; member?: { name: string } | null; plan?: { name: string } | null };
type PaymentPreview = { memberId: string; planId: string; requestedStartsOn: string; starts_on: string; expires_on: string; amount_inr: number; duration_months: number; current_expires_on: string | null };
type Membership = { id: string; member_id: string; plan_id: string; payment_id: string | null; starts_on: string; expires_on: string; created_at: string; plan_name_snapshot?: string; duration_months_snapshot?: number; latest_reminder_at?: string | null; reminder_metadata_available?: boolean };
type Reminder = { id: string; member_id: string; membership_id: string; reminder_type: string; recorded_at: string; member_name?: string };
type CommunicationType = "welcome" | "payment_reminder" | "renewal_reminder" | "announcement" | "holiday" | "membership_offer" | "custom";
type Communication = { id: string; member_id: string; message_type: CommunicationType; message_text: string; recorded_at: string; member_name?: string };
type ExpiryRow = { member_id: string; member_name: string; whatsapp_number: string; email: string; location: string; whatsapp_consent: boolean; member_created_at: string; membership_id: string; plan_id: string; payment_id: string; starts_on: string; expires_on: string; membership_created_at: string; days_remaining: number; total_count: number; latest_reminder_at?: string | null; reminder_metadata_available?: boolean };
type ExpiryRecord = { member: Member; item: Membership; days: number };
type FinancialSummary = { paid_total_inr: number; paid_month_total_inr: number; paid_count: number; pending_total_inr: number; pending_count: number; total_payment_count: number };
type FilteredPaymentTotals = { paidInr: number; pendingInr: number; cancelledInr: number; count: number };
const GYM_COLLECTION_PAGE_SIZE = 50;
const GYM_REMINDER_PAGE_SIZE = 100;
const PHONE_COUNTRY_CODES = [
  { label: "India (+91)", value: "+91" }, { label: "United States / Canada (+1)", value: "+1" },
  { label: "United Kingdom (+44)", value: "+44" }, { label: "Australia (+61)", value: "+61" },
  { label: "New Zealand (+64)", value: "+64" }, { label: "United Arab Emirates (+971)", value: "+971" },
  { label: "Saudi Arabia (+966)", value: "+966" }, { label: "Singapore (+65)", value: "+65" },
  { label: "Malaysia (+60)", value: "+60" }, { label: "Indonesia (+62)", value: "+62" },
  { label: "Philippines (+63)", value: "+63" }, { label: "Bangladesh (+880)", value: "+880" },
  { label: "Nepal (+977)", value: "+977" }, { label: "Pakistan (+92)", value: "+92" },
  { label: "Sri Lanka (+94)", value: "+94" }, { label: "Germany (+49)", value: "+49" },
  { label: "France (+33)", value: "+33" }, { label: "Italy (+39)", value: "+39" },
  { label: "Spain (+34)", value: "+34" }, { label: "Japan (+81)", value: "+81" },
  { label: "South Korea (+82)", value: "+82" }, { label: "South Africa (+27)", value: "+27" },
  { label: "Brazil (+55)", value: "+55" }, { label: "Mexico (+52)", value: "+52" },
  { label: "Nigeria (+234)", value: "+234" }, { label: "Kenya (+254)", value: "+254" },
  { label: "Ireland (+353)", value: "+353" }, { label: "Netherlands (+31)", value: "+31" },
  { label: "Argentina (+54)", value: "+54" },
  { label: "Austria (+43)", value: "+43" },
  { label: "Belgium (+32)", value: "+32" },
  { label: "Chile (+56)", value: "+56" },
  { label: "Colombia (+57)", value: "+57" },
  { label: "Czechia (+420)", value: "+420" },
  { label: "Denmark (+45)", value: "+45" },
  { label: "Egypt (+20)", value: "+20" },
  { label: "Finland (+358)", value: "+358" },
  { label: "Greece (+30)", value: "+30" },
  { label: "Hong Kong (+852)", value: "+852" },
  { label: "Hungary (+36)", value: "+36" },
  { label: "Iceland (+354)", value: "+354" },
  { label: "Israel (+972)", value: "+972" },
  { label: "Kuwait (+965)", value: "+965" },
  { label: "Morocco (+212)", value: "+212" },
  { label: "Norway (+47)", value: "+47" },
  { label: "Oman (+968)", value: "+968" },
  { label: "Peru (+51)", value: "+51" },
  { label: "Poland (+48)", value: "+48" },
  { label: "Portugal (+351)", value: "+351" },
  { label: "Qatar (+974)", value: "+974" },
  { label: "Romania (+40)", value: "+40" },
  { label: "Russia (+7)", value: "+7" },
  { label: "Sweden (+46)", value: "+46" },
  { label: "Switzerland (+41)", value: "+41" },
  { label: "Thailand (+66)", value: "+66" },
  { label: "Türkiye (+90)", value: "+90" },
  { label: "Ukraine (+380)", value: "+380" },
  { label: "Vietnam (+84)", value: "+84" },
  { label: "Taiwan (+886)", value: "+886" },
  { label: "Bahrain (+973)", value: "+973" },
  { label: "Jordan (+962)", value: "+962" },
  { label: "Lebanon (+961)", value: "+961" },
  { label: "Cambodia (+855)", value: "+855" },
  { label: "Myanmar (+95)", value: "+95" },
  { label: "Afghanistan (+93)", value: "+93" },
  { label: "Ghana (+233)", value: "+233" },
  { label: "Ethiopia (+251)", value: "+251" },
  { label: "Uganda (+256)", value: "+256" },
  { label: "Tanzania (+255)", value: "+255" },
] as const;
function splitPhoneNumber(value: string) {
  const compact = value.replace(/[^+\d]/g, "");
  const match = PHONE_COUNTRY_CODES.find(country => compact.startsWith(country.value));
  return match
    ? { countryCode: match.value, nationalNumber: compact.slice(match.value.length).replace(/\D/g, "") }
    : { countryCode: "+91", nationalNumber: compact.replace(/\D/g, "") };
}
function toExpiryRecord(row: ExpiryRow): ExpiryRecord {
  return {
    member: { id: row.member_id, name: row.member_name, whatsapp_number: row.whatsapp_number, email: row.email, location: row.location, whatsapp_consent: row.whatsapp_consent, created_at: row.member_created_at },
    item: { id: row.membership_id, member_id: row.member_id, plan_id: row.plan_id, payment_id: row.payment_id, starts_on: row.starts_on, expires_on: row.expires_on, created_at: row.membership_created_at, latest_reminder_at: row.latest_reminder_at ?? null, reminder_metadata_available: row.reminder_metadata_available !== false },
    days: Number(row.days_remaining),
  };
}
type Summary = { total_members: number; active_members: number; expiring_soon: number; expired: number };
type Tab = "overview" | "members" | "expiring" | "payments" | "settings";
const GYM_TABS: Tab[] = ["overview", "members", "expiring", "payments", "settings"];
function storedGymTab(siteId: string, hasProfile: boolean): Tab {
  if (!hasProfile) return "settings";
  try {
    const saved = window.localStorage.getItem("gym-workspace-tab:" + siteId);
    return saved && GYM_TABS.includes(saved as Tab) ? saved as Tab : "overview";
  } catch {
    return "overview";
  }
}
function storedGymNavCollapsed(siteId: string): boolean {
  try {
    return window.localStorage.getItem("gym-workspace-nav:" + siteId) === "collapsed";
  } catch {
    return false;
  }
}
type GymConfirmation =
  | { kind: "cancel"; paymentId: string }
  | { kind: "confirm"; paymentId: string; memberName: string; planName: string; amountInr: number; preview: Pick<PaymentPreview, "starts_on" | "expires_on" | "current_expires_on" | "duration_months"> };
const today = (serverNow?: string) => {
  const instant = serverNow && Number.isFinite(Date.parse(serverNow)) ? new Date(serverNow) : new Date();
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(instant);
};
const money = (amount: number) => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amount);
const dateLabel = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Date unavailable";
  const instant = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0,10) !== value) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(instant);
};
const paymentMethodLabel = (method: string) => ({ cash: "Cash", upi: "UPI", bank: "Bank transfer", other: "Other" }[method] ?? "Other");
const dateTimeLabel = (value: string | null | undefined, includeTime = false) => {
  if (!value || !Number.isFinite(Date.parse(value))) return "Date unavailable";
  const formatter = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", ...(includeTime ? { timeStyle: "short" as const, hourCycle: "h12" as const } : {}),
    timeZone: "Asia/Kolkata",
  });
  return formatter.formatToParts(new Date(value))
    .map(part => part.type === "dayPeriod" ? part.value.toUpperCase() : part.value)
    .join("");
};

export function GymWorkspace({ siteId, canonicalPublicOrigin, siteName, initialProfile, initialPlans, initialMembers, initialPayments, initialMemberships, initialReminders, initialSummary, initialExpiringMembers, initialExpiredMembers, initialExpiringAvailable, initialExpiredAvailable, initialFinancialSummary, initialMemberCount, initialPaymentCount, initialMembershipCount, initialReminderCount, subscriptionCurrentStartsAt, subscriptionCurrentExpiresAt, subscriptionExpiresAt, trialServerNow, subscriptionSource = null, upcomingSubscriptionPlans = [], readOnly, readOnlyReason = "subscription-expired", initialLoadWarning = "" }: {
  siteId: string; canonicalPublicOrigin: string | null; siteName: string; initialProfile: Profile | null; initialPlans: Plan[]; initialMembers: Member[];
  initialPayments: Payment[]; initialMemberships: Membership[]; initialReminders: Reminder[]; initialSummary: Summary | null; initialExpiringMembers: ExpiryRecord[]; initialExpiredMembers: ExpiryRecord[]; initialExpiringAvailable: boolean; initialExpiredAvailable: boolean; initialFinancialSummary: FinancialSummary | null; initialMemberCount: number; initialPaymentCount: number; initialMembershipCount: number; initialReminderCount: number; subscriptionCurrentStartsAt?: string | null; subscriptionCurrentExpiresAt: string | null; subscriptionExpiresAt: string | null; trialServerNow?: string;
  upcomingSubscriptionPlans?: Array<{ startsAt: string; expiresAt: string; durationDays: number | null; amountInr: number | null }>;
  subscriptionSource?: string | null;
  readOnly: boolean; readOnlyReason?: "subscription-expired" | "deletion-pending" | "trial-available" | "trial-expired" | "status-unavailable"; initialLoadWarning?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(() => storedGymTab(siteId, initialProfile !== null));
  const [navCollapsed, setNavCollapsed] = useState(() => storedGymNavCollapsed(siteId));
  const [preferenceSiteId, setPreferenceSiteId] = useState(siteId);
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [plans, setPlans] = useState(initialPlans);
  const [members, setMembers] = useState(initialMembers);
  const [paymentMemberOptions, setPaymentMemberOptions] = useState(initialMembers);
  const [payments, setPayments] = useState(initialPayments);
  const [recentPayments, setRecentPayments] = useState(initialPayments.slice(0, 5));
  const [memberCount, setMemberCount] = useState(initialMemberCount);
  const [paymentCount, setPaymentCount] = useState(initialPaymentCount);
  const [paymentFinancialTotals, setPaymentFinancialTotals] = useState<FilteredPaymentTotals | null>(null);
  const [membershipCount, setMembershipCount] = useState(initialMembershipCount);
  const [reminderCount, setReminderCount] = useState(initialReminderCount);
  const [visibleReminderCount, setVisibleReminderCount] = useState(10);
  const [expirySearch, setExpirySearch] = useState("");
  const [loadedTabs, setLoadedTabs] = useState<string[]>([]);
  const [loadingTab, setLoadingTab] = useState<Tab | null>(null);
  const [tabLoadError, setTabLoadError] = useState(false);
  const [failedTab, setFailedTab] = useState<Tab | null>(null);
  const [tabRetryVersion, setTabRetryVersion] = useState(0);
  const tabDataLoading = loadingTab === tab;
  const [loadingMore, setLoadingMore] = useState(false);
  const [memberships, setMemberships] = useState(initialMemberships);
  const [memberHistoryById, setMemberHistoryById] = useState<Record<string, Membership[]>>({});
  const [memberHistoryCountById, setMemberHistoryCountById] = useState<Record<string, number>>({});
  const [memberHistoryLoadingId, setMemberHistoryLoadingId] = useState("");
  const memberHistoryRequestIdsRef = useRef(new Map<string, number>());
  const [reminders, setReminders] = useState(initialReminders);
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [communicationCount, setCommunicationCount] = useState(0);
  const [communicationMemberId, setCommunicationMemberId] = useState("");
  const [communicationTypes, setCommunicationTypes] = useState<Record<string, CommunicationType>>({});
  const [communicationMessages, setCommunicationMessages] = useState<Record<string, string>>({});
  const [communicationBusy, setCommunicationBusy] = useState("");
  const [communicationPaymentLoading, setCommunicationPaymentLoading] = useState("");
  const [pendingPaymentByMember, setPendingPaymentByMember] = useState<Record<string, Payment | null>>({});
  const [pendingPaymentLookupUnavailable, setPendingPaymentLookupUnavailable] = useState<Record<string, boolean>>({});
  const communicationPaymentRequestIdsRef = useRef(new Map<string, number>());
  const communicationRequestKeysRef = useRef(new Map<string, string>());
  const [summary, setSummary] = useState<Summary | null>(initialSummary);
  const [expiringMembers, setExpiringMembers] = useState(initialExpiringMembers);
  const [expiredMembers, setExpiredMembers] = useState(initialExpiredMembers);
  const financialSummary = initialFinancialSummary;
  // Refresh returned server aggregates and invalidate lazy histories without losing the active tab.
  const [previousServerNow, setPreviousServerNow] = useState(trialServerNow);
  if (previousServerNow !== trialServerNow) {
    setPreviousServerNow(trialServerNow);
    setSummary(initialSummary);
    setExpiringMembers(initialExpiringMembers);
    setExpiredMembers(initialExpiredMembers);
    setProfile(initialProfile);
    setPlans(initialPlans);
    setLoadedTabs([]);
  }
  const paymentSubmittingRef = useRef(false);
  // Reuse a reminder request key after uncertain network failures so a committed
  // activity row can be recovered instead of duplicated by a second tap.
  const reminderRequestKeysRef = useRef(new Map<string, string>());
  const focusMemberFormRef = useRef(false);
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [newlyAddedMember, setNewlyAddedMember] = useState<Member | null>(null);
  const memberSearchRequestIdRef = useRef(0);
  const paymentMemberSearchRequestIdRef = useRef(0);
  const paymentSearchRequestIdRef = useRef(0);
  const memberSearchAbortRef = useRef<AbortController | null>(null);
  const paymentMemberSearchAbortRef = useRef<AbortController | null>(null);
  const paymentSearchAbortRef = useRef<AbortController | null>(null);
  const [paymentSearchLoading, setPaymentSearchLoading] = useState(false);
  useEffect(() => {
    if (tab !== "members" || !memberFormOpen || !focusMemberFormRef.current) return;
    focusMemberFormRef.current = false;
    document.getElementById("gym-add-member-name")?.focus();
  }, [tab, memberFormOpen]);

  const joinUrl = canonicalPublicOrigin ? canonicalPublicOrigin + "/gym/" + siteId + "/join" : "";
  function openMemberForm() {
    focusMemberFormRef.current = true;
    setMemberFormOpen(true);
    setTab("members");
    if (tab === "members" && memberFormOpen) document.getElementById("gym-add-member-name")?.focus();
  }
  const [query, setQuery] = useState("");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | Payment["status"]>("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<"all" | Payment["payment_method"]>("all");
  const [paymentMemberFilter, setPaymentMemberFilter] = useState("all");
  const [paymentMemberNameFilter, setPaymentMemberNameFilter] = useState("");
  const [paymentFromDate, setPaymentFromDate] = useState("");
  const [paymentToDate, setPaymentToDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initialLoadWarning);
  const [previousLoadWarning, setPreviousLoadWarning] = useState(initialLoadWarning);
  if (previousLoadWarning !== initialLoadWarning) {
    setPreviousLoadWarning(initialLoadWarning);
    setError(initialLoadWarning);
  }
  const [selectedMember, setSelectedMember] = useState("");
  const [memberSelector, setMemberSelector] = useState("");
  const [selectedPlan, setSelectedPlan] = useState("");
  const [editMember, setEditMember] = useState("");
  const [reminderBusy, setReminderBusy] = useState("");
  const [reminderMessages, setReminderMessages] = useState<Record<string, string>>({});
  const [planDraft, setPlanDraft] = useState({ name: "", duration: "1", price: "" });
  const initialGymPhone = splitPhoneNumber(initialProfile?.whatsapp_number ?? "");
  const [profileCountryCode, setProfileCountryCode] = useState(initialGymPhone.countryCode);
  const [memberCountryCode, setMemberCountryCode] = useState("+91");
  const [profileDraft, setProfileDraft] = useState({
    gymName: initialProfile?.gym_name ?? siteName, whatsappNumber: initialGymPhone.nationalNumber,
    email: initialProfile?.email ?? "", location: initialProfile?.location ?? "",
  });
  const [memberDraft, setMemberDraft] = useState({ name: "", whatsappNumber: "", email: "", location: "", whatsappConsent: false, whatsappGeneralConsent: false, whatsappMarketingConsent: false });
  const [paymentDraft, setPaymentDraft] = useState({ paymentMethod: "cash", status: "", startsOn: "", note: "" });
  const [paymentPreview, setPaymentPreview] = useState<PaymentPreview | null>(null);
  const [paymentPreviewLoading, setPaymentPreviewLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<GymConfirmation | null>(null);
  const confirmationDialogRef = useRef<HTMLDialogElement | null>(null);
  const hasInitialProfile = initialProfile !== null;

  if (preferenceSiteId !== siteId) {
    setPreferenceSiteId(siteId);
    setTab(storedGymTab(siteId, hasInitialProfile));
    setNavCollapsed(storedGymNavCollapsed(siteId));
  }

  useEffect(() => {
    if (preferenceSiteId !== siteId) return;
    try { window.localStorage.setItem("gym-workspace-tab:" + siteId, tab); } catch {}
  }, [tab, preferenceSiteId, siteId]);

  useEffect(() => {
    if (preferenceSiteId !== siteId) return;
    try { window.localStorage.setItem("gym-workspace-nav:" + siteId, navCollapsed ? "collapsed" : "expanded"); } catch {}
  }, [navCollapsed, preferenceSiteId, siteId]);

  useEffect(() => {
    const dialog = confirmationDialogRef.current;
    if (!dialog) return;
    if (confirmation && !dialog.open) dialog.showModal();
    else if (!confirmation && dialog.open) dialog.close();
  }, [confirmation]);
  useEffect(() => {
    const refreshForBusinessDate = () => { setLoadedTabs(current => current.filter(value => value !== tab)); router.refresh(); };
    const serverInstant = trialServerNow && Number.isFinite(Date.parse(trialServerNow))
      ? new Date(trialServerNow)
      : new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric",
    }).formatToParts(serverInstant);
    const part = (type: string) => Number(parts.find(item => item.type === type)?.value ?? 0);
    const nextIstMidnight = Date.UTC(part("year"), part("month") - 1, part("day") + 1) - (5.5 * 60 * 60 * 1000);
    const timeout = window.setTimeout(refreshForBusinessDate, Math.max(1000, nextIstMidnight - serverInstant.getTime() + 1000));
    window.addEventListener("focus", refreshForBusinessDate);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("focus", refreshForBusinessDate);
    };
  }, [router, trialServerNow, tab]);
  const currentDay = today(trialServerNow);

  // Load each collection independently so one failed request does not hide usable data.
  useEffect(() => {
    if (loadedTabs.includes(tab)) return;
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoadingTab(tab);
      setTabLoadError(false);
      const getCollection = async (collection: string) => {
        const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?collection=" + collection + "&offset=0&limit=" + (collection === "reminders" ? GYM_REMINDER_PAGE_SIZE : GYM_COLLECTION_PAGE_SIZE), { signal: controller.signal });
        const result = await response.json() as { items?: unknown[]; count?: number; financialTotals?: FilteredPaymentTotals; error?: string };
        if (!response.ok || !Array.isArray(result.items)) throw new Error(result.error ?? collection + " records could not be loaded.");
        return { items: result.items, count: result.count, financialTotals: result.financialTotals };
      };
      const jobs: Array<{ collection: string; apply: (result: { items: unknown[]; count?: number; financialTotals?: FilteredPaymentTotals }) => void }> =
        tab === "overview" || tab === "expiring"
          ? [
              { collection: "reminders", apply: result => { setReminders(result.items as Reminder[]); setReminderCount(result.count ?? result.items.length); } },
              ...(tab === "overview" ? [{ collection: "payments", apply: (result: { items: unknown[]; count?: number; financialTotals?: FilteredPaymentTotals }) => { setPayments(result.items as Payment[]); setPaymentCount(result.count ?? result.items.length); setPaymentFinancialTotals(result.financialTotals ?? null); } }] : []),
            ]
          : tab === "members"
            ? [
                { collection: "members", apply: result => { setMembers(result.items as Member[]); setMemberCount(result.count ?? result.items.length); } },
                { collection: "memberships", apply: result => { setMemberships(result.items as Membership[]); setMembershipCount(result.count ?? result.items.length); } },
                { collection: "communications", apply: result => { setCommunications(result.items as Communication[]); setCommunicationCount(result.count ?? result.items.length); } },
              ]
            : tab === "payments"
              ? [
                  { collection: "members", apply: result => setPaymentMemberOptions(result.items as Member[]) },
                  { collection: "payments", apply: result => { setPayments(result.items as Payment[]); setPaymentCount(result.count ?? result.items.length); setPaymentFinancialTotals(result.financialTotals ?? null); } },
                ]
              : [];
      const results = await Promise.allSettled(jobs.map(job => getCollection(job.collection)));
      if (!active || controller.signal.aborted) return;
      const failures: string[] = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") jobs[index].apply(result.value);
        else failures.push(jobs[index].collection + ": " + (result.reason instanceof Error ? result.reason.message : "could not be loaded"));
      });
      if (failures.length) {
        setTabLoadError(true);
        setFailedTab(tab);
        setError("Some " + tab + " data could not be loaded. Available records are still shown. " + failures.join(" "));
      } else {
        setTabLoadError(false);
        setFailedTab(null);
        setLoadedTabs(current => current.includes(tab) ? current : [...current, tab]);
      }
      setLoadingTab(null);
    };
    void Promise.resolve().then(() => { if (active) return load(); });
    return () => { active = false; controller.abort(); };
  }, [tab, loadedTabs, siteId, tabRetryVersion]);

  const planById = useMemo(() => {
    const result = new Map<string, Plan>();
    plans.forEach((plan) => result.set(plan.id, plan));
    return result;
  }, [plans]);
  const memberById = useMemo(() => {
    const result = new Map<string, Member>();
    members.forEach((member) => result.set(member.id, member));
    paymentMemberOptions.forEach((member) => result.set(member.id, member));
    return result;
  }, [members, paymentMemberOptions]);
  const latestReminderByMembership = useMemo(() => {
    const result = new Map<string, Reminder>();
    reminders.forEach(reminder => {
      const current = result.get(reminder.membership_id);
      if (!current || reminder.recorded_at > current.recorded_at) result.set(reminder.membership_id, reminder);
    });
    return result;
  }, [reminders]);
  const membershipHistoryByMember = useMemo(() => {
    const grouped = new Map<string, Membership[]>();
    memberships.forEach(item => {
      const history = grouped.get(item.member_id) ?? [];
      history.push(item);
      grouped.set(item.member_id, history);
    });
    return grouped;
  }, [memberships]);
  const pendingPaymentsByMember = useMemo(() => {
    const pending = new Map<string, Payment>();
    payments.forEach(payment => {
      if (payment.status === "pending" && !pending.has(payment.member_id)) pending.set(payment.member_id, payment);
    });
    return pending;
  }, [payments]);
  const latestMembershipByMember = useMemo(() => {
    const grouped = membershipHistoryByMember;
    const latest = new Map<string, Membership>();
    grouped.forEach((items, memberId) => {
      const active = items.filter((item) => item.starts_on <= currentDay && item.expires_on >= currentDay)
        .sort((a, b) => b.expires_on.localeCompare(a.expires_on) || b.created_at.localeCompare(a.created_at))[0];
      const future = items.filter((item) => item.starts_on > currentDay)
        .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || b.expires_on.localeCompare(a.expires_on) || b.created_at.localeCompare(a.created_at))[0];
      const expired = items.sort((a, b) => b.expires_on.localeCompare(a.expires_on) || b.created_at.localeCompare(a.created_at))[0];
      const selected = active ?? future ?? expired;
      if (selected) latest.set(memberId, selected);
    });
    // The API summary is calculated over the complete membership history and
    // overrides the paginated client-side history whenever it is available.
    members.forEach(member => {
      if (member.membership_summary === undefined) return;
      const summary = member.membership_summary;
      if (!summary?.membership_id) {
        latest.delete(member.id);
        return;
      }
      latest.set(member.id, {
        id: summary.membership_id, member_id: member.id, plan_id: summary.plan_id,
        payment_id: null, starts_on: summary.starts_on, expires_on: summary.expires_on,
        created_at: summary.created_at, plan_name_snapshot: summary.plan_name_snapshot ?? undefined,
        duration_months_snapshot: summary.duration_months_snapshot ?? undefined,
      });
    });
    return latest;
  }, [membershipHistoryByMember, members, currentDay]);

  const filteredMembers = members.filter((member) => [member.name, member.whatsapp_number, member.email]
    .some((value) => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
  const filteredPayments = useMemo(() => {
    const term = paymentSearch.trim().toLocaleLowerCase();
    return payments.filter((payment) => {
      const memberName = payment.member?.name ?? memberById.get(payment.member_id)?.name ?? "";
      const planName = payment.plan_name_snapshot || payment.plan?.name || planById.get(payment.plan_id)?.name || "";
      if (term && ![memberName, planName, String(payment.amount_inr), paymentMethodLabel(payment.payment_method), payment.note]
        .some((value) => String(value ?? "").toLocaleLowerCase().includes(term))) return false;
      if (paymentStatusFilter !== "all" && payment.status !== paymentStatusFilter) return false;
      if (paymentMethodFilter !== "all" && payment.payment_method !== paymentMethodFilter) return false;
      if (paymentMemberFilter !== "all" && payment.member_id !== paymentMemberFilter) return false;
      if (paymentMemberNameFilter.trim() && !memberName.toLocaleLowerCase().includes(paymentMemberNameFilter.trim().toLocaleLowerCase())) return false;
      const paymentDay = today(payment.paid_at ?? payment.created_at);
      if (paymentFromDate && paymentDay < paymentFromDate) return false;
      if (paymentToDate && paymentDay > paymentToDate) return false;
      return true;
    });
  }, [payments, memberById, planById, paymentSearch, paymentStatusFilter, paymentMethodFilter, paymentMemberFilter, paymentMemberNameFilter, paymentFromDate, paymentToDate]);
  const activePlans = plans.filter((plan) => plan.is_active);
  const filteredExpiringMembers = useMemo(() => {
    const term = expirySearch.trim().toLocaleLowerCase();
    return term ? expiringMembers.filter(({member}) => [member.name, member.whatsapp_number, member.email].some(value => value.toLocaleLowerCase().includes(term))) : expiringMembers;
  }, [expiringMembers, expirySearch]);
  const filteredExpiredMembers = useMemo(() => {
    const term = expirySearch.trim().toLocaleLowerCase();
    return term ? expiredMembers.filter(({member}) => [member.name, member.whatsapp_number, member.email].some(value => value.toLocaleLowerCase().includes(term))) : expiredMembers;
  }, [expiredMembers, expirySearch]);

  async function sendAction(payload: Record<string, unknown>) {
    if (readOnly) { setError(readOnlyReason === "deletion-pending" ? "A website deletion request is pending. Cancel it from My Sites before making changes." : "Your Gym Manager access has expired. Renew your subscription to make changes. Your records remain available here."); return null; }
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json() as Record<string, unknown>;
      if (!response.ok || result.ok !== true) throw new Error(typeof result.error === "string" ? result.error : "The change could not be confirmed. Refresh the page and check the record before retrying.");
      setMessage("Saved successfully.");
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change could not be saved.");
      return null;
    } finally { setBusy(false); }
  }

  function downloadPaymentAcknowledgement(payment: Payment) {
    if (payment.status !== "paid" || !payment.paid_at) {
      setError("Only a confirmed payment can have a payment acknowledgement.");
      return;
    }
    const memberName = payment.member?.name ?? memberById.get(payment.member_id)?.name ?? "Gym member";
    const planName = payment.plan_name_snapshot || payment.plan?.name || planById.get(payment.plan_id)?.name || "Membership plan";
    const lines = [
      profile?.gym_name ?? siteName,
      "PAYMENT ACKNOWLEDGEMENT",
      "Reference: " + payment.id.slice(0, 8).toUpperCase(),
      "Member: " + memberName,
      "Plan: " + planName,
      "Duration: " + payment.duration_months_snapshot + " month(s)",
      "Amount received: " + money(payment.amount_inr),
      "Payment method: " + payment.payment_method.toUpperCase(),
      "Received on: " + dateTimeLabel(payment.paid_at, true),
      payment.note ? "Note: " + payment.note : "",
      "",
      "This acknowledgement confirms that the gym recorded the payment as received.",
      "It is not a GST tax invoice."
    ].filter(Boolean);
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "gym-payment-" + payment.id.slice(0, 8) + ".txt";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Payment acknowledgement downloaded.");
  }

  async function copyJoinLink() { try { await navigator.clipboard.writeText(joinUrl); setMessage("Registration link copied."); } catch { setError("Could not copy the link. Open the registration page and copy its address."); } }
  async function shareJoinLink() {
    try {
      if (navigator.share) await navigator.share({title:"Gym member registration",text:"Register with "+(profile?.gym_name??siteName),url:joinUrl});
      else await copyJoinLink();
    } catch(cause) {
      if (cause instanceof Error && cause.name!=="AbortError") setError("Could not share the registration link. You can copy it instead.");
    }
  }
  async function downloadRegistrationQrPng() {
    const svg=document.getElementById("gym-registration-qr");
    if(!(svg instanceof SVGSVGElement)) { setError("The registration QR is not ready yet."); return; }
    const svgUrl=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml;charset=utf-8"}));
    try {
      const image=new Image();
      await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error("The QR image could not be prepared."));image.src=svgUrl;});
      const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=1024;
      const context=canvas.getContext("2d");
      if(!context) throw new Error("This browser cannot export a QR image.");
      context.fillStyle="#ffffff";context.fillRect(0,0,1024,1024);context.drawImage(image,32,32,960,960);
      const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("The QR image could not be exported.")),"image/png"));
      const pngUrl=URL.createObjectURL(png);const anchor=document.createElement("a");anchor.href=pngUrl;anchor.download="gym-registration-qr.png";anchor.click();
      window.setTimeout(()=>URL.revokeObjectURL(pngUrl),1000);setMessage("QR image downloaded.");
    } catch(cause) { setError(cause instanceof Error?cause.message:"The QR image could not be exported."); }
    finally { URL.revokeObjectURL(svgUrl); }
  }
  function printRegistrationPoster() {
    if (readOnly || !profile || !joinUrl) {
      setError("Registration posters are available only while the gym is accepting registrations.");
      return;
    }
    const svg=document.getElementById("gym-registration-qr");
    if(!(svg instanceof SVGSVGElement)) {
      setError("The registration QR is not ready yet. Refresh the workspace and try again.");
      return;
    }
    const popup=window.open("", "_blank", "width=900,height=1100");
    if(!popup) {
      setError("The poster window was blocked. Allow this page to open a print window, then try again.");
      return;
    }
    const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,character=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[character]??character);
    const gymName=escapeHtml(profile.gym_name);
    const registrationUrl=escapeHtml(joinUrl);
    popup.document.open();
    popup.document.write("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>"+gymName+" — Join our gym</title><style>@page{size:A4;margin:16mm}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:Arial,sans-serif;color:#171717;text-align:center}.poster{width:100%;max-width:680px;border:3px solid #171717;border-radius:24px;padding:42px 30px}.brand{font-size:16px;font-weight:700;letter-spacing:.18em;text-transform:uppercase}.headline{font-size:42px;margin:18px 0 8px}.sub{font-size:20px;color:#444}.qr{display:block;width:min(100%,420px);height:auto;margin:28px auto}.instruction{font-size:23px;font-weight:700;margin:14px}.detail{font-size:16px;line-height:1.5;color:#444}.url{font-size:12px;overflow-wrap:anywhere;margin-top:20px;color:#555}.footer{font-size:12px;color:#777;margin-top:30px}@media print{body{min-height:auto}.poster{border:2px solid #171717;break-inside:avoid}}</style></head><body><main class=\"poster\"><div class=\"brand\">"+gymName+"</div><h1 class=\"headline\">Join our gym</h1><p class=\"sub\">Start your fitness journey with us.</p><div class=\"qr\">"+svg.outerHTML+"</div><p class=\"instruction\">Scan to register</p><p class=\"detail\">Fill in your details and speak to our reception team to activate your membership.</p><p class=\"url\">"+registrationUrl+"</p><p class=\"footer\">Powered by BringMyWeb</p></main></body></html>");
    popup.document.close();
    popup.focus();
    window.setTimeout(()=>{try{popup.print();}catch{setError("The poster opened, but printing could not be started. Use the browser print option.");}},250);
  }

  async function searchPaymentMembers(term: string) {
    paymentMemberSearchAbortRef.current?.abort();
    const controller = new AbortController();
    paymentMemberSearchAbortRef.current = controller;
    const requestId = ++paymentMemberSearchRequestIdRef.current;
    const normalizedTerm = term.trim();
    setLoadingMore(true); setError("");
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?collection=members&offset=0&limit=" + GYM_COLLECTION_PAGE_SIZE + (normalizedTerm ? "&q=" + encodeURIComponent(normalizedTerm) : ""), { signal: controller.signal });
      const result = await response.json() as { items?: unknown[]; count?: number; error?: string };
      if (!response.ok || !Array.isArray(result.items)) throw new Error(result.error ?? "Member search could not be completed.");
      if (requestId !== paymentMemberSearchRequestIdRef.current) return;
      setPaymentMemberOptions(result.items as Member[]);
    } catch (cause) {
      if (requestId === paymentMemberSearchRequestIdRef.current && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Member search could not be completed.");
    } finally {
      if (requestId === paymentMemberSearchRequestIdRef.current) setLoadingMore(false);
    }
  }

  const searchAllMembers = useCallback(async (term: string = query) => {
    memberSearchAbortRef.current?.abort();
    const controller = new AbortController();
    memberSearchAbortRef.current = controller;
    const requestId=++memberSearchRequestIdRef.current;
    const normalizedTerm=term.trim();
    setLoadingMore(true);setError("");
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"?collection=members&offset=0&limit="+GYM_COLLECTION_PAGE_SIZE+(normalizedTerm?"&q="+encodeURIComponent(normalizedTerm):""),{signal:controller.signal});
      const result=await response.json() as {items?:unknown[];count?:number;financialTotals?:FilteredPaymentTotals;error?:string};
      if(!response.ok||!Array.isArray(result.items)) throw new Error(result.error??"Member search could not be completed.");
      if(requestId!==memberSearchRequestIdRef.current) return;
      setMembers(result.items as Member[]);setMemberCount(result.count??result.items.length);
    } catch(cause) {
      if(requestId===memberSearchRequestIdRef.current && !controller.signal.aborted) setError(cause instanceof Error?cause.message:"Member search could not be completed.");
    } finally {
      if(requestId===memberSearchRequestIdRef.current) setLoadingMore(false);
    }
  }, [query, siteId]);

  const paymentQueryString = useCallback((offset: number) => {
    const params = new URLSearchParams({ collection: "payments", offset: String(offset), limit: String(GYM_COLLECTION_PAGE_SIZE) });
    if (paymentSearch.trim()) params.set("q", paymentSearch.trim());
    if (paymentStatusFilter !== "all") params.set("status", paymentStatusFilter);
    if (paymentMethodFilter !== "all") params.set("paymentMethod", paymentMethodFilter);
    if (paymentMemberFilter !== "all") params.set("memberId", paymentMemberFilter);
    if (paymentMemberNameFilter.trim()) params.set("memberName", paymentMemberNameFilter.trim());
    if (paymentFromDate) params.set("from", paymentFromDate);
    if (paymentToDate) params.set("to", paymentToDate);
    return params.toString();
  }, [paymentSearch, paymentStatusFilter, paymentMethodFilter, paymentMemberFilter, paymentMemberNameFilter, paymentFromDate, paymentToDate]);

  async function refreshRecentPayments() {
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"?collection=payments&offset=0&limit=5");
      const result=await response.json() as {items?:unknown[]};
      const validPayments=Array.isArray(result.items)&&result.items.every((item):item is Payment=>{
        if(!item||typeof item!=="object")return false;
        const row=item as Record<string,unknown>;
        return typeof row.id==="string"&&typeof row.member_id==="string"&&typeof row.plan_id==="string"&&
          Number.isSafeInteger(row.amount_inr)&&typeof row.status==="string"&&["paid","pending","cancelled"].includes(row.status)&&
          typeof row.payment_method==="string";
      });
      if(response.ok&&validPayments) setRecentPayments(result.items as Payment[]);
    } catch {
      // Keep the last confirmed dashboard activity if this refresh is unavailable.
    }
  }

  const searchPayments = useCallback(async () => {
    paymentSearchAbortRef.current?.abort();
    const controller = new AbortController();
    paymentSearchAbortRef.current = controller;
    const requestId = ++paymentSearchRequestIdRef.current;
    setPaymentSearchLoading(true);
    setError("");
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?" + paymentQueryString(0), { signal: controller.signal });
      const result = await response.json() as { items?: unknown[]; count?: number; financialTotals?: FilteredPaymentTotals; error?: string };
      if (!response.ok || !Array.isArray(result.items) || !Number.isSafeInteger(result.count) || Number(result.count) < 0 ||
        !result.financialTotals || !Number.isSafeInteger(result.financialTotals.paidInr) ||
        !Number.isSafeInteger(result.financialTotals.pendingInr) || !Number.isSafeInteger(result.financialTotals.cancelledInr) ||
        !Number.isSafeInteger(result.financialTotals.count)) {
        throw new Error(result.error ?? "Payment search could not be completed.");
      }
      if (requestId !== paymentSearchRequestIdRef.current) return;
      setPayments(result.items as Payment[]);
      setPaymentCount(Number(result.count));
      setPaymentFinancialTotals(result.financialTotals);
    } catch (cause) {
      if (requestId === paymentSearchRequestIdRef.current && !controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Payment search could not be completed.");
      }
    } finally {
      if (paymentSearchAbortRef.current === controller) setPaymentSearchLoading(false);
    }
  }, [siteId, paymentQueryString]);

  const cancelMemberSearch = useCallback(() => {
    memberSearchAbortRef.current?.abort();
    memberSearchRequestIdRef.current += 1;
  }, []);

  const cancelPaymentSearch = useCallback(() => {
    paymentSearchAbortRef.current?.abort();
    paymentSearchRequestIdRef.current += 1;
  }, []);

  useEffect(() => {
    if (tab !== "members" || !loadedTabs.includes("members")) return;
    const timeout = window.setTimeout(() => { void searchAllMembers(query); }, 300);
    return () => {
      window.clearTimeout(timeout);
      cancelMemberSearch();
    };
  }, [query, tab, loadedTabs, searchAllMembers, cancelMemberSearch]);

  useEffect(() => {
    if (tab !== "payments" || !loadedTabs.includes("payments")) return;
    const timeout = window.setTimeout(() => { void searchPayments(); }, 250);
    return () => {
      window.clearTimeout(timeout);
      cancelPaymentSearch();
    };
  }, [tab, loadedTabs, searchPayments, cancelPaymentSearch]);

  async function loadMoreRecords(collection: "members"|"payments"|"memberships"|"reminders"|"communications") {
    const searchVersion=memberSearchRequestIdRef.current;
    const paymentSearchVersion=paymentSearchRequestIdRef.current;
    const offsets={members:members.length,payments:payments.length,memberships:memberships.length,reminders:reminders.length,communications:communications.length};
    setLoadingMore(true);setError("");
    try {
      const url=collection==="payments"
        ? "/api/gym/"+encodeURIComponent(siteId)+"?"+paymentQueryString(offsets.payments)
        : "/api/gym/"+encodeURIComponent(siteId)+"?collection="+collection+"&offset="+offsets[collection]+"&limit="+GYM_COLLECTION_PAGE_SIZE+(collection==="members"&&query.trim()?"&q="+encodeURIComponent(query.trim()):"");
      const response=await fetch(url);
      const result=await response.json() as {items?:unknown[];count?:number;financialTotals?:FilteredPaymentTotals;error?:string};
      if(!response.ok||!Array.isArray(result.items)) throw new Error(result.error??"More records could not be loaded.");
      if(collection==="members"&&searchVersion!==memberSearchRequestIdRef.current) return;
      if(collection==="payments"&&paymentSearchVersion!==paymentSearchRequestIdRef.current) return;
      if(collection==="members") setMembers(items=>[...items,...(result.items as Member[])]);
      if(collection==="payments") {
        setPayments(items=>[...items,...(result.items as Payment[])]);
        if(Number.isSafeInteger(result.count)&&Number(result.count)>=0) setPaymentCount(Number(result.count));
        if(result.financialTotals) setPaymentFinancialTotals(result.financialTotals);
      }
      if(collection==="memberships") setMemberships(items=>[...items,...(result.items as Membership[])]);
      if(collection==="reminders") setReminders(items=>[...items,...(result.items as Reminder[])]);
      if(collection==="communications") setCommunications(items=>[...items,...(result.items as Communication[])]);
    } catch(cause) { setError(cause instanceof Error?cause.message:"More records could not be loaded."); }
    finally { setLoadingMore(false); }
  }

  async function loadMemberHistory(memberId: string) {
    const requestId=(memberHistoryRequestIdsRef.current.get(memberId)??0)+1;
    memberHistoryRequestIdsRef.current.set(memberId,requestId);
    setMemberHistoryLoadingId(memberId);
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"?collection=memberships&memberId="+encodeURIComponent(memberId)+"&offset=0&limit=100");
      const result=await response.json() as {items?:unknown[];count?:number;error?:string};
      if(!response.ok||!Array.isArray(result.items)||!Number.isSafeInteger(result.count)||Number(result.count)<0||
        result.items.some(item=>!item||typeof item!=="object"||(item as Membership).member_id!==memberId)) {
        throw new Error(result.error??"This member's renewal history could not be loaded.");
      }
      if(memberHistoryRequestIdsRef.current.get(memberId)!==requestId)return;
      setMemberHistoryById(current=>({...current,[memberId]:result.items as Membership[]}));
      setMemberHistoryCountById(current=>({...current,[memberId]:Number(result.count)}));
    } catch(cause) {
      if(memberHistoryRequestIdsRef.current.get(memberId)===requestId) setError(cause instanceof Error?cause.message:"This member's renewal history could not be loaded.");
    } finally {
      if(memberHistoryRequestIdsRef.current.get(memberId)===requestId) setMemberHistoryLoadingId(current=>current===memberId?"":current);
    }
  }

  async function loadMoreMemberHistory(memberId: string) {
    const current=memberHistoryById[memberId]??[];
    const total=memberHistoryCountById[memberId]??current.length;
    if(current.length>=total||memberHistoryLoadingId===memberId)return;
    const requestId=(memberHistoryRequestIdsRef.current.get(memberId)??0)+1;
    memberHistoryRequestIdsRef.current.set(memberId,requestId);
    setMemberHistoryLoadingId(memberId);
    try {
      const response=await fetch("/api/gym/"+encodeURIComponent(siteId)+"?collection=memberships&memberId="+encodeURIComponent(memberId)+"&offset="+current.length+"&limit=100");
      const result=await response.json() as {items?:unknown[];count?:number;error?:string};
      if(!response.ok||!Array.isArray(result.items)||!Number.isSafeInteger(result.count)||Number(result.count)<0||
        result.items.some(item=>!item||typeof item!=="object"||(item as Membership).member_id!==memberId)) {
        throw new Error(result.error??"More renewal history could not be loaded.");
      }
      if(memberHistoryRequestIdsRef.current.get(memberId)!==requestId)return;
      setMemberHistoryById(items=>({...items,[memberId]:[...(items[memberId]??[]),...(result.items as Membership[])]}));
      setMemberHistoryCountById(items=>({...items,[memberId]:Number(result.count)}));
    } catch(cause) {
      if(memberHistoryRequestIdsRef.current.get(memberId)===requestId) setError(cause instanceof Error?cause.message:"More renewal history could not be loaded.");
    } finally {
      if(memberHistoryRequestIdsRef.current.get(memberId)===requestId) setMemberHistoryLoadingId(currentId=>currentId===memberId?"":currentId);
    }
  }

  async function loadMoreExpiryRecords(collection: "expiring" | "expired") {
    const current = collection === "expiring" ? expiringMembers : expiredMembers;
    const total = collection === "expiring" ? (summary?.expiring_soon ?? 0) : (summary?.expired ?? 0);
    if (current.length >= total || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?collection=" + collection + "&offset=" + current.length + "&limit="+GYM_COLLECTION_PAGE_SIZE);
      const result = await response.json() as { items?: ExpiryRow[]; error?: string };
      if (!response.ok || !Array.isArray(result.items)) throw new Error(result.error ?? "Membership expiry records could not be loaded.");
      const records = result.items.map(toExpiryRecord);
      if (collection === "expiring") setExpiringMembers(items => [...items, ...records]);
      else setExpiredMembers(items => [...items, ...records]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Membership expiry records could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await sendAction({ action: "save_profile", ...profileDraft, whatsappNumber: profileCountryCode + profileDraft.whatsappNumber.replace(/\D/g, "") });
    if (result?.profile) {
      setProfile(result.profile as Profile);
      setMessage("Gym details saved. Your Monthly, Quarterly and Yearly plans are ready.");
      setLoadedTabs(current => current.filter(value => value !== tab));
      router.refresh();
    }
  }
  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await sendAction({ action: "add_member", ...memberDraft, whatsappNumber: memberCountryCode + memberDraft.whatsappNumber.replace(/\D/g, "") });
    if (result?.member) {
      setMembers((items) => [result.member as Member, ...items]);
      setMemberCount((count) => count + 1);
      setSummary((current) => current ? ({ ...current, total_members: current.total_members + 1 }) : current);
      setMemberDraft({ name: "", whatsappNumber: "", email: "", location: "", whatsappConsent: false, whatsappGeneralConsent: false, whatsappMarketingConsent: false });
      setMemberFormOpen(false);
      setPaymentMemberOptions(items => [result.member as Member, ...items.filter(item => item.id !== (result.member as Member).id)]);
      setSelectedMember((result.member as Member).id);
      setMemberSelector((result.member as Member).name + " — " + (result.member as Member).whatsapp_number);
      setNewlyAddedMember(result.member as Member);
      setMessage("Member registered. Choose how you want to handle their membership next.");
    }
  }
  async function addPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await sendAction({ action: "save_plan", name: planDraft.name, durationMonths: Number(planDraft.duration), priceInr: Number(planDraft.price) });
    if (result?.plan) {
      setPlans((items) => [...items, result.plan as Plan].sort((a, b) => a.duration_months - b.duration_months));
      setPlanDraft({ name: "", duration: "1", price: "" });
    }
  }
  const currentPaymentPreview = paymentPreview &&
    paymentPreview.memberId === selectedMember &&
    paymentPreview.planId === selectedPlan &&
    paymentPreview.requestedStartsOn === paymentDraft.startsOn
      ? paymentPreview
      : null;

  async function previewPayment() {
    if (!selectedMember || !selectedPlan || paymentPreviewLoading || readOnly) {
      setError("Choose a member and an active plan before previewing the membership period.");
      return;
    }
    setPaymentPreviewLoading(true);
    setError("");
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "preview_payment",
          memberId: selectedMember,
          planId: selectedPlan,
          startsOn: paymentDraft.startsOn || null,
          paymentId: null,
        }),
      });
      const result = await response.json() as {
        error?: string;
        preview?: Omit<PaymentPreview, "memberId" | "planId" | "requestedStartsOn">;
      };
      if (!response.ok || !result.preview) throw new Error(result.error ?? "Membership dates could not be calculated.");
      setPaymentPreview({
        ...result.preview,
        memberId: selectedMember,
        planId: selectedPlan,
        requestedStartsOn: paymentDraft.startsOn,
      });
    } catch (cause) {
      setPaymentPreview(null);
      setError(cause instanceof Error ? cause.message : "Membership dates could not be calculated.");
    } finally {
      setPaymentPreviewLoading(false);
    }
  }

  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (paymentSubmittingRef.current || busy) return;
    if (!selectedMember || !selectedPlan) { setError("Choose a member and a membership plan first."); return; }
    if (paymentDraft.status !== "paid" && paymentDraft.status !== "pending") { setError("Choose whether the member has paid before saving."); return; }
    if (!currentPaymentPreview) {
      setError("Preview and review the server-calculated membership dates before saving this payment record.");
      return;
    }
    paymentSubmittingRef.current = true;
    try {
      const payload = {
        action: "record_payment", memberId: selectedMember, planId: selectedPlan,
        paymentMethod: paymentDraft.paymentMethod, status: paymentDraft.status,
        startsOn: paymentDraft.startsOn || null, note: paymentDraft.note,
        expectedStartsOn: currentPaymentPreview?.starts_on ?? null,
        expectedExpiresOn: currentPaymentPreview?.expires_on ?? null,
        expectedAmountInr: currentPaymentPreview?.amount_inr ?? null,
        expectedDurationMonths: currentPaymentPreview?.duration_months ?? null,
      };
      if (!globalThis.crypto?.subtle?.digest || !globalThis.crypto?.randomUUID) {
        throw new Error("This browser cannot prepare a secure payment request. Update your browser and try again; no payment record was submitted.");
      }
      const fingerprintBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
      const fingerprint = Array.from(new Uint8Array(fingerprintBytes)).map(value => value.toString(16).padStart(2, "0")).join("");
      const keyResult = await sendAction({ action: "get_payment_request_key", fingerprint });
      if (!keyResult || typeof keyResult.idempotencyKey !== "string") return;
      const idempotencyKey = keyResult.idempotencyKey;
      const result = await sendAction({ ...payload, idempotencyKey });
      if (result) {
        setPendingPaymentByMember(current => { const next = { ...current }; delete next[payload.memberId]; return next; });
        setPendingPaymentLookupUnavailable(current => { const next = { ...current }; delete next[payload.memberId]; return next; });
        const completed = await sendAction({ action: "complete_payment_request", fingerprint, idempotencyKey });
        if (!completed) {
          setMessage("Payment saved. Recovery cleanup could not be confirmed; refresh payment history before creating another identical entry.");
        }
        setSelectedMember("");
        setMemberSelector("");
        setSelectedPlan("");
        setPaymentDraft({ paymentMethod: "cash", status: "", startsOn: "", note: "" });
        setPaymentPreview(null);
        setLoadedTabs(current => current.filter(value => value !== tab));
        void refreshRecentPayments();
        router.refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The secure payment request could not be prepared. No payment record was submitted.");
    } finally {
      paymentSubmittingRef.current = false;
    }
  }
  async function cancelPayment(paymentId: string) {
    setConfirmation({ kind: "cancel", paymentId });
  }

  async function applyConfirmation() {
    const pending = confirmation;
    if (!pending || busy) return;
    const result = pending.kind === "cancel"
      ? await sendAction({ action: "cancel_payment", paymentId: pending.paymentId })
      : await sendAction({
          action: "confirm_payment",
          paymentId: pending.paymentId,
          startsOn: pending.preview.starts_on,
          expectedStartsOn: pending.preview.starts_on,
          expectedExpiresOn: pending.preview.expires_on,
          expectedAmountInr: pending.amountInr,
        });
    if (!result) return;
    const affectedPayment = payments.find(item => item.id === pending.paymentId);
    if (affectedPayment) {
      setPendingPaymentByMember(current => { const next = { ...current }; delete next[affectedPayment.member_id]; return next; });
      setPendingPaymentLookupUnavailable(current => { const next = { ...current }; delete next[affectedPayment.member_id]; return next; });
    }
    if (pending.kind === "cancel") {
      const cancelled = result.payment as Pick<Payment, "id" | "status" | "cancelled_at"> | undefined;
      if (cancelled) setPayments(items => items.map(item => item.id === pending.paymentId ? { ...item, ...cancelled } : item));
    }
    setConfirmation(null);
    setLoadedTabs(current => current.filter(value => value !== tab));
    void refreshRecentPayments();
    router.refresh();
  }
  async function confirmPayment(paymentId: string) {
    const payment = payments.find((item) => item.id === paymentId);
    if (!payment) {
      setError("The payment record is no longer available. Refresh payment history.");
      return;
    }
    setPaymentPreviewLoading(true);
    setError("");
    try {
      const previewResponse = await fetch("/api/gym/" + encodeURIComponent(siteId), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "preview_payment",
          memberId: payment.member_id,
          planId: payment.plan_id,
          startsOn: payment.requested_starts_on ?? null,
          paymentId: payment.id,
        }),
      });
      const previewResult = await previewResponse.json() as {
        error?: string;
        preview?: { starts_on: string; expires_on: string; current_expires_on: string | null; duration_months: number };
      };
      if (!previewResponse.ok || !previewResult.preview) {
        throw new Error(previewResult.error ?? "The membership period could not be calculated.");
      }
      const preview = previewResult.preview;
      const memberName = payment.member?.name ?? memberById.get(payment.member_id)?.name ?? "Member";
      const planName = payment.plan_name_snapshot || payment.plan?.name || planById.get(payment.plan_id)?.name || "Membership plan";
      setConfirmation({ kind: "confirm", paymentId, memberName, planName, amountInr: payment.amount_inr, preview });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The payment could not be confirmed.");
    } finally {
      setPaymentPreviewLoading(false);
    }
  }
  async function logReminder(member: Member, membership: Membership) {
    if (!globalThis.crypto?.randomUUID) {
      setError("This browser cannot create a secure reminder request. Update your browser and try again.");
      return;
    }
    const requestKey = reminderRequestKeysRef.current.get(membership.id) ?? crypto.randomUUID();
    reminderRequestKeysRef.current.set(membership.id, requestKey);
    setReminderBusy(membership.id + "manual");
    const result = await sendAction({
      action: "log_reminder", memberId: member.id, membershipId: membership.id,
      reminderType: "manual", idempotencyKey: requestKey,
    });
    setReminderBusy("");
    const record = result?.reminder as Reminder | undefined;
    if (record) {
      reminderRequestKeysRef.current.delete(membership.id);
      setReminders(items => [record, ...items.filter(item => item.id !== record.id)]);
      setReminderCount(count => count + (reminders.some(item => item.id === record.id) ? 0 : 1));
      setMessage("Reminder activity recorded. This does not confirm WhatsApp delivery.");
      setExpiringMembers(items => items.filter(item => item.item.id !== membership.id));
      setExpiredMembers(items => items.filter(item => item.item.id !== membership.id));
      setLoadedTabs(current => current.filter(value => value !== tab));
      router.refresh();
    } else {
      setLoadedTabs(current => current.filter(value => value !== tab));
    }
  }
  async function updateMember(event: FormEvent<HTMLFormElement>, member: Member) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await sendAction({
      action: "update_member", memberId: member.id, name: form.get("name"),
      whatsappNumber: String(form.get("whatsappCountryCode") ?? "+91") + String(form.get("whatsappNumber") ?? "").replace(/\D/g, ""), email: form.get("email"), location: form.get("location"),
      whatsappConsent: form.get("whatsappConsent") === "on",
      whatsappGeneralConsent: form.get("whatsappGeneralConsent") === "on",
      whatsappMarketingConsent: form.get("whatsappGeneralConsent") === "on" && form.get("whatsappMarketingConsent") === "on",
    });
    if (result) {
      const updated = result.member as Member | undefined;
      if (updated) setMembers(items=>items.map(item=>item.id===member.id?{...item,...updated}:item));
      setEditMember("");
      setLoadedTabs(current => current.filter(value => value !== tab));
      router.refresh();
    }
  }
  function communicationText(member: Member, type: CommunicationType, daysLeft: number | null, pendingPayment?: Payment) {
    const gym = profile?.gym_name ?? siteName;
    if (type === "welcome") return "Hi " + member.name + ", welcome to " + gym + "! We are happy to have you with us. Please contact us if you need any help.";
    if (type === "payment_reminder") return "Hi " + member.name + ", this is a reminder about your pending payment" + (pendingPayment ? " of " + money(pendingPayment.amount_inr) : "") + " at " + gym + ". Please contact us if you have already paid. Thank you.";
    if (type === "renewal_reminder") return "Hi " + member.name + ", your membership at " + gym + " " + (daysLeft === null ? "needs a renewal" : daysLeft < 0 ? "expired " + Math.abs(daysLeft) + " day(s) ago" : daysLeft === 0 ? "expires today" : "expires in " + daysLeft + " day(s)") + ". Please contact us to renew. Thank you!";
    if (type === "announcement") return "Hello " + member.name + ", an update from " + gym + ": [Add your announcement details].";
    if (type === "holiday") return "Hello " + member.name + ", a holiday notice from " + gym + ": [Add the date and details].";
    if (type === "membership_offer") return "Hi " + member.name + ", " + gym + " has a membership offer for you: [Add offer details and validity]. Reply if you would like to know more.";
    return "";
  }
  function preparePaymentReminder(payment: Payment) {
    if (readOnly) { setError("Renew access before preparing WhatsApp payment reminders."); return; }
    if (payment.status !== "pending") { setError("Only a confirmed pending payment can have a payment reminder."); return; }
    const member = memberById.get(payment.member_id);
    if (!member) {
      setError("Member details are not loaded. Refresh the member list before preparing a reminder.");
      return;
    }
    if (!member.whatsapp_general_consent) {
      setError("This member has not agreed to receive general WhatsApp messages. Do not send a payment reminder through WhatsApp.");
      return;
    }
    setMembers(items => items.some(item => item.id === member.id) ? items : [member, ...items]);
    setCommunicationTypes(current => ({ ...current, [member.id]: "payment_reminder" }));
    setCommunicationMessages(current => ({ ...current, [member.id]: communicationText(member, "payment_reminder", null, payment) }));
    setCommunicationMemberId(member.id);
    void loadPendingPayment(member);
    setTab("members");
    setMessage("Review the reminder, then open WhatsApp yourself. No message is sent automatically.");
  }

  function whatsappHref(member: Member, text: string) {
    return buildWhatsAppHref(member.whatsapp_number, text);
  }
  async function loadPendingPayment(member: Member) {
    const requestId = (communicationPaymentRequestIdsRef.current.get(member.id) ?? 0) + 1;
    communicationPaymentRequestIdsRef.current.set(member.id, requestId);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    setCommunicationPaymentLoading(member.id);
    setPendingPaymentByMember(current => { const next = { ...current }; delete next[member.id]; return next; });
    setPendingPaymentLookupUnavailable(current => ({ ...current, [member.id]: false }));
    try {
      const response = await fetch("/api/gym/" + encodeURIComponent(siteId) + "?collection=payments&memberId=" + encodeURIComponent(member.id) + "&status=pending&offset=0&limit=1", { signal: controller.signal });
      const result = await response.json() as { items?: Payment[] };
      if (!response.ok || !Array.isArray(result.items) || result.items.some(payment => payment.member_id !== member.id || payment.status !== "pending")) {
        throw new Error("Pending payment information is unavailable.");
      }
      if (communicationPaymentRequestIdsRef.current.get(member.id) !== requestId) return;
      setPendingPaymentByMember(current => ({ ...current, [member.id]: result.items?.[0] ?? null }));
      setPendingPaymentLookupUnavailable(current => ({ ...current, [member.id]: false }));
    } catch {
      if (communicationPaymentRequestIdsRef.current.get(member.id) !== requestId) return;
      setPendingPaymentByMember(current => {
        const next = { ...current };
        delete next[member.id];
        return next;
      });
      setPendingPaymentLookupUnavailable(current => ({ ...current, [member.id]: true }));
    } finally {
      window.clearTimeout(timeout);
      if (communicationPaymentRequestIdsRef.current.get(member.id) === requestId) setCommunicationPaymentLoading(current => current === member.id ? "" : current);
    }
  }

  async function toggleCommunication(member: Member) {
    if (communicationMemberId === member.id) { setCommunicationMemberId(""); return; }
    setCommunicationMemberId(member.id);
    if (!communicationMessages[member.id]) setCommunicationMessages(current => ({ ...current, [member.id]: communicationText(member, "welcome", null) }));
    void loadPendingPayment(member);
  }
  async function recordCommunication(member: Member, membership?: Membership) {
    const selectedType = communicationTypes[member.id] ?? "welcome";
    const text = communicationMessages[member.id] ?? communicationText(member, selectedType, null);
    const selectedMembership = membership ?? latestMembershipByMember.get(member.id);
    const daysRemaining = selectedMembership
      ? Math.floor((Date.parse(selectedMembership.expires_on + "T00:00:00Z") - Date.parse(currentDay + "T00:00:00Z")) / 86400000)
      : null;
    if (readOnly) { setError("Renew access before recording or opening WhatsApp messages from this workspace."); return; }
    if (!member.whatsapp_general_consent) { setError("General WhatsApp communication consent is required."); return; }
    if (!whatsappHref(member, text)) { setError("Enter a valid message and check the member's WhatsApp number before continuing."); return; }
    if (["membership_offer","custom"].includes(selectedType) && !member.whatsapp_marketing_consent) {
      setError("Separate promotional WhatsApp consent is required for membership offers."); return;
    }
    if (selectedType === "payment_reminder") {
      const lookupKnown = Object.prototype.hasOwnProperty.call(pendingPaymentByMember, member.id);
      const pendingPayment = pendingPaymentByMember[member.id];
      if (communicationPaymentLoading === member.id || !lookupKnown || pendingPaymentLookupUnavailable[member.id] || !pendingPayment) {
        setError("Pending payment information is unavailable or no unpaid payment is confirmed. Check payment history before preparing this reminder."); return;
      }
    }
    if (selectedType === "renewal_reminder" && (!selectedMembership || daysRemaining === null || daysRemaining > 7 || !member.whatsapp_consent)) {
      setError("A renewal reminder requires a current or expired membership within the seven-day reminder window and renewal consent."); return;
    }
    if (!globalThis.crypto?.randomUUID) { setError("This browser cannot create a secure communication record. Update your browser and try again."); return; }
    if (selectedType === "renewal_reminder") {
      if (!membership) { setError("A current or expired membership is required for a renewal reminder."); return; }
      await logReminder(member, membership);
      return;
    }
    if (!globalThis.crypto?.randomUUID) { setError("This browser cannot create a secure communication record. Update your browser and try again."); return; }
    const type = selectedType;
    const requestKey = communicationRequestKeysRef.current.get(member.id) ?? crypto.randomUUID();
    communicationRequestKeysRef.current.set(member.id, requestKey);
    setCommunicationBusy(member.id);
    const result = await sendAction({ action: "log_communication", memberId: member.id, messageType: type, messageText: text, idempotencyKey: requestKey });
    setCommunicationBusy("");
    const record = result?.communication as Communication | undefined;
    if (record) {
      communicationRequestKeysRef.current.delete(member.id);
      setCommunications(items => [record, ...items.filter(item => item.id !== record.id)]);
      setCommunicationCount(count => count + (communications.some(item => item.id === record.id) ? 0 : 1));
      setMessage("Communication activity recorded as owner-confirmed sent. WhatsApp delivery is not verified.");
    }
  }
  function dueType(days: number): string | null {
    return days <= 7 ? "manual" : null;
  }
  function reminderControls(member: Member, membership: Membership, days: number) {
    const type = dueType(days);
    if (!type) return null;
    if (readOnly) return <span className="gym-muted">{readOnlyReason === "deletion-pending" ? "Cancel deletion to manage reminders" : "Renew access to manage reminders"}</span>;
    if (membership.reminder_metadata_available === false) return <span className="gym-muted">Reminder history unavailable. Refresh before recording another reminder.</span>;
    if (!member.whatsapp_consent) return <span className="gym-muted">WhatsApp consent not given</span>;
    const latest = latestReminderByMembership.get(membership.id);
    const latestRecordedAt = latest?.recorded_at && (!membership.latest_reminder_at || latest.recorded_at > membership.latest_reminder_at)
      ? latest.recorded_at
      : membership.latest_reminder_at ?? latest?.recorded_at ?? null;
    const timing = days < 0 ? "expired on " + dateLabel(membership.expires_on) : days === 0 ? "expires today" : "expires on " + dateLabel(membership.expires_on);
    const defaultText = "Hi " + member.name + ", your membership at " + (profile?.gym_name ?? siteName) + " " + timing + ". Please contact us to renew." + (profile?.whatsapp_number ? " You can reach us at " + profile.whatsapp_number + "." : "") + " Thank you!";
    const text = reminderMessages[membership.id] ?? defaultText;
    const digits = member.whatsapp_number.replace(/\D/g, "");
    const whatsappNumber = digits.length === 10 ? "91" + digits : digits;
    const validWhatsappNumber = /^[1-9][0-9]{7,14}$/.test(whatsappNumber);
    const lastMarked = latestRecordedAt
      ? "Last marked sent: " + dateTimeLabel(latestRecordedAt, true)
      : "Not marked sent yet";
    const busyKey = membership.id + type;
    const href = validWhatsappNumber ? "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(text) : "";
    return <div className="gym-reminder-actions">
      <span className="gym-muted">{lastMarked}</span>
      <label className="gym-reminder-message">WhatsApp message<textarea rows={3} maxLength={1000} value={text} onChange={event=>setReminderMessages(current=>({...current,[membership.id]:event.target.value}))}/></label>
      {validWhatsappNumber
        ? <a className="gym-button gym-button--soft" href={href} target="_blank" rel="noopener noreferrer">Send WhatsApp message</a>
        : <span className="gym-muted">Add a valid WhatsApp number to contact this member</span>}
      <button className="gym-button gym-button--plain" type="button" disabled={!validWhatsappNumber || busy || reminderBusy === busyKey} onClick={() => void logReminder(member, membership)}>
        {reminderBusy === busyKey ? "Saving…" : "Record sent"}
      </button>
      <span className="gym-muted">Record this only after you send the message in WhatsApp.</span>
    </div>;
  }

  return <main className={(readOnly?"gym-shell gym-shell--readonly":"gym-shell")+(navCollapsed?" gym-shell--nav-collapsed":"")}>
    <header className="gym-header">
      <Link href="/dashboard" className="gym-brand"><span className="gym-brand-mark">B</span> BringMyWeb <span>/</span> Gym Manager</Link>
      <div><span className="gym-subscription">{subscriptionSource === "trial" && subscriptionCurrentExpiresAt ? "24-hour free trial until " + dateTimeLabel(subscriptionCurrentExpiresAt, true) : subscriptionSource === "complimentary_override" || subscriptionSource === "complimentary" ? "Complimentary publishing access active" : subscriptionCurrentExpiresAt ? "Paid publishing access until " + dateTimeLabel(subscriptionCurrentExpiresAt) : !readOnly ? "Publishing access active" : "No active access"}{upcomingSubscriptionPlans.length ? " · " + upcomingSubscriptionPlans.length + " upcoming plan" + (upcomingSubscriptionPlans.length === 1 ? "" : "s") : ""}{subscriptionExpiresAt && upcomingSubscriptionPlans.length ? " · Total access through " + dateTimeLabel(subscriptionExpiresAt, true) : ""}</span><button className="gym-button gym-button--plain gym-nav-toggle" type="button" aria-expanded={!navCollapsed} onClick={()=>setNavCollapsed(value=>!value)}>{navCollapsed?"Show navigation":"Hide navigation"}</button><button className="gym-button gym-button--plain" type="button" onClick={() => {setLoadedTabs(current => current.filter(value => value !== tab));router.refresh();}}>Refresh</button><Link href={"/dashboard/billing?site=" + encodeURIComponent(siteId) + "&returnTo=" + encodeURIComponent("/dashboard/sites/" + siteId + "/gym")} className="gym-top-link">Billing</Link></div>
    </header>
    {readOnly?<div className="gym-readonly-banner" role="status">
      <strong>{readOnlyReason === "trial-available" ? "Your Gym Manager workspace is ready" : readOnlyReason === "trial-expired" ? "Your 24-hour trial has ended" : readOnlyReason === "status-unavailable" ? "Access status unavailable" : "Read-only access"}</strong>
      <span>{readOnlyReason === "deletion-pending"
        ? "A website deletion request is pending. Your members, payments and renewal history remain available. Cancel the deletion request from My Sites to resume changes."
        : readOnlyReason === "trial-available"
          ? "Customize your website first. Your free 24-hour Gym Manager trial begins when you publish — no payment or owner approval required. Publishing unlocks member management, payment records, enquiries and membership renewals for 24 hours."
          : readOnlyReason === "trial-expired"
            ? "Your free trial has ended. Your gym records remain saved. Choose a publishing plan to restore member management."
            : readOnlyReason === "status-unavailable"
              ? "We could not verify your publishing entitlement. This does not mean your subscription has expired. Refresh this page or check Billing Centre before making a payment."
              : "Your Gym Manager subscription has expired. Your members, payments and renewal history are still available. Renew to make changes."}</span>
      {readOnlyReason === "deletion-pending" ? <Link href="/dashboard">Open My Sites</Link>
        : readOnlyReason === "trial-available" ? <Link href={"/dashboard/sites/"+encodeURIComponent(siteId)+"/edit"}>Customize website</Link>
          : readOnlyReason === "status-unavailable" ? <button className="gym-text-button" type="button" onClick={() => {setLoadedTabs(current => current.filter(value => value !== tab));router.refresh();}}>Refresh status</button>
            : <Link href={"/dashboard/billing?site="+encodeURIComponent(siteId)+"&returnTo="+encodeURIComponent("/dashboard/sites/"+siteId+"/gym")}>View publishing plans</Link>}
    </div>:null}
    {upcomingSubscriptionPlans.length ? <section className="gym-readonly-banner" aria-label="Upcoming subscription validity">
      <strong>Upcoming purchased access</strong>
      {upcomingSubscriptionPlans.map((plan, index) => <span key={plan.startsAt + "-" + index}>
        {plan.durationDays ? plan.durationDays + " days" : "Subscription"} starts {dateTimeLabel(plan.startsAt, true)}
        {plan.amountInr !== null ? " · ₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(plan.amountInr) : ""}
      </span>)}
      {subscriptionExpiresAt ? <span>Total purchased access currently ends {dateTimeLabel(subscriptionExpiresAt)}.</span> : null}
    </section> : null}
    {subscriptionSource === "trial" && subscriptionCurrentStartsAt && subscriptionCurrentExpiresAt ? <SiteTrialCountdown startedAt={subscriptionCurrentStartsAt} expiresAt={subscriptionCurrentExpiresAt} serverNow={trialServerNow} onExpire={() => {setLoadedTabs(current => current.filter(value => value !== tab));router.refresh();}} /> : null}
    <section className="gym-heading">
      <div><p className="gym-eyebrow">GYM MEMBERSHIP MANAGER</p><h1>{profile?.gym_name ?? siteName}</h1><p>Members, renewals and payments — without complicated gym software.</p></div>
      <div className="gym-heading-actions">{readOnlyReason !== "deletion-pending" ? <Link className="gym-button gym-button--soft" href={"/dashboard/sites/"+encodeURIComponent(siteId)+"/edit"}>Edit website</Link> : null}<Link className="gym-button gym-button--soft" href="/dashboard">My Sites</Link>{tab!=="members"?<button className="gym-button gym-button--primary" type="button" disabled={!profile||readOnly} onClick={openMemberForm}>＋ Add member</button>:null}</div>
    </section>
    <nav className={navCollapsed?"gym-tabs gym-tabs--collapsed":"gym-tabs"} role="tablist" aria-label="Gym Manager sections">
      {(["overview","members","expiring","payments","settings"] as const).map((key) => <button key={key} type="button" role="tab" aria-selected={tab===key} aria-controls={"gym-panel-"+key} tabIndex={tab===key?0:-1} disabled={!profile && key!=="settings"} id={"gym-tab-"+key} className={tab===key?"active":""} onKeyDown={event=>{const tabs=Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')??[]);const index=tabs.indexOf(event.currentTarget);const next=event.key==="ArrowRight"?(index+1)%tabs.length:event.key==="ArrowLeft"?(index-1+tabs.length)%tabs.length:event.key==="Home"?0:event.key==="End"?tabs.length-1:-1;if(next>=0){event.preventDefault();tabs[next]?.focus();tabs[next]?.click();}}} onClick={() => setTab(key)}>
        {({overview:"Overview",members:"Members",expiring:"Renewals",payments:"Payments",settings:"Settings"})[key]}
      </button>)}
      <Link href={"/dashboard/enquiries?site="+encodeURIComponent(siteId)} className="gym-enquiries-link">Enquiries ↗</Link>
    </nav>
    {error?<div className="gym-alert-row"><p className="gym-alert gym-alert--error" role="alert">{error}</p><button type="button" className="gym-button gym-button--soft" disabled={tabDataLoading} onClick={()=>{setError("");setTabLoadError(false);setLoadedTabs(current=>current.filter(value=>value!==tab));setTabRetryVersion(version=>version+1);router.refresh();}}>Retry loading</button></div>:null}
    {!error && tabLoadError && failedTab===tab?<button type="button" className="gym-button gym-button--soft" disabled={tabDataLoading} onClick={()=>{setError("");setTabRetryVersion(version=>version+1);}}>Retry failed {tab} data</button>:null}
    {message?<p className="gym-alert gym-alert--success" role="status">{message}</p>:null}
    {tabDataLoading?<p className="gym-muted" role="status">Loading workspace records…</p>:null}

    {tab==="overview"?<section className="gym-panel" id="gym-panel-overview" role="tabpanel" tabIndex={0} aria-labelledby="gym-tab-overview">
      <section className="gym-dashboard-welcome" aria-label="Gym dashboard summary">
        <div className="gym-dashboard-welcome-copy">
          <p className="gym-eyebrow">YOUR DAILY WORKSPACE</p>
          <h2>Your gym, at a glance.</h2>
          <p>Keep memberships moving, record payments and follow up with members from one place.</p>
          <div className="gym-dashboard-pulse">
            <span><strong>{summary ? summary.active_members : "—"}</strong> active members</span>
            <span><strong>{summary ? summary.expiring_soon + summary.expired : "—"}</strong> renewals to review</span>
            <span><strong>{financialSummary ? money(financialSummary.pending_total_inr) : "—"}</strong> to collect</span>
          </div>
        </div>
        <div className="gym-dashboard-actions" aria-label="Common gym tasks">
          <button type="button" className="gym-dashboard-action gym-dashboard-action--primary" disabled={!profile||readOnly} onClick={openMemberForm}><span className="gym-dashboard-action-icon" aria-hidden="true">＋</span><span><strong>Add a member</strong><small>Register someone new</small></span></button>
          <button type="button" className="gym-dashboard-action" disabled={!profile||readOnly} onClick={()=>{setSelectedMember("");setMemberSelector("");setPaymentDraft(current=>({...current,status:""}));setTab("payments");}}><span className="gym-dashboard-action-icon" aria-hidden="true">₹</span><span><strong>Record a payment</strong><small>Save money received or due</small></span></button>
          <button type="button" className="gym-dashboard-action" onClick={()=>setTab("expiring")}><span className="gym-dashboard-action-icon" aria-hidden="true">↻</span><span><strong>Review renewals</strong><small>See who needs a follow-up</small></span></button>
        </div>
      </section>
      {summary && summary.total_members===0 ? <section className="gym-first-member" aria-labelledby="gym-first-member-title"><div><p className="gym-eyebrow">GET STARTED</p><h2 id="gym-first-member-title">Add your first gym member</h2><p>Your gym profile is ready. Add a member to start recording memberships, renewals and payments. Nothing is added until you save a member.</p></div></section> : null}
      <section className="gym-stat-section" aria-labelledby="gym-membership-stats-title">
        <div className="gym-section-heading"><div><h2 id="gym-membership-stats-title">Membership overview</h2><p>Know who can currently use your gym.</p></div></div>
        <div className="gym-stat-grid gym-stat-grid--membership">
          <button type="button" className="gym-stat-card" onClick={()=>setTab("members")}><span>Total members</span><strong>{summary ? summary.total_members : "Unavailable"}</strong></button>
          <button type="button" className="gym-stat-card" onClick={()=>setTab("members")}><span>Active members</span><strong>{summary ? summary.active_members : "Unavailable"}</strong></button>
          <button type="button" className="gym-stat-card" onClick={()=>setTab("expiring")}><span>Expiring in 7 days</span><strong>{summary ? summary.expiring_soon : "Unavailable"}</strong></button>
          <button type="button" className="gym-stat-card" onClick={()=>setTab("expiring")}><span>Expired memberships</span><strong>{summary ? summary.expired : "Unavailable"}</strong></button>
        </div>
      </section>
      <section className="gym-stat-section" aria-labelledby="gym-financial-stats-title">
        <div className="gym-section-heading"><div><h2 id="gym-financial-stats-title">Financial overview</h2><p>Money received and payments still to collect.</p></div></div>
        <div className="gym-stat-grid gym-stat-grid--financial">
          <button type="button" className="gym-stat-card" onClick={()=>{setPaymentSearch("");setPaymentStatusFilter("paid");setPaymentMethodFilter("all");setPaymentMemberFilter("all");setPaymentMemberNameFilter("");setPaymentFromDate(currentDay.slice(0,7)+"-01");setPaymentToDate(currentDay);setTab("payments");}}><span>Collected this month</span><strong>{financialSummary ? money(financialSummary.paid_month_total_inr) : "Unavailable"}</strong></button>
          <button type="button" className="gym-stat-card" onClick={()=>{setPaymentSearch("");setPaymentStatusFilter("pending");setPaymentMethodFilter("all");setPaymentMemberFilter("all");setPaymentMemberNameFilter("");setPaymentFromDate("");setPaymentToDate("");setTab("payments");}}><span>Outstanding payments</span><strong>{financialSummary ? money(financialSummary.pending_total_inr) : "Unavailable"}</strong><small>Amount still to collect</small></button>
          <button type="button" className="gym-stat-card" onClick={()=>setTab("payments")}><span>Lifetime collections</span><strong>{financialSummary ? money(financialSummary.paid_total_inr) : "Unavailable"}</strong></button>
          <button type="button" className="gym-stat-card" onClick={()=>{setPaymentSearch("");setPaymentStatusFilter("pending");setPaymentMethodFilter("all");setPaymentMemberFilter("all");setPaymentMemberNameFilter("");setPaymentFromDate("");setPaymentToDate("");setTab("payments");}}><span>Unpaid records</span><strong>{financialSummary ? financialSummary.pending_count : "Unavailable"}</strong><small>Unpaid payment entries, not unique members</small></button>
        </div>
      </section>
      <div className="gym-quick-actions" aria-label="More gym tools"><button type="button" className="gym-button gym-button--primary" onClick={()=>{setSelectedMember("");setMemberSelector("");setPaymentDraft(current=>({...current,status:""}));setTab("payments");}}>Record payment</button><button type="button" className="gym-button gym-button--soft" onClick={()=>{setSelectedMember("");setMemberSelector("");setTab("expiring");}}>Review renewals</button><button type="button" className="gym-button gym-button--soft" onClick={()=>document.getElementById("gym-registration-qr")?.scrollIntoView({behavior:"smooth",block:"center"})}>View registration QR</button><button type="button" className="gym-button gym-button--plain" onClick={()=>setTab("members")}>Browse all members</button></div>
      <div className="gym-overview-grid">
        <section><div className="gym-section-heading"><div><h2>Needs attention</h2><p>Memberships expiring in the next 7 days.</p></div><button className="gym-text-button" type="button" onClick={() => setTab("expiring")}>View all →</button></div>
          {expiringMembers.slice(0,5).map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>{days===0?"Expires today":"Expires in "+days+" days"} · {dateLabel(item.expires_on)}</span></div>{reminderControls(member,item,days)}</article>)}
          {!initialExpiringAvailable?<p className="gym-empty" role="status">Upcoming membership records could not be verified. Retry loading before treating this list as empty.</p>:!expiringMembers.length?<p className="gym-empty">No memberships are expiring in the next 7 days.</p>:null}
          {initialExpiredAvailable && expiredMembers.length ? <div className="gym-overview-expired"><h3>Expired memberships</h3>{expiredMembers.slice(0,3).map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>Expired {dateLabel(item.expires_on)} · {Math.abs(days)} day{Math.abs(days)===1?"":"s"} overdue</span></div><button type="button" className="gym-text-button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(value=>value.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew membership</button></article>)}</div> : null}
          {!initialExpiredAvailable ? <p className="gym-empty" role="status">Expired membership records could not be verified.</p> : null}
        </section>
        <section className="gym-quick-card"><h2>Member registration QR</h2><p>Members scan this code to submit their details. You activate their membership after confirming payment.</p>
          {profile&&joinUrl&&!readOnly?<><div className="gym-qr"><QRCodeSVG id="gym-registration-qr" value={joinUrl} size={180} includeMargin title="Scan to register as a gym member"/></div><div className="gym-qr-actions"><a className="gym-text-link" href={joinUrl} target="_blank" rel="noopener noreferrer">Open registration page ↗</a><button type="button" className="gym-button gym-button--soft" onClick={()=>void shareJoinLink()}>Share / copy link</button><button type="button" className="gym-button gym-button--soft" onClick={()=>void downloadRegistrationQrPng()}>Download QR image</button><button type="button" className="gym-button gym-button--soft" onClick={printRegistrationPoster}>Print registration poster</button></div></>:<div className="gym-qr-unavailable" role="status"><strong>{readOnly?"Registration paused":!profile?"Gym profile required":"Registration link unavailable"}</strong><p>{readOnly?"New registrations are paused while this workspace is read-only. Renew Gym Manager access to accept new member registrations.":!profile?"Complete and save your gym name, WhatsApp number and location in Settings to enable registration.":"The secure registration link is not available in this environment yet. Refresh later or contact support; no incorrect link will be displayed."}</p>{!readOnly&&!profile?<button type="button" className="gym-button gym-button--soft" onClick={()=>setTab("settings")}>Complete gym profile</button>:!readOnly?<button type="button" className="gym-button gym-button--soft" onClick={()=>router.refresh()}>Retry configuration</button>:null}</div>}
        </section>
      </div>
      <section className="gym-activity-card"><div className="gym-section-heading"><div><h2>Recent payment activity</h2><p>The latest payment records currently available in this workspace.</p></div><button type="button" className="gym-text-button" onClick={()=>setTab("payments")}>View payments →</button></div>
        {recentPayments.map(payment=><article className="gym-activity-row" key={payment.id}><div><strong>{payment.member?.name??memberById.get(payment.member_id)?.name??"Gym member"}</strong><span>{payment.plan_name_snapshot||payment.plan?.name||planById.get(payment.plan_id)?.name||"Membership plan"} · {dateTimeLabel(payment.paid_at??payment.cancelled_at??payment.created_at,true)}</span></div><div><strong>{money(payment.amount_inr)}</strong><span className={payment.status==="paid"?"gym-status gym-status--paid":payment.status==="cancelled"?"gym-status":"gym-status gym-status--pending"}>{payment.status==="paid"?"Paid":payment.status==="cancelled"?"Cancelled":"Payment pending"}</span></div></article>)}
        {!recentPayments.length?<p className="gym-empty">No payments recorded yet. Once you record a payment, the latest activity will appear here.</p>:null}
      </section>
    </section>:null}

    {tab==="members"?<section className="gym-panel" id="gym-panel-members" role="tabpanel" tabIndex={0} aria-labelledby="gym-tab-members">
      <div className="gym-section-heading"><div><h2>Members</h2><p>Search members, update details and view their renewal status.</p></div><span className="gym-count">{summary ? summary.total_members : "Unavailable"}</span></div>
      {readOnly ? <p className="gym-muted" role="status">Member registration and changes are paused while this workspace is read-only. Existing member records remain available.</p> : null}
      <details id="gym-add-member-form" className="gym-member-add-details" open={memberFormOpen} onToggle={event=>setMemberFormOpen(event.currentTarget.open)}><summary>Add a member</summary><form className="gym-form gym-member-add" onSubmit={addMember}>
        <div className="gym-form-grid">
          <label>Full name<input id="gym-add-member-name" autoComplete="name" required minLength={2} maxLength={100} value={memberDraft.name} onChange={e=>setMemberDraft({...memberDraft,name:e.target.value})}/></label>
          <label>WhatsApp country code<select value={memberCountryCode} onChange={e=>setMemberCountryCode(e.target.value)}>{PHONE_COUNTRY_CODES.map(country=><option key={country.value} value={country.value}>{country.label}</option>)}</select></label>
          <label>WhatsApp number<input required type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="9876543210" value={memberDraft.whatsappNumber} onChange={e=>setMemberDraft({...memberDraft,whatsappNumber:e.target.value.replace(/\D/g,"")})}/></label>
          <label>Email (optional)<input type="email" autoComplete="email" value={memberDraft.email} onChange={e=>setMemberDraft({...memberDraft,email:e.target.value})}/></label>
          <label>Location (optional)<input maxLength={160} autoComplete="address-level2" value={memberDraft.location} onChange={e=>setMemberDraft({...memberDraft,location:e.target.value})}/></label>
        </div>
        <label className="gym-consent"><input type="checkbox" checked={memberDraft.whatsappConsent} onChange={e=>setMemberDraft({...memberDraft,whatsappConsent:e.target.checked})}/> Member has agreed to receive membership renewal reminders.</label><label className="gym-consent"><input type="checkbox" checked={memberDraft.whatsappGeneralConsent} onChange={e=>setMemberDraft({...memberDraft,whatsappGeneralConsent:e.target.checked,whatsappMarketingConsent:e.target.checked?memberDraft.whatsappMarketingConsent:false})}/> Member has agreed to receive general WhatsApp messages.</label><label className="gym-consent"><input type="checkbox" checked={memberDraft.whatsappMarketingConsent} disabled={!memberDraft.whatsappGeneralConsent} onChange={e=>setMemberDraft({...memberDraft,whatsappMarketingConsent:e.target.checked})}/> Member has separately agreed to promotional and membership-offer messages.</label>
        <button className="gym-button gym-button--primary" disabled={busy||readOnly}>{busy?"Registering member…":"Add member"}</button>
      </form></details>
      {newlyAddedMember ? <section className="gym-member-next-step" aria-live="polite"><div><strong>{newlyAddedMember.name} is registered</strong><p>The member is on your list. Registration alone does not activate a membership.</p></div><div><button type="button" className="gym-button gym-button--primary" disabled={readOnly} onClick={()=>{setSelectedMember(newlyAddedMember.id);setMemberSelector(newlyAddedMember.name+" — "+newlyAddedMember.whatsapp_number);setPaymentDraft(current=>({...current,status:"paid"}));setNewlyAddedMember(null);setTab("payments");}}>Record payment received</button><button type="button" className="gym-button gym-button--soft" disabled={readOnly} onClick={()=>{setSelectedMember(newlyAddedMember.id);setMemberSelector(newlyAddedMember.name+" — "+newlyAddedMember.whatsapp_number);setPaymentDraft(current=>({...current,status:"pending"}));setNewlyAddedMember(null);setTab("payments");}}>Record payment due later</button><button type="button" className="gym-button gym-button--plain" onClick={()=>setNewlyAddedMember(null)}>Finish later</button></div></section> : null}
      <div className="gym-search-row"><label className="gym-search">Search all members<input value={query} onChange={e=>{memberSearchAbortRef.current?.abort();memberSearchRequestIdRef.current++;setLoadingMore(false);setQuery(e.target.value);}} placeholder="Name, WhatsApp or email"/></label><span className="gym-muted" aria-live="polite">{loadingMore?"Searching members…":memberCount+" matching members"}</span></div>
      <div className="gym-member-list">{filteredMembers.map(member=>{
        const item=latestMembershipByMember.get(member.id); const plan=item?planById.get(item.plan_id):null;
        const active=!!item&&item.starts_on<=currentDay&&item.expires_on>=currentDay;
         const daysRemaining=item?Math.floor((Date.parse(item.expires_on+"T00:00:00Z")-Date.parse(currentDay+"T00:00:00Z"))/86400000):null;
        const history=memberHistoryById[member.id]??membershipHistoryByMember.get(member.id)??[];
        const historyCount=member.membership_summary?.membership_count??history.length;
        const daysLeft=daysRemaining;const pendingPayment=Object.prototype.hasOwnProperty.call(pendingPaymentByMember,member.id)?pendingPaymentByMember[member.id]??undefined:pendingPaymentsByMember.get(member.id);const canRenewal=daysLeft!==null&&daysLeft<=7&&member.whatsapp_consent;const selectedType=communicationTypes[member.id]??"welcome";const messageText=communicationMessages[member.id]??communicationText(member,selectedType,daysLeft,pendingPayment);const href=whatsappHref(member,messageText);const whatsappAvailability=getWhatsAppActionState(member.whatsapp_general_consent===true,member.whatsapp_number);
        return <article className="gym-member-card" key={member.id}>
          <div className="gym-member-main"><div className="gym-avatar">{member.name.slice(0,1).toUpperCase()}</div><div><strong>{member.name}</strong><span>{member.whatsapp_number}{member.email?" · "+member.email:""}</span><small>{member.membership_summary_available===false?"Membership status unavailable":item?(item.plan_name_snapshot??plan?.name??"Membership")+" · "+(active?(daysRemaining===0?"Expires today":daysRemaining===1?"1 day left":daysRemaining+" days left"):item.expires_on<currentDay?"Expired "+Math.abs(daysRemaining??0)+" days ago":"Not started")+" · expires "+dateLabel(item.expires_on):"No membership yet"}</small></div></div>
          <div className="gym-member-actions"><button className="gym-text-button" type="button" disabled={readOnly} onClick={()=>setEditMember(editMember===member.id?"":member.id)}>{editMember===member.id?"Close":"Edit"}</button><button className="gym-button gym-button--soft" type="button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(item=>item.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew / add plan</button><button className="gym-button gym-button--soft" type="button" disabled={!whatsappAvailability.enabled} aria-describedby={!whatsappAvailability.enabled?"gym-whatsapp-status-"+member.id:undefined} title={whatsappAvailability.reason==="consent-required"?"General WhatsApp consent is required":whatsappAvailability.reason==="invalid-number"?"Add a valid WhatsApp number to enable messaging":undefined} onClick={()=>void toggleCommunication(member)}>WhatsApp</button>{!whatsappAvailability.enabled?<span className="gym-muted" id={"gym-whatsapp-status-"+member.id} role="status">{whatsappAvailability.reason==="consent-required"?"Ask the member for general WhatsApp permission, then update their consent.":"Add a valid WhatsApp number in member details to enable messaging."}</span>:null}</div>
           {communicationMemberId===member.id && member.whatsapp_general_consent ? <div className="gym-communication-actions"><label>Message template<select value={selectedType} onChange={event=>{const next=event.target.value as CommunicationType;communicationRequestKeysRef.current.delete(member.id);setCommunicationTypes(current=>({...current,[member.id]:next}));setCommunicationMessages(current=>({...current,[member.id]:communicationText(member,next,daysLeft,pendingPayment)}));}}><option value="welcome">Welcome message</option>{communicationPaymentLoading===member.id?<option disabled value="checking">Checking pending payment…</option>:pendingPayment && !pendingPaymentLookupUnavailable[member.id]?<option value="payment_reminder">Payment reminder</option>:pendingPaymentLookupUnavailable[member.id]?<option disabled value="payment_reminder">Payment reminder (payment information unavailable)</option>:<option disabled value="payment_reminder">Payment reminder (no pending payment)</option>}{canRenewal?<option value="renewal_reminder">Membership renewal reminder</option>:<option disabled value="renewal_reminder">Membership renewal reminder (available within 7 days)</option>}<option value="announcement">Gym announcement</option><option value="holiday">Holiday notification</option>{member.whatsapp_marketing_consent?<option value="membership_offer">Membership offer (promotional)</option>:<option disabled value="membership_offer">Membership offer (promotional consent required)</option>}<option value="custom">Custom message</option></select></label><label>WhatsApp message<textarea rows={4} maxLength={1000} value={messageText} onChange={event=>{communicationRequestKeysRef.current.delete(member.id);setCommunicationMessages(current=>({...current,[member.id]:event.target.value}));}}/></label>{selectedType==="payment_reminder" && pendingPaymentLookupUnavailable[member.id] ? <button type="button" className="gym-button gym-button--soft" onClick={()=>void loadPendingPayment(member)} disabled={communicationPaymentLoading===member.id}>{communicationPaymentLoading===member.id?"Checking…":"Retry payment check"}</button>:null}{href && !readOnly && (selectedType!=="payment_reminder" || (!!pendingPayment && !pendingPaymentLookupUnavailable[member.id] && communicationPaymentLoading!==member.id)) && (selectedType!=="renewal_reminder" || canRenewal) && (selectedType!=="membership_offer" || member.whatsapp_marketing_consent===true) && (selectedType!=="custom" || !!messageText.trim()) ? <a className="gym-button gym-button--soft" href={href} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>:<span className="gym-muted">{readOnly?"Renew access to open WhatsApp from this workspace.":selectedType==="payment_reminder"?(pendingPaymentLookupUnavailable[member.id]?"Payment information is unavailable. Retry the check before opening WhatsApp.":"A confirmed pending payment is required."):selectedType==="renewal_reminder"?"Renewal reminders are available only within seven days of expiry with reminder consent.":selectedType==="membership_offer"?"Separate promotional consent is required.":selectedType==="custom"&&!messageText.trim()?"Enter a message before opening WhatsApp.":"Add a valid WhatsApp number and general consent."}</span>}<button type="button" className="gym-button gym-button--plain" disabled={readOnly||!href||!messageText.trim()||communicationBusy===member.id||(selectedType==="renewal_reminder"&&(!canRenewal||!item||reminderBusy===item.id+"manual"))||(selectedType==="membership_offer"&&!member.whatsapp_marketing_consent)||(selectedType==="payment_reminder"&&(!pendingPayment||pendingPaymentLookupUnavailable[member.id]||communicationPaymentLoading===member.id))} onClick={()=>void recordCommunication(member,item??undefined)}>{selectedType==="renewal_reminder"?"Record renewal reminder":communicationBusy===member.id?"Recording…":"Record as sent"}</button><span className="gym-muted">Record only after you send the message. This does not confirm delivery.</span></div>:null}
          {member.membership_summary_available===false?<p className="gym-muted">Complete membership history is temporarily unavailable. Refresh to retry; no membership status is assumed.</p>:historyCount>0?<details className="gym-history" onToggle={event=>{if(event.currentTarget.open)void loadMemberHistory(member.id);}}><summary>Renewal history ({historyCount})</summary>{memberHistoryLoadingId===member.id&&!memberHistoryById[member.id]?<p className="gym-muted">Loading this member&apos;s renewal history…</p>:history.map(h=><p key={h.id}>{h.plan_name_snapshot??planById.get(h.plan_id)?.name??"Plan"} · {typeof h.duration_months_snapshot==="number"?h.duration_months_snapshot+" month(s)":"Duration unavailable"} · {dateLabel(h.starts_on)} – {dateLabel(h.expires_on)}</p>)}{history.length<historyCount?<button type="button" className="gym-text-button" disabled={memberHistoryLoadingId===member.id} onClick={()=>void loadMoreMemberHistory(member.id)}>{memberHistoryLoadingId===member.id?"Loading…":"Load more for this member"}</button>:null}</details>:null}
          {editMember===member.id?<form className="gym-edit-form" onSubmit={event=>void updateMember(event,member)}>
            <label>Name<input name="name" defaultValue={member.name} required/></label><label>WhatsApp country code<select name="whatsappCountryCode" defaultValue={splitPhoneNumber(member.whatsapp_number).countryCode} onChange={event=>{["whatsappConsent","whatsappGeneralConsent","whatsappMarketingConsent"].forEach(name=>{const consent=event.currentTarget.form?.elements.namedItem(name);if(consent instanceof HTMLInputElement){consent.checked=false;if(name==="whatsappMarketingConsent")consent.disabled=true;}});}}>{PHONE_COUNTRY_CODES.map(country=><option key={country.value} value={country.value}>{country.label}</option>)}</select></label><label>WhatsApp<input name="whatsappNumber" type="tel" inputMode="numeric" autoComplete="tel-national" defaultValue={splitPhoneNumber(member.whatsapp_number).nationalNumber} required onChange={event=>{["whatsappConsent","whatsappGeneralConsent","whatsappMarketingConsent"].forEach(name=>{const consent=event.currentTarget.form?.elements.namedItem(name);if(consent instanceof HTMLInputElement){consent.checked=false;if(name==="whatsappMarketingConsent")consent.disabled=true;}});}}/></label>
            <label>Email (optional)<input name="email" type="email" defaultValue={member.email}/></label><label>Location (optional)<input name="location" defaultValue={member.location}/></label>
            <label className="gym-consent"><input name="whatsappConsent" type="checkbox" defaultChecked={member.whatsapp_consent}/> Membership renewal reminders consent</label><label className="gym-consent"><input name="whatsappGeneralConsent" type="checkbox" defaultChecked={member.whatsapp_general_consent===true} onChange={event=>{const marketing=event.currentTarget.form?.elements.namedItem("whatsappMarketingConsent");if(marketing instanceof HTMLInputElement){if(!event.currentTarget.checked)marketing.checked=false;marketing.disabled=!event.currentTarget.checked;}}}/> General WhatsApp communication consent</label><label className="gym-consent"><input name="whatsappMarketingConsent" type="checkbox" defaultChecked={member.whatsapp_marketing_consent===true} disabled={!member.whatsapp_general_consent} /> Separate promotional messages consent</label>
            <button className="gym-button gym-button--primary" disabled={busy||readOnly}>{busy?"Saving member…":"Save member"}</button>
          </form>:null}
        </article>;
      })}<h3 className="gym-group-title">Recent general WhatsApp communication ({communicationCount})</h3><p className="gym-muted">Separate from renewal reminder history. Entries are recorded only when the owner confirms sending; delivery is not verified.</p>{communications.slice(0,10).map(item=><article className="gym-row-card" key={item.id}><div><strong>{item.member_name??members.find(member=>member.id===item.member_id)?.name??"Gym member"} · {item.message_type.replaceAll("_"," ")}</strong><span>Owner marked sent · {Number.isFinite(Date.parse(item.recorded_at))?dateTimeLabel(item.recorded_at,true):"Time unavailable"} · Delivery not verified</span><p>{item.message_text}</p></div></article>)}{!communications.length?<p className="gym-empty">No general WhatsApp communication has been recorded.</p>:null}{communications.length<communicationCount?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreRecords("communications")}>{loadingMore?"Loading…":"Load more communication history ("+communications.length+" of "+communicationCount+")"}</button>:null}{members.length<memberCount?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreRecords("members")}>{loadingMore?"Loading…":"Load more members ("+members.length+" of "+memberCount+")"}</button>:null}{memberships.length<membershipCount?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreRecords("memberships")}>{loadingMore?"Loading…":"Load more renewal history ("+memberships.length+" of "+membershipCount+")"}</button>:null}{!tabDataLoading&&!tabLoadError&&!filteredMembers.length?<p className="gym-empty">{query.trim()?<>No matching members. <button type="button" className="gym-text-button" onClick={()=>{setQuery("");void searchAllMembers("");}}>Clear search</button></>:"No members yet. Add your first member above."}</p>:null}</div>
    </section>:null}

    {tab==="expiring"?<section className="gym-panel" id="gym-panel-expiring" role="tabpanel" tabIndex={0} aria-labelledby="gym-tab-expiring">
      <div className="gym-section-heading"><div><h2>Renewal reminders</h2><p>Manually contact members within seven days of expiry. WhatsApp messages are never sent automatically.</p></div><span className="gym-count">{summary ? summary.expiring_soon + " expiring · " + summary.expired + " expired" : "Membership totals unavailable"}</span></div>
      <label className="gym-search">Search renewal reminders<input type="search" value={expirySearch} onChange={event=>setExpirySearch(event.target.value)} placeholder="Member name, phone or email"/></label>
      <h3 className="gym-group-title">Expires today</h3>
      {filteredExpiringMembers.filter(({days})=>days===0).map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>{dateLabel(item.expires_on)} · Expires today</span><button className="gym-text-button" type="button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(value=>value.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew membership</button></div>{reminderControls(member,item,days)}</article>)}
      <h3 className="gym-group-title">Expires in the next 3 days</h3>
      {filteredExpiringMembers.filter(({days})=>days>0&&days<=3).map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>{dateLabel(item.expires_on)} · {days} day(s) left</span><button className="gym-text-button" type="button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(value=>value.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew membership</button></div>{reminderControls(member,item,days)}</article>)}
      <h3 className="gym-group-title">Expires in 4–7 days</h3>
      {filteredExpiringMembers.filter(({days})=>days>3&&days<=7).map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>{dateLabel(item.expires_on)} · {days} days left</span><button className="gym-text-button" type="button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(value=>value.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew membership</button></div>{reminderControls(member,item,days)}</article>)}
      {!tabDataLoading&&!tabLoadError&&!filteredExpiringMembers.length?<p className="gym-empty">{!initialExpiringAvailable?"Upcoming membership records could not be verified. Retry loading.":expirySearch.trim()?"No matching upcoming memberships.":"No upcoming expiries."}</p>:null}
      {summary !== null && expiringMembers.length<summary.expiring_soon?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreExpiryRecords("expiring")}>{loadingMore?"Loading…":"Load more expiring memberships ("+expiringMembers.length+" of "+summary.expiring_soon+")"}</button>:null}
      <h3 className="gym-group-title">Expired memberships</h3>
      {filteredExpiredMembers.map(({member,item,days})=><article className="gym-row-card" key={item.id}><div><strong>{member.name}</strong><span>Expired {dateLabel(item.expires_on)} · {Math.abs(days)} day{Math.abs(days)===1?"":"s"} overdue</span><button className="gym-text-button" type="button" disabled={readOnly} onClick={()=>{setPaymentMemberOptions(items=>[member,...items.filter(item=>item.id!==member.id)]);setSelectedMember(member.id);setMemberSelector(member.name+" — "+member.whatsapp_number);setTab("payments");}}>Renew membership</button></div>{reminderControls(member,item,days)}</article>)}
      {!tabDataLoading&&!tabLoadError&&!filteredExpiredMembers.length?<p className="gym-empty">{!initialExpiredAvailable?"Expired membership records could not be verified. Retry loading.":expirySearch.trim()?"No matching expired memberships.":"No expired memberships."}</p>:null}
      {summary !== null && expiredMembers.length<summary.expired?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreExpiryRecords("expired")}>{loadingMore?"Loading…":"Load more expired memberships ("+expiredMembers.length+" of "+summary.expired+")"}</button>:null}
      <h3 className="gym-group-title">Recent reminder activity</h3>
      <p className="gym-muted">These entries show when the owner recorded a reminder as sent. They do not confirm WhatsApp delivery.</p>
      {tabDataLoading&&!reminders.length?<p className="gym-muted" role="status">Loading reminder history…</p>:null}
      {reminders.slice().sort((a,b)=>b.recorded_at.localeCompare(a.recorded_at)).slice(0,visibleReminderCount).map(item=><article className="gym-row-card" key={item.id}><div><strong>{item.member_name??memberById.get(item.member_id)?.name??"Gym member"}</strong><span>Marked sent by owner · {Number.isFinite(Date.parse(item.recorded_at))?new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(item.recorded_at)):"Time unavailable"}</span></div></article>)}
      {!tabDataLoading&&!reminders.length?<p className="gym-empty">No reminder activity has been recorded yet.</p>:null}
      {reminders.length>visibleReminderCount?<button type="button" className="gym-button gym-button--soft" onClick={()=>setVisibleReminderCount(count=>count+10)}>Show 10 more loaded reminders</button>:null}
      {reminders.length<reminderCount?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore} onClick={()=>void loadMoreRecords("reminders")}>{loadingMore?"Loading…":"Load more reminder history ("+reminders.length+" of "+reminderCount+")"}</button>:null}
    </section>:null}

    {tab==="payments"?<section className="gym-panel" id="gym-panel-payments" role="tabpanel" tabIndex={0} aria-labelledby="gym-tab-payments">
      <div className="gym-section-heading"><div><h2>Payments & renewals</h2><p>Record the payment and activate only after confirming it is paid.</p></div></div>
      <form className="gym-form gym-payment-form" onSubmit={recordPayment}>
        <h3>Record membership payment</h3>
        <section className="gym-payment-step"><h4>1. Select member</h4>
          <label className="gym-payment-member-label">Search by member name or WhatsApp<input list="gym-payment-member-options" autoComplete="off" value={memberSelector} placeholder="Start typing a member's name or number" onChange={event=>{const value=event.target.value;setMemberSelector(value);setPaymentPreview(null);const match=paymentMemberOptions.find(member=>value===member.name+" — "+member.whatsapp_number);setSelectedMember(match?.id??"");if(value.trim().length>=2&&!match)void searchPaymentMembers(value);if(!value.trim())setSelectedMember("");}}/></label>
          <datalist id="gym-payment-member-options">{paymentMemberOptions.map(member=><option key={member.id} value={member.name+" — "+member.whatsapp_number}/>)}</datalist>
          {selectedMember ? <p className="gym-inline-confirmation">Selected: {memberById.get(selectedMember)?.name ?? "Member"} · {memberById.get(selectedMember)?.whatsapp_number ?? ""}</p> : <p className="gym-muted">{loadingMore?"Searching members…":"Choose a suggestion from the list. If the member is not shown, keep typing to search."}</p>}
        </section>
        <section className="gym-payment-step"><h4>2. Choose membership plan</h4>
          <label>Membership plan<select required value={selectedPlan} onChange={event=>{setSelectedPlan(event.target.value);setPaymentPreview(null);}}><option value="">Choose a saved plan</option>{activePlans.map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.duration_months} month{plan.duration_months===1?"":"s"} · {money(plan.price_inr)}</option>)}</select></label>
          {selectedPlan ? <p className="gym-inline-confirmation">{activePlans.find(plan=>plan.id===selectedPlan)?.name} · {activePlans.find(plan=>plan.id===selectedPlan)?.duration_months} month(s) · {money(activePlans.find(plan=>plan.id===selectedPlan)?.price_inr??0)}</p> : <p className="gym-muted">Plan price and duration come from the gym&apos;s saved membership plans.</p>}
          <label>Membership start date <input type="date" value={paymentDraft.startsOn} onChange={event=>{setPaymentDraft({...paymentDraft,startsOn:event.target.value});setPaymentPreview(null);}}/><small>Leave blank to use the server&apos;s recommended start date. You can choose a future date for advance bookings. {paymentDraft.startsOn?"Selected: "+dateLabel(paymentDraft.startsOn):"Date shown after preview in Indian format."}</small></label>
          <button type="button" className="gym-button gym-button--soft" disabled={paymentPreviewLoading||busy||readOnly||!selectedMember||!selectedPlan} onClick={()=>void previewPayment()}>{paymentPreviewLoading?"Calculating…":"Preview membership dates"}</button>
          {currentPaymentPreview ? <div className="gym-period-preview" aria-live="polite"><strong>Membership period calculated</strong><dl><div><dt>Plan amount</dt><dd>{money(currentPaymentPreview.amount_inr)}</dd></div><div><dt>Duration</dt><dd>{currentPaymentPreview.duration_months} month(s)</dd></div><div><dt>Starts</dt><dd>{dateLabel(currentPaymentPreview.starts_on)}</dd></div><div><dt>Expires</dt><dd>{dateLabel(currentPaymentPreview.expires_on)}</dd></div><div><dt>Current membership ends</dt><dd>{currentPaymentPreview.current_expires_on?dateLabel(currentPaymentPreview.current_expires_on):"No previous membership"}</dd></div></dl><p>The dates are calculated by the server and checked again when you save. A pending payment does not activate a membership.</p></div> : null}
        </section>
        <section className="gym-payment-step"><h4>3. Have you received the payment?</h4>
          <div className="gym-payment-choice" role="radiogroup" aria-label="Payment received">
            <label className={paymentDraft.status==="paid"?"selected":""}><input type="radio" name="gym-payment-status" value="paid" checked={paymentDraft.status==="paid"} onChange={()=>setPaymentDraft({...paymentDraft,status:"paid"})}/><span><strong>Yes, payment received</strong><small>Save the payment and create the membership period shown above.</small></span></label>
            <label className={paymentDraft.status==="pending"?"selected":""}><input type="radio" name="gym-payment-status" value="pending" checked={paymentDraft.status==="pending"} onChange={()=>setPaymentDraft({...paymentDraft,status:"pending"})}/><span><strong>No, payment is due later</strong><small>Save the unpaid amount. Do not activate the membership yet.</small></span></label>
          </div>
          <label>{paymentDraft.status==="paid"?"How was it paid?":paymentDraft.status==="pending"?"Expected payment method":"Payment method"} <select value={paymentDraft.paymentMethod} onChange={event=>setPaymentDraft({...paymentDraft,paymentMethod:event.target.value})}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="other">Other</option></select>{paymentDraft.status==="pending"?<small>This is only the expected method. No payment is marked as received until you confirm it.</small>:null}</label>
          <label>Payment note or reference (optional)<input maxLength={300} value={paymentDraft.note} onChange={event=>setPaymentDraft({...paymentDraft,note:event.target.value})}/></label>
        </section>
        <section className="gym-payment-step"><h4>4. Review and save</h4>
          {currentPaymentPreview && paymentDraft.status==="paid" ? <p className="gym-inline-confirmation">Payment received — membership will be created for the dates above.</p> : currentPaymentPreview && paymentDraft.status==="pending" ? <p className="gym-inline-confirmation">Payment is due later — no membership will be activated.</p> : !paymentDraft.status ? <p className="gym-muted">Select whether payment has been received or is due later.</p> : <p className="gym-muted">Choose a member and plan, then preview the membership dates before saving.</p>}
          <button className="gym-button gym-button--primary" disabled={busy||readOnly||!selectedMember||!selectedPlan||!paymentDraft.status||!currentPaymentPreview}>{busy?"Recording payment…":paymentDraft.status==="paid"?"Record payment & activate membership":paymentDraft.status==="pending"?"Record unpaid amount":"Choose payment status to continue"}</button>
        </section>
      </form>
      <h3 className="gym-group-title">Payment history</h3>
      {paymentFinancialTotals ? <p className="gym-muted">Filtered totals · Paid {money(paymentFinancialTotals.paidInr)} · Pending {money(paymentFinancialTotals.pendingInr)} · Cancelled {money(paymentFinancialTotals.cancelledInr)} · {paymentFinancialTotals.count} records</p> : null}
      <div className="gym-search-row"><label className="gym-search">Search loaded payments<input type="search" value={paymentSearch} onChange={event=>setPaymentSearch(event.target.value)} placeholder="Member, plan, amount, method or note"/></label><label className="gym-payment-filter">Payment status<select value={paymentStatusFilter} onChange={event=>setPaymentStatusFilter(event.target.value as "all" | Payment["status"])}><option value="all">All statuses</option><option value="paid">Paid</option><option value="pending">Pending</option><option value="cancelled">Cancelled</option></select></label><label className="gym-payment-filter">Payment method<select value={paymentMethodFilter} onChange={event=>setPaymentMethodFilter(event.target.value as "all" | Payment["payment_method"])}><option value="all">All methods</option><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="other">Other</option></select></label><label className="gym-payment-filter">Search member<input type="search" value={paymentMemberNameFilter} onChange={event=>setPaymentMemberNameFilter(event.target.value)} placeholder="Any member name"/></label><label className="gym-payment-filter">Specific member<select value={paymentMemberFilter} onChange={event=>setPaymentMemberFilter(event.target.value)}><option value="all">All members</option>{paymentMemberOptions.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></label><label className="gym-payment-filter">From date<input type="date" value={paymentFromDate} onChange={event=>{setPaymentFromDate(event.target.value);if(paymentToDate&&event.target.value>paymentToDate)setPaymentToDate("");}}/></label><label className="gym-payment-filter">To date<input type="date" min={paymentFromDate||undefined} value={paymentToDate} onChange={event=>setPaymentToDate(event.target.value)}/></label></div><p className="gym-muted" aria-live="polite">{paymentSearchLoading?"Searching payment history…":"Showing "+filteredPayments.length+" of "+paymentCount+" matching payment records. Search and filters apply to the loaded records."}</p><div className="gym-payment-cards">{filteredPayments.map(payment=><article className="gym-payment-card" key={payment.id}><div className="gym-payment-card-head"><strong>{payment.member?.name??memberById.get(payment.member_id)?.name??"Member"}</strong><span className={payment.status==="paid"?"gym-status gym-status--paid":payment.status==="cancelled"?"gym-status":"gym-status gym-status--pending"}>{payment.status==="paid"?"Paid":payment.status==="cancelled"?"Cancelled":"Payment pending"}</span></div><p>{payment.plan_name_snapshot||payment.plan?.name||planById.get(payment.plan_id)?.name||"Membership plan"}</p><strong className="gym-payment-card-amount">{money(payment.amount_inr)}</strong><small>{dateTimeLabel(payment.paid_at??payment.cancelled_at??payment.created_at,true)} · {paymentMethodLabel(payment.payment_method)}</small>{payment.note?<details className="gym-payment-note"><summary>View payment note</summary><small>{payment.note}</small></details>:null}<div className="gym-payment-card-actions">{payment.status==="pending"?<><button className="gym-button gym-button--primary" type="button" disabled={busy||readOnly||paymentPreviewLoading} onClick={()=>void confirmPayment(payment.id)}>Confirm payment</button>{memberById.get(payment.member_id)?.whatsapp_general_consent?<button className="gym-button gym-button--soft" type="button" onClick={()=>preparePaymentReminder(payment)}>Prepare reminder</button>:<span className="gym-muted">WhatsApp consent not given</span>}<button className="gym-button gym-button--soft" type="button" disabled={busy||readOnly} onClick={()=>void cancelPayment(payment.id)}>Cancel record</button></>:payment.status==="paid"?<button className="gym-button gym-button--soft" type="button" onClick={()=>downloadPaymentAcknowledgement(payment)}>Download acknowledgement</button>:<span className="gym-muted">Cancelled record</span>}</div></article>)}</div><div className="gym-table-wrap gym-payment-table-wrap"><table className="gym-table"><thead><tr><th>Member</th><th>Plan</th><th>Amount</th><th>Method</th><th>Status</th><th>Payment date</th><th>Reference / note</th><th>Action</th></tr></thead><tbody>
        {filteredPayments.map(payment=><tr key={payment.id}><td>{payment.member?.name??memberById.get(payment.member_id)?.name??"Member"}</td><td>{payment.plan_name_snapshot||payment.plan?.name||planById.get(payment.plan_id)?.name||"Plan"}</td><td>{money(payment.amount_inr)}</td><td>{paymentMethodLabel(payment.payment_method)}</td><td><span className={payment.status==="paid"?"gym-status gym-status--paid":payment.status==="cancelled"?"gym-status":"gym-status gym-status--pending"}>{payment.status==="paid"?"Manually confirmed":payment.status==="cancelled"?"Cancelled":"Pending"}</span></td><td>{dateTimeLabel(payment.paid_at??payment.cancelled_at??payment.created_at,true)}</td><td>{payment.note||payment.id.slice(0,8)}</td><td>{payment.status==="pending"?<><button className="gym-text-button" type="button" disabled={busy||readOnly} onClick={()=>void confirmPayment(payment.id)}>Confirm</button>{memberById.get(payment.member_id)?.whatsapp_general_consent?<button className="gym-text-button" type="button" onClick={()=>preparePaymentReminder(payment)}>Prepare reminder</button>:null}<button className="gym-text-button" type="button" disabled={busy||readOnly} onClick={()=>void cancelPayment(payment.id)}>Cancel</button></>:payment.status==="paid"?<button className="gym-text-button" type="button" onClick={()=>downloadPaymentAcknowledgement(payment)}>Receipt</button>:<span className="gym-muted">—</span>}</td></tr>)}
        {!tabDataLoading&&!filteredPayments.length?<tr><td colSpan={8}>{payments.length?"No loaded payments match these filters.":"No payments recorded yet."}</td></tr>:null}
      </tbody></table></div>{payments.length<paymentCount?<button type="button" className="gym-button gym-button--soft" disabled={loadingMore||paymentSearchLoading} onClick={()=>void loadMoreRecords("payments")}>{loadingMore?"Loading…":"Load more payments ("+payments.length+" of "+paymentCount+")"}</button>:null}
    </section>:null}

    {tab==="settings"?<section className="gym-panel" id="gym-panel-settings" role="tabpanel" tabIndex={0} aria-labelledby="gym-tab-settings">
      <div className="gym-section-heading"><div><h2>Settings</h2><p>Keep gym details and membership plans up to date.</p></div></div>
      <form className="gym-form" onSubmit={saveProfile}><h3>Gym details</h3><div className="gym-form-grid">
        <label>Gym name<input required minLength={2} maxLength={100} value={profileDraft.gymName} onChange={e=>setProfileDraft({...profileDraft,gymName:e.target.value})}/></label>
        <label>WhatsApp country code<select value={profileCountryCode} onChange={e=>setProfileCountryCode(e.target.value)}>{PHONE_COUNTRY_CODES.map(country=><option key={country.value} value={country.value}>{country.label}</option>)}</select></label>
        <label>WhatsApp number<input required type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="9876543210" value={profileDraft.whatsappNumber} onChange={e=>setProfileDraft({...profileDraft,whatsappNumber:e.target.value.replace(/\D/g,"")})}/></label>
        <label>Email (optional)<input type="email" value={profileDraft.email} onChange={e=>setProfileDraft({...profileDraft,email:e.target.value})}/></label>
        <label>Location (required)<input required minLength={2} maxLength={160} placeholder="City, area or full address" value={profileDraft.location} onChange={e=>setProfileDraft({...profileDraft,location:e.target.value})}/></label>
      </div><button className="gym-button gym-button--primary" disabled={busy||readOnly}>Save gym details</button></form>
      <section className="gym-form"><h3>Membership plans</h3><p className="gym-muted">Your active plans and prices are shown below. Disable a plan to stop offering it; existing membership records retain their original terms.</p>
        {plans.map(plan=><div className="gym-plan-row" key={plan.id}><div><strong>{plan.name}</strong><span>{plan.duration_months} month{plan.duration_months===1?"":"s"} · {money(plan.price_inr)}</span></div>
          <button className="gym-text-button" type="button" disabled={busy||readOnly} onClick={()=>void sendAction({action:"toggle_plan",planId:plan.id,active:!plan.is_active}).then(result=>{if(result)setPlans(items=>items.map(item=>item.id===plan.id?{...item,is_active:!item.is_active}:item));})}>{plan.is_active?"Disable":"Enable"}</button></div>)}
        <form className="gym-plan-create" onSubmit={addPlan}><label>Plan name<input required minLength={2} maxLength={60} value={planDraft.name} onChange={e=>setPlanDraft({...planDraft,name:e.target.value})}/></label>
          <label>Duration<select value={planDraft.duration} onChange={e=>setPlanDraft({...planDraft,duration:e.target.value})}><option value="1">1 month</option><option value="3">3 months</option><option value="6">6 months</option><option value="12">12 months</option></select></label>
          <label>Price (₹)<input required type="number" min="1" max="10000000" value={planDraft.price} onChange={e=>setPlanDraft({...planDraft,price:e.target.value})}/></label>
          <button className="gym-button gym-button--primary" disabled={busy||readOnly}>Add plan</button></form>
      </section>
      <section className="gym-quick-card gym-settings-qr"><h3>Member registration QR</h3><p>Share this code or link. New members do not get a login, and their membership is not activated until you confirm payment.</p>
        {profile&&joinUrl?<><QRCodeSVG value={joinUrl} size={132} includeMargin title="Scan to register as a gym member"/><a className="gym-text-link" href={joinUrl} target="_blank" rel="noopener noreferrer">Open registration page ↗</a></>:<p className="gym-muted">{profile?"The secure registration link is not available right now. Refresh later or contact support.":"Save gym details above before sharing a registration link."}</p>}</section>
    </section>:null}
    <dialog ref={confirmationDialogRef} className="gym-confirm-dialog" aria-labelledby="gym-confirm-title" onCancel={event => { event.preventDefault(); if (!busy) setConfirmation(null); }}>
      {confirmation ? <>
        <p className="gym-eyebrow">PLEASE CONFIRM</p>
        <h2 id="gym-confirm-title">{confirmation.kind === "cancel" ? "Cancel this pending payment?" : "Confirm membership renewal"}</h2>
        {confirmation.kind === "cancel" ? <p>No membership will be activated from this pending record. The payment record will remain in your history as cancelled.</p> : <>
          <dl>
            <div><dt>Member</dt><dd>{confirmation.memberName}</dd></div>
            <div><dt>Membership</dt><dd>{confirmation.planName} · {confirmation.preview.duration_months} month(s)</dd></div>
            <div><dt>Amount received</dt><dd>{money(confirmation.amountInr)}</dd></div>
            <div><dt>Current expiry</dt><dd>{confirmation.preview.current_expires_on ? dateLabel(confirmation.preview.current_expires_on) : "No previous membership"}</dd></div>
            <div><dt>New membership period</dt><dd>{dateLabel(confirmation.preview.starts_on)} – {dateLabel(confirmation.preview.expires_on)}</dd></div>
          </dl>
          <p>Confirm only if the payment has actually been received. The server will recheck the membership dates before saving.</p>
        </>}
        <div className="gym-confirm-actions">
          <button type="button" className="gym-button gym-button--soft" disabled={busy} onClick={() => setConfirmation(null)}>Go back</button>
          <button type="button" className="gym-button gym-button--primary" disabled={busy} onClick={() => void applyConfirmation()}>{busy ? "Saving…" : confirmation.kind === "cancel" ? "Confirm cancellation" : "Confirm payment & renew"}</button>
        </div>
      </> : null}
    </dialog>
    <footer className="gym-footer"><span>Simple membership management by BringMyWeb</span><Link href="/dashboard">Back to My Sites</Link></footer>
  </main>;
}
