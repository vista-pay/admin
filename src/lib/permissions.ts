/**
 * Permission keys for the admin console, one per sidebar tab (plus the
 * `adjustments` action key). Mirrored by hand from the backend registry at
 * backend/src/common/constants/admin-permissions.ts — keep the two in sync.
 */
export type PermissionDescriptor = { key: string; label: string; group: string };

export const PERMISSION_CATALOG: PermissionDescriptor[] = [
  { key: "overview", label: "Command center", group: "Overview" },
  { key: "transactions", label: "Transactions", group: "Money & risk" },
  { key: "reconciliation", label: "Settlements & recon", group: "Money & risk" },
  { key: "compliance", label: "Risk & fraud", group: "Money & risk" },
  { key: "adjustments", label: "Financial adjustments", group: "Money & risk" },
  { key: "users", label: "Users", group: "Users" },
  { key: "kyc", label: "KYC reviews", group: "Users" },
  { key: "ajo-groups", label: "Ajo groups", group: "Ajo oversight" },
  { key: "draw-audits", label: "Draw audits", group: "Ajo oversight" },
  { key: "payout-approvals", label: "Payout approvals", group: "Ajo oversight" },
  { key: "disputes", label: "Disputes", group: "Ajo oversight" },
  { key: "communities", label: "Communities", group: "Communities" },
  { key: "organizer-settlements", label: "Organizer settlements", group: "Communities" },
  { key: "community-oversight", label: "Community dashboard & analytics", group: "Communities" },
  { key: "community-members", label: "Community members & administrators", group: "Communities" },
  { key: "community-finances", label: "Community contributions, Ajo, loans & transactions", group: "Communities" },
  { key: "community-complaints", label: "Community complaints & disputes", group: "Communities" },
  { key: "growth", label: "Growth analytics", group: "Growth & marketing" },
  { key: "campaigns", label: "Campaigns", group: "Growth & marketing" },
  { key: "referrals", label: "Referrals & promos", group: "Growth & marketing" },
  { key: "content", label: "Content & offers", group: "Growth & marketing" },
  { key: "fees", label: "Pricing & fees", group: "Platform" },
  { key: "limits", label: "Transaction limits", group: "Platform" },
 { key: "feature-flags", label: "Feature flags", group: "Platform" },
 { key: "audit-logs", label: "Audit trail", group: "Platform" },
  { key: "system-health", label: "System health", group: "Platform" },
];

/**
 * Human-readable sidebar tabs each permission unlocks. Several tabs borrow
 * the same permission key (e.g. Money flow / Plans / Revenue all need `fees`),
 * so the role editor lists them here — otherwise a superadmin creating a role
 * cannot tell which pages a checkbox actually grants.
 *
 * Keys are the catalog keys; values are the tab labels as shown in the sidebar.
 */
const TABS_BY_PERMISSION: Record<string, string[]> = {
  overview: ["Command center"],
  transactions: ["Transactions"],
  reconciliation: ["Settlements & recon", "Settlement approvals"],
  compliance: ["Risk & fraud"],
  adjustments: ["Financial adjustments (action)"],
  users: ["Users", "Businesses"],
  kyc: ["KYC reviews"],
  "ajo-groups": ["Ajo groups"],
  "draw-audits": ["Draw audits"],
  "payout-approvals": ["Payout approvals"],
  disputes: ["Complaints & disputes", "Support requests"],
  communities: ["Communities (registration & approvals)", "Subscriptions & billing", "Subscribers", "Account officers"],
  "organizer-settlements": ["Organizer settlements"],
  "community-oversight": ["Community dashboard", "All communities"],
  "community-members": ["Member management"],
  "community-finances": ["Community contributions, Ajo, loans & transactions"],
  "community-complaints": ["Community complaints & disputes"],
  growth: ["Growth analytics"],
  campaigns: ["Campaigns"],
  referrals: ["Referrals & promos"],
  content: ["Content & offers"],
  fees: ["Pricing & fees", "Money flow", "Plans", "Revenue", "Enterprise accounts"],
  limits: ["Transaction limits"],
  "feature-flags": ["Feature flags"],
  "audit-logs": ["Audit trail", "Activity"],
  "system-health": ["System health"],
};

/**
 * The sidebar tabs a permission grants, for display in the role editor.
 * Returns the permission label itself when no extra tabs are mapped.
 */
export function tabsForPermission(permission: { key: string; label: string }): string[] {
  return TABS_BY_PERMISSION[permission.key] ?? [permission.label];
}

/** Routes that exist outside the tab permissions and are open to every admin. */
const OPEN_ROUTES = new Set([
  "settings",
  "change-password",
  // The approvals queue. Deliberately open: eligibility to *decide* a
  // request is settled per request by the API (the approver must hold the
  // action's own permission and match the policy's roles), and gating the
  // whole page on one permission made the super admin the only possible
  // approver of anything — which collapses maker-checker into one person.
  "approvals",
]);

/**
 * Tabs whose pages and API routes are `@SuperAdminOnly()` rather than
 * permission-gated. Listing `broadcasts` or `roles` in PERMISSION_CATALOG
 * made them appear in the role editor as permissions an operator could
 * grant — but granting one produced a tab that 403s on every call. These
 * areas must never show for a non-superadmin, including in the sidebar.
 */
const SUPER_ADMIN_ROUTES = new Set(["broadcasts", "roles"]);

/** Pages without their own sidebar tab borrow the permission of their area. */
const ROUTE_ALIASES: Record<string, string> = {
 businesses: "users",
 // Platform earnings: the API gates /admin/platform-revenue with `fees`.
 "money-flow": "fees",
// Support desk API requires `disputes` (support admin controller).
 support: "disputes",
// Enterprise accounts API requires `fees`.
 "enterprise-accounts": "fees",
  // The central activity feed is the audit trail with provenance, so it is
  // gated by the same permission as the audit trail.
  activity: "audit-logs",
  // The Community Management module. `community` covers the dashboard, the
  // All Communities list and the per-community page; the member directory
  // lives under it too and is gated per endpoint by the API, which holds the
  // four community keys separately.
  community: "community-oversight",
  // The hub page over plans/subscribers/revenue. Gated like Communities —
  // each card on it degrades by itself if the admin lacks the fees tab.
  subscriptions: "communities",
  "community-plans": "fees",
  "community-subscriptions": "communities",
  "subscription-revenue": "fees",
  "account-officers": "communities",
  limits: "limits",
  providers: "system-health",
  reports: "overview",
  // Where a community's money may leave Rendi. The settlements desk's work,
  // so it borrows their permission rather than inventing a key nobody has
  // been granted — an unassignable permission is a queue nobody clears.
  "settlement-approvals": "reconciliation",
};

/**
 * Maps a pathname to the permission key that gates it, or null when the route
 * is open to every authenticated admin.
 */
export function pathPermission(pathname: string): string | null {
  const segment = pathname.split("/").filter(Boolean)[0];
  if (!segment || OPEN_ROUTES.has(segment)) return null;
  const alias = ROUTE_ALIASES[segment];
  if (alias) return alias;
  return PERMISSION_CATALOG.some((item) => item.key === segment) ? segment : null;
}

/** Whether a route is reachable only by the super admin. */
export function isSuperAdminRoute(pathname: string): boolean {
 return SUPER_ADMIN_ROUTES.has(pathname.split("/").filter(Boolean)[0] ?? "");
}

/**
 * Single source of truth for whether the signed-in admin may open a route.
 * Super-admin-only areas return false for staff even when their role has a
 * stale permission key for them, so callers can hide them completely.
 */
export function canOpenRoute(
 pathname: string,
 admin: { isSuperAdmin?: boolean; permissions?: string[] } | null,
): boolean {
 if (isSuperAdminRoute(pathname)) return Boolean(admin?.isSuperAdmin);
 const permission = pathPermission(pathname);
 if (permission === null) return true;
 if (admin?.isSuperAdmin) return true;
 return admin?.permissions?.includes(permission) ?? false;
}
