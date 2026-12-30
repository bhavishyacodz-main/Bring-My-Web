const productionRef = "noclvtkwkgyxatfjokra";

export function checkDeployment(env: NodeJS.ProcessEnv) {
  const target = env.BMW_ENVIRONMENT;
  const branch = env.RENDER_GIT_BRANCH || env.VERCEL_GIT_COMMIT_REF;
  if (branch === "perfection-started-0.1" && target !== "staging") {
    throw new Error("The development branch requires BMW_ENVIRONMENT=staging on hosted deployments.");
  }
  if (branch === "editing-plus-web-betterment" && target === "staging") {
    throw new Error("Use the development branch for staging deployments.");
  }
  // Existing installations can opt in without changing the active release.
  if (target === undefined) return;
  if (target !== "staging" && target !== "production") {
    throw new Error("BMW_ENVIRONMENT must be staging or production.");
  }
  const ref = target === "production" ? productionRef : env.BMW_STAGING_PROJECT_REF;
  if (!ref || !/^[a-z]{20}$/.test(ref) || (target === "staging" && ref === productionRef)) {
    throw new Error("Use a separate BMW_STAGING_PROJECT_REF for staging.");
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL !== "https://" + ref + ".supabase.co") {
    throw new Error("Supabase project does not match BMW_ENVIRONMENT.");
  }
  if (target === "staging") {
    if (env.RAZORPAY_MODE !== "test" || (env.RAZORPAY_KEY_ID && !env.RAZORPAY_KEY_ID.startsWith("rzp_test_")) ||
        env.BILLING_LIVE_COMMERCIAL_APPROVED !== "false") {
      throw new Error("Staging requires Razorpay Test mode and disabled Live billing.");
    }
    if (!env.APP_URL || env.APP_URL !== env.NEXT_PUBLIC_APP_URL ||
        (env.RENDER_EXTERNAL_URL && env.RENDER_EXTERNAL_URL !== env.APP_URL)) {
      throw new Error("Use the same staging origin for application URLs and Render callbacks.");
    }
  } else if (env.RAZORPAY_MODE !== "live" || !env.RAZORPAY_KEY_ID?.startsWith("rzp_live_")) {
    throw new Error("Production requires Razorpay Live mode and a Live key ID.");
  }
}
