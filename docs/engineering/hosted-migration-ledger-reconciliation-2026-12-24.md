# Hosted migration ledger reconciliation — 2026-12-24

Repository: `bhavishyacodz-main/Bring-My-Web`  
Branch: `work/unified-studio-replacement`  
Branch HEAD at audit start: `ae016db0b14c4025a9d161585e0e70eb481c1840`  
Supabase project: `noclvtkwkgyxatfjokra`  
Project status: `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.010

## Result

**Result: 126 / 126 exact version-and-name matches.**

- Repository migration files: **126**
- Hosted migration records: **126**
- Source versions missing from hosted history: **0**
- Hosted versions missing from source: **0**
- Version/name mismatches: **0**

Comparison normalizes the hosted migration `name` field by removing its timestamp prefix when present, then compares it to the suffix of the source filename using the exact 14-digit migration version. This avoids false mismatches where the hosted ledger stores a suffix-only name for older migrations.

## Complete parity ledger

| Version | Migration name | Repository source | Hosted history |
|---|---|---|---|
| `20261218203646` | `initial_profiles_sites` | Present | Present |
| `20261218211058` | `auth_profile_lifecycle` | Present | Present |
| `20261219070000` | `versioned_site_drafts` | Present | Present |
| `20261220100000` | `secure_site_draft_writes` | Present | Present |
| `20261220110000` | `secure_site_creation` | Present | Present |
| `20261220120000` | `authoritative_site_template_registry` | Present | Present |
| `20261220130000` | `bound_draft_rpc_writes` | Present | Present |
| `20261220140000` | `bound_site_slug_length` | Present | Present |
| `20261220150000` | `restrict_direct_site_deletes` | Present | Present |
| `20261220160000` | `customer_url_contract` | Present | Present |
| `20261220170000` | `versioned_template_document_validation` | Present | Present |
| `20261220180000` | `bounded_json_traversal` | Present | Present |
| `20261220190000` | `expected_template_version_on_site_creation` | Present | Present |
| `20261220200000` | `site_scoped_private_media` | Present | Present |
| `20261220210000` | `publish_initial_customer_templates` | Present | Present |
| `20261220220000` | `enforce_site_asset_draft_references` | Present | Present |
| `20261220230000` | `transactional_site_asset_deletion` | Present | Present |
| `20261221203844` | `public_site_identifiers` | Present | Present |
| `20261221210000` | `immutable_site_publications` | Present | Present |
| `20261221220000` | `site_deletion_requests` | Present | Present |
| `20261221230000` | `rental_operations` | Present | Present |
| `20261221231000` | `rental_extension_schema` | Present | Present |
| `20261221235000` | `public_skillbridge_enquiries` | Present | Present |
| `20261221235900` | `site_media_3mb_limit` | Present | Present |
| `20261221235930` | `site_publish_entitlements` | Present | Present |
| `20261222000000` | `harden_media_metadata_and_privileges` | Present | Present |
| `20261222001000` | `complete_site_asset_deletion` | Present | Present |
| `20261222002000` | `rental_request_rate_index` | Present | Present |
| `20261222003000` | `idempotent_site_creation` | Present | Present |
| `20261222004000` | `account_trial_and_commercial_policy` | Present | Present |
| `20261222005000` | `commercial_plan_catalog` | Present | Present |
| `20261222006000` | `free_account_draft_cap` | Present | Present |
| `20261222007000` | `enforce_storage_quotas` | Present | Present |
| `20261222008000` | `template_collection_limits` | Present | Present |
| `20261222009000` | `enforce_template_resource_limits` | Present | Present |
| `20261222010000` | `billing_orders_and_offers` | Present | Present |
| `20261222011000` | `billing_refunds` | Present | Present |
| `20261222012000` | `commercial_plan_versions_and_owner_audit` | Present | Present |
| `20261222013000` | `exact_launch_price_offers` | Present | Present |
| `20261222014000` | `first_launch_refund_audit` | Present | Present |
| `20261222015000` | `atomic_complimentary_trial_audit` | Present | Present |
| `20261222016000` | `rentanything_launch_activation` | Present | Present |
| `20261222017000` | `rentanything_refund_expiry_sync` | Present | Present |
| `20261222018000` | `atomic_owner_offer_audit` | Present | Present |
| `20261222019000` | `billing_reconciliation_and_checkout_leases` | Present | Present |
| `20261222020000` | `preserve_provider_attached_orders` | Present | Present |
| `20261222021000` | `reconcile_expired_unpaid_provider_orders` | Present | Present |
| `20261222022000` | `refund_window_and_customer_phone` | Present | Present |
| `20261222023000` | `refresh_launch_template_registry` | Present | Present |
| `20261222024000` | `align_launch_template_validation_schemas` | Present | Present |
| `20261222025000` | `sync_rental_starter_document` | Present | Present |
| `20261222026000` | `rotate_expired_failed_razorpay_orders` | Present | Present |
| `20261222028000` | `rental_access_configuration` | Present | Present |
| `20261222030000` | `restrict_public_asset_helper_execute` | Present | Present |
| `20261222031000` | `add_fk_indexes_and_rental_history_primary_key` | Present | Present |
| `20261222032000` | `account_level_complimentary_access` | Present | Present |
| `20261222033000` | `validate_site_draft_rpc_schema` | Present | Present |
| `20261222034000` | `rental_fleet_vehicle_photos` | Present | Present |
| `20261222035000` | `require_active_entitlement_for_rental_photo_reads` | Present | Present |
| `20261222036000` | `revoke_direct_rls_event_trigger_execute` | Present | Present |
| `20261222037000` | `sync_rental_access_with_account_overrides` | Present | Present |
| `20261222038000` | `public_rental_service_options` | Present | Present |
| `20261222082700` | `pause_rentanything_for_initial_launch` | Present | Present |
| `20261222082704` | `enforce_paused_template_commercial_gates` | Present | Present |
| `20261222082709` | `block_checkout_for_unpublished_templates` | Present | Present |
| `20261222092015` | `upgrade_legacy_launch_drafts_on_save` | Present | Present |
| `20261222103017` | `raise_free_account_draft_cap_to_six` | Present | Present |
| `20261222110000` | `durable_razorpay_payment_attempts` | Present | Present |
| `20261222120000` | `standard_catalogue_billing_prices` | Present | Present |
| `20261222130000` | `billing_capture_attempt_lookup_index` | Present | Present |
| `20261222151554` | `billing_reconciliation_contract_and_provider_refunds` | Present | Present |
| `20261222151910` | `billing_contract_readiness_and_refund_index` | Present | Present |
| `20261222152036` | `reuse_razorpay_order_for_safe_retry` | Present | Present |
| `20261222152105` | `reuse_razorpay_order_for_safe_retry` | Present | Present |
| `20261222152219` | `track_external_refund_review_status` | Present | Present |
| `20261222152503` | `fix_billing_schema_health_refund_signature` | Present | Present |
| `20261222152620` | `prevent_refunded_orders_from_being_refulfilled` | Present | Present |
| `20261222152648` | `prevent_refunded_orders_from_being_refulfilled` | Present | Present |
| `20261222153255` | `reconcile_refund_before_capture` | Present | Present |
| `20261222153603` | `retire_unsupported_provider_expiry_rpc` | Present | Present |
| `20261222161430` | `revoke_public_site_asset_helper_client_execute` | Present | Present |
| `20261222163554` | `block_draft_writes_during_site_deletion` | Present | Present |
| `20261222203529` | `gym_membership_manager` | Present | Present |
| `20261222203626` | `gym_template_registry_and_pricing` | Present | Present |
| `20261222210253` | `gym_public_enquiries` | Present | Present |
| `20261222211356` | `gym_public_membership_plans` | Present | Present |
| `20261222211435` | `gym_foreign_key_indexes` | Present | Present |
| `20261223062742` | `paid_site_auto_publication` | Present | Present |
| `20261223064422` | `gym_entitlement_snapshot_constraint` | Present | Present |
| `20261223065502` | `billing_attempt_reconciliation_cadence` | Present | Present |
| `20261223065509` | `atomic_paid_site_publication` | Present | Present |
| `20261223065516` | `generic_commercial_entitlement_contract` | Present | Present |
| `20261223065822` | `idempotent_publication_retries` | Present | Present |
| `20261223071057` | `gym_integrity_and_registration` | Present | Present |
| `20261223071307` | `sync_gym_registry_defaults` | Present | Present |
| `20261223071523` | `gym_registration_rate_limit` | Present | Present |
| `20261223071623` | `gym_read_only_expired_access` | Present | Present |
| `20261223071810` | `gym_reminder_membership_selection` | Present | Present |
| `20261223072016` | `gym_pending_payment_cancellation` | Present | Present |
| `20261223072344` | `gym_in_app_enquiries` | Present | Present |
| `20261223072625` | `normalize_existing_gym_phone_numbers` | Present | Present |
| `20261223072719` | `gym_readonly_dashboard_summary` | Present | Present |
| `20261223072759` | `gym_reminder_resend_marker` | Present | Present |
| `20261223072943` | `gym_registration_phone_rate_limit` | Present | Present |
| `20261223073023` | `remove_unsafe_gym_registration_overload` | Present | Present |
| `20261223074608` | `gym_private_registration_rate_secret` | Present | Present |
| `20261223090537` | `align_gym_commercial_enquiry_constraints` | Present | Present |
| `20261223090540` | `gym_complete_expiry_and_financial_overviews` | Present | Present |
| `20261223094000` | `fix_gym_phone_normalization` | Present | Present |
| `20261223141620` | `gym_write_guard_site_deletion` | Present | Present |
| `20261223141625` | `private_public_site_media_predicate` | Present | Present |
| `20261223141634` | `per_template_free_trials_and_site_identity` | Present | Present |
| `20261223141717` | `restore_in_app_enquiry_entitlement_compatibility` | Present | Present |
| `20261223151745` | `google_only_signup_policy` | Present | Present |
| `20261223151756` | `reconcile_gym_reminder_rpc` | Present | Present |
| `20261223152701` | `remove_free_draft_cap` | Present | Present |
| `20261223153236` | `gate_public_reads_for_paused_templates` | Present | Present |
| `20261223153258` | `gate_public_writes_for_paused_templates` | Present | Present |
| `20261223153319` | `gate_paused_template_public_sitemap` | Present | Present |
| `20261223154151` | `restore_free_account_draft_cap_six` | Present | Present |
| `20261223154217` | `gym_profile_optional_email` | Present | Present |
| `20261223160344` | `gym_dashboard_bootstrap` | Present | Present |
| `20261223160607` | `public_site_asset_batch` | Present | Present |
| `20261223161020` | `my_sites_overview` | Present | Present |
| `20261223161211` | `my_sites_overview_ordering_fix` | Present | Present |
| `20261223163008` | `align_publication_guard_with_account_entitlement` | Present | Present |

## Security and permission observations

- Supabase Security Advisor reports 17 RLS-enabled tables without policies. A direct table-privilege query was used to inspect role access; no direct `anon` or `authenticated` table privileges were present on the no-policy tables. This is an advisor observation, not a substitute for JWT-based tenant-isolation testing.
- Advisor reports 10 `anon`-executable and 43 `authenticated`-executable SECURITY DEFINER functions. The reviewed public endpoints are the expected published-site, asset, sitemap, Gym public profile/plans/registration, and enquiry surfaces. All inspected public functions use an empty fixed `search_path`; their bodies apply publication/entitlement/availability gates or input/rate-limit checks. No blanket EXECUTE revocations were made.
- Health Advisor returned no findings in this check. Performance Advisor returned 28 `unused_index` INFO findings; no indexes were removed because the project has a short observation window and these statistics do not establish that the indexes are unnecessary.
- A direct aggregate catalog query confirms all 43 authenticated-executable and all 10 anon-executable public SECURITY DEFINER functions have an empty fixed `search_path`.
- Native leaked-password protection remains a Supabase Free-plan limitation; it is not represented as enabled.

## Application review and validation boundary

- Reviewed checkout request validation and same-origin/authentication gates, server-side plan/order creation, paid-order publication recovery, provider-order reconciliation, webhook raw-body signature validation, bounded payload handling, and the internal reconciliation batch.
- The review was static. It does not prove live Razorpay Test Mode behavior, webhook delivery, Auth hook activation, or browser/mobile customer journeys.
- The user reports that `npm run check:all` passed on their Termux checkout on 2026-12-24. This report records that user-provided result; no local test process was run by this audit.
- Google Before User Created hook activation and Google OAuth client/redirect configuration remain dashboard/external acceptance items.
- No deployment, GitHub Actions run, payment transaction, or live billing activation was performed. GitHub `main` was not modified.
