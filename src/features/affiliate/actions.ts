"use server";

import { referralDestination } from "./campaigns";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

const errors: Record<string,string> = {
  invalid: "This invitation or request is unavailable. Check the link and try again.",
  self: "You can’t use your own referral link.",
  existing: "This account already has a referral or checkout history. You can still use BringMyWeb directly.",
  upi: "Enter a valid UPI ID such as name@bank.",
  reference: "Enter the 12-digit UPI reference from the completed transfer.",
  reason: "Give the partner a reason in 5–180 characters.",
  stale: "The payout status has changed. Refresh to check it before taking another action.",
  duplicate: "That transfer reference is already recorded. Check the payment history.",
};
const unavailable = "Couldn’t confirm the update. Refresh and check the current status before retrying.";

export async function affiliateAction(_previous: string, form: FormData): Promise<string> {
  const action = String(form.get("action"));
  const owner = ["reserve","return","paid"].includes(action);
  if (!owner && !["join","accept","request"].includes(action)) return errors.invalid;
  const id = String(form.get("id") || "");
  const value = String(form.get("value") || "").trim();
  if (value.length > 180 || (action === "accept" && !/^[a-f0-9]{16}$/.test(value))) return errors.invalid;
  if ((owner || action === "request") && !/^[a-f0-9-]{36}$/.test(id)) return errors.invalid;
  if (action === "join" && form.get("agree") !== "yes") return "Please accept the partner terms.";
  if (action === "paid" && form.get("confirmed") !== "yes") return "Confirm the transfer succeeded first.";
  let result: string;
  try {
    const auth = await createClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return "Your session expired. Sign in again to continue.";
    if (owner && (!isOwnerUserId(user.id) || !(await hasOwnerStepUp(auth)))) {
      return "Verify your identity in Owner Console first.";
    }
    const response = await createServiceClient().rpc("affiliate_action", {
      p_actor:user.id, p_action:action, p_id:owner || action === "request" ? id : null, p_value:value,
    });
    if (response.error) return unavailable;
    result = response.data;
  } catch { return unavailable; }
  if (result === "accepted") redirect(referralDestination(form.get("design")));
  if (result !== "joined" && result !== "saved") return errors[result] || unavailable;
  revalidatePath("/dashboard/affiliate");
  revalidatePath("/dashboard/owner/affiliates");
  return "";
}
