"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { adminApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type EnterpriseAccount = {
  id: string;
  ticketReference: string | null;
  status: string;
  expectedMembers: number | null;
  expectedBranches: number | null;
  requestedServices: string[];
  quotedPrice: string | null;
  currencyCode: string;
  billingPeriod: string;
  maxMembers: number | null;
  maxStaffSeats: number | null;
  maxAjoGroups: number | null;
  capabilities: string[];
  commercialNotes: string | null;
  createdAt: string;
  activatedAt: string | null;
  community: {
    id: string;
    publicId: string | null;
    name: string;
    email: string;
    phone: string;
    companySize: string | null;
    existingMemberCount: number | null;
  };
};

const CAPABILITIES = [
  ["branches", "Branches and chapters"],
  ["advanced_reporting", "Advanced reporting and reconciliation"],
  ["api_access", "API access and custom integrations"],
  ["dedicated_support", "Dedicated account manager"],
  ["custom_mobile_app", "Branded mobile app powered by Rendi"],
  ["website_landing_page", "Website or landing pages"],
  ["migration_onboarding", "Member and historical-data migration"],
  ["priority_service", "Priority support and agreed service levels"],
] as const;

const labelOf = (slug: string) =>
  CAPABILITIES.find(([value]) => value === slug)?.[1] ?? slug.replaceAll("_", " ");

export default function EnterpriseAccountsPage() {
  const [items, setItems] = useState<EnterpriseAccount[]>([]);
  const [selected, setSelected] = useState<EnterpriseAccount | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await adminApi.enterpriseEnquiries();
      setItems((response.data as EnterpriseAccount[]) ?? []);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Enterprise accounts");
    }
  }, []);

  useEffect(() => {
    // Fetch settles before state is updated; this is not derived render state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const visible = useMemo(
    () => filter === "ALL" ? items : items.filter((item) => item.status === filter),
    [filter, items],
  );

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-950">Enterprise accounts</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
            Scope each organisation, agree its price and capacity, choose the services Rendi will deliver, then activate the negotiated account from one place.
          </p>
        </div>
        <select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold">
          <option value="ALL">All requests</option>
          <option value="ENQUIRY">New enquiries</option>
          <option value="CONTACTED">Contacted</option>
          <option value="QUOTED">Quoted</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="ACTIVE">Active</option>
          <option value="DECLINED">Declined</option>
        </select>
      </header>

      {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {toast && <p className="fixed right-5 top-20 z-[100] rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white shadow-xl">{toast}</p>}

      <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((item) => (
          <article key={item.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-black text-slate-950">{item.community.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{item.community.publicId ?? item.community.email}</p>
              </div>
              <Badge variant={item.status === "ACTIVE" ? "success" : item.status === "DECLINED" ? "error" : "warning"}>{item.status.toLowerCase()}</Badge>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">Expected members</dt><dd className="mt-1 font-bold text-slate-900">{item.expectedMembers?.toLocaleString() ?? "Scope required"}</dd></div>
              <div className="rounded-xl bg-slate-50 p-3"><dt className="text-slate-500">Agreed price</dt><dd className="mt-1 font-bold text-slate-900">{item.quotedPrice ? new Intl.NumberFormat("en-NG", { style: "currency", currency: item.currencyCode, maximumFractionDigits: 0 }).format(Number(item.quotedPrice)) : "Not quoted"}</dd></div>
            </dl>
            <p className="mt-4 text-xs leading-5 text-slate-600">{item.requestedServices.length ? item.requestedServices.map(labelOf).join(" · ") : "Services have not been scoped yet."}</p>
            <div className="flex-1" />
            <Button className="mt-5" onClick={() => setSelected(item)}>Open setup</Button>
          </article>
        ))}
      </section>
      {!visible.length && <p className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">No Enterprise accounts match this view.</p>}

      {selected && <EnterpriseEditor item={selected} onClose={() => setSelected(null)} onSaved={async (message) => { setSelected(null); setToast(message); await load(); }} />}
    </main>
  );
}

function EnterpriseEditor({ item, onClose, onSaved }: { item: EnterpriseAccount; onClose: () => void; onSaved: (message: string) => void }) {
  const [quotedPrice, setQuotedPrice] = useState(item.quotedPrice ?? "");
  const [billingPeriod, setBillingPeriod] = useState(item.billingPeriod || "MONTHLY");
  const [expectedMembers, setExpectedMembers] = useState(String(item.expectedMembers ?? ""));
  const [maxMembers, setMaxMembers] = useState(String(item.maxMembers ?? item.expectedMembers ?? ""));
  const [maxStaffSeats, setMaxStaffSeats] = useState(String(item.maxStaffSeats ?? ""));
  const [maxAjoGroups, setMaxAjoGroups] = useState(String(item.maxAjoGroups ?? ""));
  const [capabilities, setCapabilities] = useState<string[]>(item.capabilities.length ? item.capabilities : item.requestedServices);
  const [notes, setNotes] = useState(item.commercialNotes ?? "");
  const [status, setStatus] = useState(item.status === "ENQUIRY" ? "CONTACTED" : item.status);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async (activate = false) => {
    if (reason.trim().length < 5) { setError("Add a short reason for the commercial record."); return; }
    if (activate && !quotedPrice) { setError("Set the agreed price before activation."); return; }
    setBusy(true); setError("");
    try {
      await adminApi.configureEnterpriseAccount(item.id, {
        quotedPrice: quotedPrice || undefined,
        currencyCode: "NGN",
        billingPeriod,
        expectedMembers: expectedMembers ? Number(expectedMembers) : undefined,
        maxMembers: maxMembers ? Number(maxMembers) : undefined,
        maxStaffSeats: maxStaffSeats ? Number(maxStaffSeats) : undefined,
        maxAjoGroups: maxAjoGroups ? Number(maxAjoGroups) : undefined,
        capabilities,
        commercialNotes: notes.trim() || undefined,
        status,
        activate,
        reason: reason.trim(),
      });
      onSaved(activate ? `${item.community.name} is now active on Enterprise.` : "Enterprise setup saved.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the setup"); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[90] flex justify-end bg-slate-950/50" onClick={onClose}>
      <aside className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wide text-blue-600">Enterprise setup</p><h2 className="mt-1 text-xl font-black">{item.community.name}</h2><p className="mt-1 text-xs text-slate-500">{item.community.email} · {item.community.phone}{item.ticketReference ? ` · ${item.ticketReference}` : ""}</p></div><button onClick={onClose} className="text-2xl text-slate-400">×</button></div>
        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field label="Expected members"><input type="number" min="1" value={expectedMembers} onChange={(e) => setExpectedMembers(e.target.value)} /></Field>
          <Field label="Agreed price (NGN)"><input type="number" min="0" value={quotedPrice} onChange={(e) => setQuotedPrice(e.target.value)} /></Field>
          <Field label="Billing period"><select value={billingPeriod} onChange={(e) => setBillingPeriod(e.target.value)}><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option><option value="ANNUAL">Annual</option></select></Field>
          <Field label="Member limit"><input type="number" min="1" value={maxMembers} onChange={(e) => setMaxMembers(e.target.value)} placeholder="Unlimited if blank" /></Field>
          <Field label="Staff-seat limit"><input type="number" min="1" value={maxStaffSeats} onChange={(e) => setMaxStaffSeats(e.target.value)} placeholder="Unlimited if blank" /></Field>
          <Field label="Ajo-group limit"><input type="number" min="1" value={maxAjoGroups} onChange={(e) => setMaxAjoGroups(e.target.value)} placeholder="Unlimited if blank" /></Field>
          <Field label="Commercial status"><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="CONTACTED">Contacted</option><option value="QUOTED">Quoted</option><option value="ACCEPTED">Accepted</option><option value="DECLINED">Declined</option></select></Field>
        </div>
        <fieldset className="mt-6"><legend className="text-sm font-black">Included capabilities and services</legend><div className="mt-3 grid gap-2 sm:grid-cols-2">{CAPABILITIES.map(([value, label]) => <label key={value} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-xs text-slate-700"><input type="checkbox" className="mt-0.5" checked={capabilities.includes(value)} onChange={(e) => setCapabilities((current) => e.target.checked ? [...current, value] : current.filter((entry) => entry !== value))} />{label}</label>)}</div></fieldset>
        <label className="mt-6 block text-sm font-bold">Commercial and delivery notes<textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal" placeholder="Implementation timeline, bespoke deliverables, payment terms…" /></label>
        <label className="mt-4 block text-sm font-bold">Reason for this update<input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-normal" placeholder="Agreed with the community on…" /></label>
        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t pt-5"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="secondary" loading={busy} onClick={() => void save(false)}>Save setup</Button><Button loading={busy} onClick={() => void save(true)}>Activate Enterprise</Button></div>
      </aside>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="text-xs font-bold text-slate-600">{label}<span className="mt-1 block [&>input]:h-11 [&>input]:w-full [&>input]:rounded-xl [&>input]:border [&>input]:border-slate-200 [&>input]:px-3 [&>input]:text-sm [&>input]:font-normal [&>select]:h-11 [&>select]:w-full [&>select]:rounded-xl [&>select]:border [&>select]:border-slate-200 [&>select]:bg-white [&>select]:px-3 [&>select]:text-sm [&>select]:font-normal">{children}</span></label>;
}
