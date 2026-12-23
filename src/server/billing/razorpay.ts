import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";

export type RazorpayMode = "test" | "live";

export type RazorpayCredentials = {
  keyId: string;
  keySecret: string;
  mode?: RazorpayMode;
};

export type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  attempts: number;
};

export type RazorpayOrderWithReceipt = RazorpayOrder & {
  receipt: string;
  notes: Record<string, unknown>;
};

export class RazorpayApiError extends Error {
  readonly status: number;
  readonly providerCode: string | null;
  readonly providerField: string | null;
  readonly providerReason: string | null;
  readonly providerSource: string | null;
  readonly providerStep: string | null;
  readonly providerDescription: string | null;

  constructor(
    status: number,
    providerCode: string | null,
    providerField: string | null,
    providerReason: string | null,
    providerSource: string | null,
    providerStep: string | null,
    providerDescription: string | null,
  ) {
    super("Razorpay rejected the API request.");
    this.name = "RazorpayApiError";
    this.status = status;
    this.providerCode = providerCode;
    this.providerField = providerField;
    this.providerReason = providerReason;
    this.providerSource = providerSource;
    this.providerStep = providerStep;
    this.providerDescription = providerDescription;
  }
}

function providerApiError(response: Response, payload: unknown): RazorpayApiError {
  const root = payload && typeof payload === "object" && !Array.isArray(payload)
    ? payload as Record<string, unknown> : {};
  const raw = root.error && typeof root.error === "object" && !Array.isArray(root.error)
    ? root.error as Record<string, unknown> : {};
  const token = (value: unknown) =>
    typeof value === "string" && /^[A-Z0-9_]{1,80}$/i.test(value) ? value : null;
  const description = typeof raw.description === "string"
    ? raw.description.replace(/[\\r\\n\\t]+/g, " ").replace(/\\s{2,}/g, " ").trim()
    : null;
  return new RazorpayApiError(
    response.status, token(raw.code), token(raw.field), token(raw.reason),
    token(raw.source), token(raw.step),
    description && description.length <= 180 &&
      !/(?:rzp_(?:test|live)_|authorization|basic\\s+[a-z0-9+/=]+|secret|password|token)/i.test(description)
      ? description : null,
  );
}

export function isRazorpayTestKeyId(keyId: string | undefined): keyId is string {
  return typeof keyId === "string" && /^rzp_test_[A-Za-z0-9]+$/.test(keyId);
}

export function isRazorpayLiveKeyId(keyId: string | undefined): keyId is string {
  return typeof keyId === "string" && /^rzp_live_[A-Za-z0-9]+$/.test(keyId);
}

export function isRazorpayKeyId(keyId: string | undefined, mode: RazorpayMode): keyId is string {
  return mode === "live" ? isRazorpayLiveKeyId(keyId) : isRazorpayTestKeyId(keyId);
}

function basicAuthorization(credentials: RazorpayCredentials) {
  const mode = credentials.mode ?? "test";
  if (!isRazorpayKeyId(credentials.keyId, mode) || !credentials.keySecret) {
    throw new Error(`Razorpay ${mode === "live" ? "Live" : "Test"} Mode credentials are required.`);
  }
  return "Basic " + Buffer.from(credentials.keyId + ":" + credentials.keySecret).toString("base64");
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!rawBody || !signature || !secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const supplied = Buffer.from(signature, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function createRazorpayOrder(input: {
  credentials: RazorpayCredentials;
  amountInr: number;
  receipt: string;
  siteId: string;
  billingOrderId: string;
  fetcher?: typeof fetch;
}): Promise<RazorpayOrder> {
  if (!Number.isSafeInteger(input.amountInr) || input.amountInr < 1 ||
      !Number.isSafeInteger(input.amountInr * 100) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:-[1-9][0-9]{0,2})?$/i.test(input.receipt) ||
      !/^[0-9a-f-]{36}$/i.test(input.siteId) ||
      !/^[0-9a-f-]{36}$/i.test(input.billingOrderId)) {
    throw new Error("Invalid Razorpay order details.");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: basicAuthorization(input.credentials),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amountInr * 100,
      currency: "INR",
      receipt: input.receipt,
      notes: { billing_order_id: input.billingOrderId, site_id: input.siteId },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => null) as (Partial<RazorpayOrder> & {
    error?: { code?: unknown; field?: unknown; reason?: unknown; source?: unknown; step?: unknown; description?: unknown };
  }) | null;
  if (!response.ok) {
    const providerError = payload?.error;
    const safeToken = (value: unknown) =>
      typeof value === "string" && /^[A-Z0-9_]{1,80}$/i.test(value) ? value : null;
    const safeDescription = (value: unknown) => {
      if (typeof value !== "string") return null;
      const normalized = value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
      if (!normalized || normalized.length > 180 ||
          /(?:rzp_(?:test|live)_|authorization|basic\s+[a-z0-9+/=]+|secret|password|token)/i.test(normalized)) return null;
      return normalized;
    };
    throw new RazorpayApiError(
      response.status,
      safeToken(providerError?.code),
      safeToken(providerError?.field),
      safeToken(providerError?.reason),
      safeToken(providerError?.source),
      safeToken(providerError?.step),
      safeDescription(providerError?.description),
    );
  }
  if (!payload || typeof payload.id !== "string" ||
      !/^order_[A-Za-z0-9]{8,40}$/.test(payload.id) ||
      payload.amount !== input.amountInr * 100 || payload.currency !== "INR" ||
      payload.status !== "created" || !Number.isSafeInteger(payload.attempts) || payload.attempts !== 0) {
    throw new Error("Razorpay did not create a valid provider order.");
  }
  return payload as RazorpayOrder;
}

export async function fetchRazorpayOrdersByReceipt(input: {
  credentials: RazorpayCredentials;
  receipt: string;
  fetcher?: typeof fetch;
}): Promise<RazorpayOrderWithReceipt[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:-[1-9][0-9]{0,2})?$/i.test(input.receipt)) {
    throw new Error("Invalid Razorpay receipt reference.");
  }
  const fetcher = input.fetcher ?? fetch;
  const query = new URLSearchParams({ receipt: input.receipt, count: "100" });
  const response = await fetcher("https://api.razorpay.com/v1/orders?" + query.toString(), {
    method: "GET",
    headers: { Authorization: basicAuthorization(input.credentials) },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => null) as { items?: unknown } | null;
  if (!response.ok || !payload || !Array.isArray(payload.items)) {
    throw new Error("Razorpay receipt reconciliation failed.");
  }
  return payload.items.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Razorpay returned an invalid receipt lookup result.");
    }
    const item = value as Record<string, unknown>;
    if (typeof item.id !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(item.id) ||
        !Number.isSafeInteger(item.amount) || item.currency !== "INR" ||
        typeof item.status !== "string" || !Number.isSafeInteger(item.attempts) ||
        typeof item.receipt !== "string" || !item.notes || typeof item.notes !== "object" || Array.isArray(item.notes)) {
      throw new Error("Razorpay returned an invalid receipt lookup result.");
    }
    return {
      id: item.id,
      amount: item.amount as number,
      currency: "INR",
      status: item.status,
      attempts: item.attempts as number,
      receipt: item.receipt,
      notes: item.notes as Record<string, unknown>,
    };
  });
}

export async function fetchRazorpayOrder(input: {
  credentials: RazorpayCredentials;
  orderId: string;
  fetcher?: typeof fetch;
}): Promise<RazorpayOrder> {
  if (!/^order_[A-Za-z0-9]{8,40}$/.test(input.orderId)) {
    throw new Error("Invalid Razorpay order reference.");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher("https://api.razorpay.com/v1/orders/" + encodeURIComponent(input.orderId), {
    method: "GET",
    headers: { Authorization: basicAuthorization(input.credentials) },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => null) as (Partial<RazorpayOrder> & { error?: unknown }) | null;
  if (!response.ok) throw providerApiError(response, payload);
  if (!payload || payload.id !== input.orderId ||
      !Number.isSafeInteger(payload.amount) || payload.currency !== "INR" ||
      typeof payload.status !== "string" || !Number.isSafeInteger(payload.attempts) || (payload.attempts as number) < 0) {
    throw new Error("Razorpay order verification failed.");
  }
  return payload as RazorpayOrder;
}


export type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
};

export async function fetchRazorpayPayment(input: {
  credentials: RazorpayCredentials;
  paymentId: string;
  fetcher?: typeof fetch;
}): Promise<RazorpayPayment> {
  if (!/^pay_[A-Za-z0-9]{8,40}$/.test(input.paymentId)) {
    throw new Error("Invalid Razorpay payment reference.");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(
    "https://api.razorpay.com/v1/payments/" + encodeURIComponent(input.paymentId),
    {
      method: "GET",
      headers: { Authorization: basicAuthorization(input.credentials) },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  );
  const payment = await response.json().catch(() => null) as Partial<RazorpayPayment> | null;
  if (!response.ok || !payment || payment.id !== input.paymentId ||
      typeof payment.order_id !== "string" || !/^order_[A-Za-z0-9]{8,40}$/.test(payment.order_id) ||
      typeof payment.amount !== "number" || !Number.isSafeInteger(payment.amount) || payment.amount < 1 ||
      payment.currency !== "INR" || typeof payment.status !== "string") {
    throw new Error("The payment could not be verified against Razorpay.");
  }
  return payment as RazorpayPayment;
}

export type RazorpayRefund = {
  id: string;
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
};

export async function fetchRazorpayRefund(input: {
  credentials: RazorpayCredentials;
  paymentId: string;
  refundId: string;
  fetcher?: typeof fetch;
}): Promise<RazorpayRefund> {
  if (!/^pay_[A-Za-z0-9]{8,40}$/.test(input.paymentId) ||
      !/^rfnd_[A-Za-z0-9]{8,40}$/.test(input.refundId)) {
    throw new Error("Invalid Razorpay refund reference.");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(
    "https://api.razorpay.com/v1/payments/" + encodeURIComponent(input.paymentId) +
      "/refunds/" + encodeURIComponent(input.refundId),
    {
      method: "GET",
      headers: { Authorization: basicAuthorization(input.credentials) },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  );
  const refund = await response.json().catch(() => null) as Partial<RazorpayRefund> | null;
  if (!response.ok || !refund || refund.id !== input.refundId ||
      refund.payment_id !== input.paymentId || !Number.isSafeInteger(refund.amount) ||
      refund.currency !== "INR" || typeof refund.status !== "string") {
    throw new Error("The refund could not be verified against Razorpay.");
  }
  return refund as RazorpayRefund;
}


export async function fetchRazorpayOrderPayments(input: {
  credentials: RazorpayCredentials;
  orderId: string;
  fetcher?: typeof fetch;
}): Promise<Array<{ id: string; order_id: string; amount: number; currency: string; status: string }>> {
  if (!/^order_[A-Za-z0-9]{8,40}$/.test(input.orderId)) {
    throw new Error("Invalid Razorpay order reference.");
  }
  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(
    "https://api.razorpay.com/v1/orders/" + encodeURIComponent(input.orderId) + "/payments?count=100",
    {
      method: "GET",
      headers: { Authorization: basicAuthorization(input.credentials) },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  );
  const payload = await response.json().catch(() => null) as { items?: unknown; error?: unknown } | null;
  if (!response.ok) throw providerApiError(response, payload);
  if (!payload || !Array.isArray(payload.items)) {
    throw new Error("Razorpay payment reconciliation returned an invalid response.");
  }
  return payload.items.filter((item): item is Record<string, unknown> =>
    Boolean(item) && typeof item === "object" && !Array.isArray(item)
  ).map((item) => {
    if (typeof item.id !== "string" || typeof item.order_id !== "string" ||
        item.order_id !== input.orderId ||
        !Number.isSafeInteger(item.amount) || typeof item.currency !== "string" ||
        typeof item.status !== "string") {
      throw new Error("Razorpay returned an invalid or mismatched order payment.");
    }
    return {
      id: item.id,
      order_id: item.order_id,
      amount: item.amount as number,
      currency: item.currency,
      status: item.status,
    };
  });
}
