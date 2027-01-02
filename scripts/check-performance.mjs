import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
let passed = 0;

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function verify(label, condition, detail = "") {
  if (condition) {
    passed += 1;
    process.stdout.write("PASS " + label + (detail ? " — " + detail : "") + "\n");
  } else {
    failures.push(label + (detail ? " — " + detail : ""));
    process.stdout.write("FAIL " + label + (detail ? " — " + detail : "") + "\n");
  }
}

function walk(directory, { allowMissing = false } = {}) {
  const absolute = resolve(root, directory);
  let entries;
  try {
    entries = readdirSync(absolute, { withFileTypes: true });
  } catch (error) {
    if (allowMissing && error && error.code === "ENOENT") return [];
    throw new Error("Unable to scan performance input directory " + directory + ": " + String(error));
  }
  return entries.flatMap((entry) => {
    const path = join(absolute, entry.name);
    return entry.isDirectory() ? walk(relative(root, path)) : [path];
  });
}

function byteSize(path) {
  try {
    return statSync(resolve(root, path)).size;
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw new Error("Unable to inspect performance budget file " + path + ": " + String(error));
  }
}

process.stdout.write("\n=== BringMyWeb performance architecture checks ===\n");

const cssBudgets = [
  ["src/app/globals.css", 180 * 1024],
  ["src/features/billing/commerce.css", 38 * 1024],
  ["src/app/templates/catalogue.css", 20 * 1024],
  ["src/features/templates/packages/bio-studio/v1/styles.css", 24 * 1024],
  // Raised from 20 KiB to 40 KiB: the Gym template now ships cinematic-hero, palette and responsive layers.
  // The ceiling still guards against uncontrolled growth.
  ["src/features/templates/packages/gym-membership-manager/v1/styles.css", 40 * 1024],
  ["src/features/templates/packages/skillbridge-education/v1/styles.css", 55 * 1024],
];
for (const [path, budget] of cssBudgets) {
  const size = byteSize(path);
  verify(
    "CSS budget " + path,
    size !== null && size <= budget,
    size === null ? "file missing" : (size / 1024).toFixed(1) + " KiB / " + (budget / 1024).toFixed(0) + " KiB",
  );
}

const publishedRenderer = read("src/features/templates/published-template-renderer.tsx");
const launchTemplates = [
  "./packages/bio-studio/v1/Template.jsx",
  "./packages/gym-membership-manager/v1/Template.jsx",
  "./packages/skillbridge-education/v1/Template.jsx",
];
for (const path of launchTemplates) {
  verify(
    "Published template is split into its own chunk: " + path,
    publishedRenderer.includes('dynamic(() => import("' + path + '")'),
  );
}
verify(
  "Published renderer has no eager launch-template imports",
  !/^import\s+(?!type\b).*from\s+["']\.\/packages\/(?:bio-studio|gym-membership-manager|skillbridge-education)\/v1\/Template/m.test(publishedRenderer),
);

const proxy = read("src/proxy.ts");
verify("Public published-site route bypasses session refresh", proxy.includes('pathname.startsWith("/s/")') && proxy.includes("s(?:/|$)"));
verify("Public API route bypasses session refresh", proxy.includes('pathname.startsWith("/api/public/")') && proxy.includes("api/public(?:/|$)"));
verify("Proxy matcher excludes the same public asset classes as its runtime guard",
  ["avif", "svg", "jpe?g", "webp", "css", "m?js", "woff2?", "ttf", "otf", "eot"].every((extension) => proxy.includes(extension)) &&
  proxy.includes("robots.txt") && proxy.includes("sitemap.xml"));

const publicPage = read("src/app/s/[siteId]/page.tsx");
verify("Public pages retain live entitlement checks", publicPage.includes('export const dynamic = "force-dynamic"') && publicPage.includes("export const revalidate = 0"));
verify("Public signed image URLs suppress referrer disclosure", publicPage.includes('referrer: "no-referrer"'));
verify("Published images use the batched asset resolver", publicPage.includes("getPublicSiteAssetUrls(publication.siteId, publication.assetIds)"));
const publicSite = read("src/server/sites/public-site.ts");
verify("Published assets are batch-authorized and batch-signed", publicSite.includes('rpc("get_public_site_assets"') && publicSite.includes(".createSignedUrls("));
const previewFrame = read("src/features/templates/template-preview-frame.tsx");
verify("Template gallery defers offscreen previews and renderer code", previewFrame.includes("IntersectionObserver") && previewFrame.includes(['dynamic(() => ', 'import', '("./template-renderers")'].join("")));
verify("Birthday and instant previews load independently of the full template renderer",
  ["./instant/birthday-page", "./instant/page"].every((path) =>
    previewFrame.includes('dynamic(() => import("' + path + '")')) &&
  !/^import .* from ["']\.\/template-renderers["']/m.test(previewFrame));
const assetMigration = read("supabase/migrations/20261223160607_public_site_asset_batch.sql");
verify("Batch asset RPC enforces the publication gate and a bounded manifest", assetMigration.includes("cardinality(p_asset_ids) > 500") && assetMigration.includes("public.is_public_site_asset(p_site_id, a.id)"));

const gymPage = read("src/app/dashboard/sites/[siteId]/gym/page.tsx");
const gymCalls = gymPage.match(/rpc\("gym_dashboard_bootstrap"/g) ?? [];
verify("Gym dashboard has one bootstrap request", gymCalls.length === 1 && !gymPage.includes("Promise.all("));
verify("Gym dashboard no longer fans out entitlement and summary reads", !gymPage.includes('from("site_publish_entitlements")') && !gymPage.includes('rpc("gym_dashboard_summary_readonly"'));
const gymMigration = read("supabase/migrations/20261223160344_gym_dashboard_bootstrap.sql");
verify("Gym bootstrap respects caller RLS", gymMigration.includes("SECURITY INVOKER") && gymMigration.includes("auth.uid()") && gymMigration.includes("REVOKE ALL ON FUNCTION public.gym_dashboard_bootstrap(uuid) FROM PUBLIC, anon"));
const sitesPage = read("src/server/sites/list-sites.ts");
verify("My Sites uses one authenticated overview request", (sitesPage.match(/rpc\("get_my_sites_overview"/g) ?? []).length === 1);
const sitesDashboard = read("src/app/dashboard/page.tsx");
const sitesUnreadMigration = read("supabase/migrations/20261225161100_my_sites_unread_counts_include_zero.sql");
verify("My Sites batches unread counts with owner-scoped zero rows",
  !sitesDashboard.includes('from("site_enquiries")') &&
  sitesUnreadMigration.includes("LEFT JOIN public.site_enquiries") &&
  sitesUnreadMigration.includes("e.owner_id = v_owner") &&
  sitesUnreadMigration.includes("e.read_at IS NULL") &&
  sitesUnreadMigration.includes("e.archived_at IS NULL") &&
  sitesUnreadMigration.includes("s.user_id = v_owner"));
const billingHistoryRoute = read("src/app/api/billing/history/route.ts");
verify("Billing entitlement and refund lookups run concurrently",
  billingHistoryRoute.includes("Promise.all([") &&
  billingHistoryRoute.includes('from("site_publish_entitlements")') &&
  billingHistoryRoute.includes('from("billing_refund_requests")'));
const billingPage = read("src/app/dashboard/billing/page.tsx");
verify("Billing reuses My Sites entitlement summary", billingPage.includes("accountComplimentaryPermanent") && !billingPage.includes('rpc("get_my_site_publication_entitlement"'));
const editorWorkspace = read("src/features/templates/original-editor-workspace.tsx");
verify("Editor starts with draft-referenced images only", editorWorkspace.includes("collectSiteAssetIds(initialDocument)") && !editorWorkspace.includes("/assets?offset="));
const editorImplementation = read("src/site-studio/editor/EasyEditingTemplateEditor.jsx");
verify("Heavy editor modes and cropper are loaded on demand", [
  ["ImageStudio", "./ImageStudio.jsx"],
  ["FlowFormEditor", "./FlowFormEditor.jsx"],
  ["GuidedStudio", "./GuidedStudio.jsx"],
  ["FlowCustomerView", "./FlowCustomerView.jsx"],
  ["FlowPublishReview", "./FlowPublishReview.jsx"],
  ["StackModeDirectWorkspace", "./StackModeDirectWorkspace.jsx"],
].every(([identifier, file]) => {
  const declaration = "const " + identifier + " = dynamic(() => import(" + JSON.stringify(file) + ")";
  return editorImplementation.includes(declaration);
}));

const imageExtensions = /\.(?:png|jpe?g|webp|avif|gif)$/i;
const imageFiles = [...walk("public"), ...walk("src/features/templates/packages")].filter((path) => imageExtensions.test(path));
const oversizedImages = imageFiles
  .map((path) => ({ path, size: statSync(path).size }))
  .filter((item) => item.size > 1024 * 1024);
verify("Bundled source images stay below 1 MiB each", oversizedImages.length === 0,
  imageFiles.length + " image files scanned" + (oversizedImages.length ? "; oversized: " + oversizedImages.map((item) => relative(root, item.path)).join(", ") : ""));

const distDir = process.env.NEXT_DIST_DIR || ".next";
const chunkDirectory = resolve(root, distDir, "static", "chunks");
const chunkFiles = walk(relative(root, chunkDirectory), { allowMissing: true });
if (chunkFiles.length) {
  const jsFiles = chunkFiles.filter((path) => path.endsWith(".js")).map((path) => ({ path, size: statSync(path).size }));
  const cssFiles = [...chunkFiles, ...walk(join(distDir, "static", "css"), { allowMissing: true })].filter((path) => path.endsWith(".css")).map((path) => ({ path, size: statSync(path).size }));
  const totalJs = jsFiles.reduce((sum, file) => sum + file.size, 0);
  const totalCss = cssFiles.reduce((sum, file) => sum + file.size, 0);
  const largest = [...jsFiles].sort((a, b) => b.size - a.size).slice(0, 5);
  process.stdout.write("\nBuilt chunk report (" + distDir + "):\n");
  process.stdout.write("  JavaScript: " + (totalJs / 1024).toFixed(1) + " KiB across " + jsFiles.length + " chunks\n");
  process.stdout.write("  CSS: " + (totalCss / 1024).toFixed(1) + " KiB across " + cssFiles.length + " chunks\n");
  for (const file of largest) process.stdout.write("  Largest JS: " + relative(root, file.path) + " — " + (file.size / 1024).toFixed(1) + " KiB\n");
} else {
  process.stdout.write("SKIP built bundle report — run npm run build first (check:all builds before this check).\n");
}

process.stdout.write("\n" + passed + " PASS · " + failures.length + " FAIL\n");
if (failures.length) {
  for (const failure of failures) process.stderr.write(" - " + failure + "\n");
  process.exitCode = 1;
}
