"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { adminApi } from "@/lib/api";
import { AdminSelect } from "@/components/ui/admin-select";
import { formatCurrency, formatDate } from "@/lib/utils";

type Kind = "MARKUP" | "CASHBACK";
type FeeType = "FLAT" | "PERCENTAGE" | "HYBRID";

type Rule = {
  id: string;
  kind: Kind;
  currencyCode: string;
  category: string | null;
  billerCode: string | null;
  itemCode: string | null;
  feeType: FeeType;
  flatAmount: string;
  percentageRate: string;
  minAmount: string | null;
  maxAmount: string | null;
  description: string | null;
  isActive: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  updatedAt: string;
};

type Preview = {
  amount: string;
  markup: string;
  total: string;
  cashback: string;
  netCost: string;
  currencyCode: string;
  usingDraft?: boolean;
};

type Form = {
  kind: Kind;
  category: string;
  billerCode: string;
  itemCode: string;
  currencyCode: string;
  feeType: FeeType;
  flatAmount: string;
  /** Held as a percentage the way an operator says it: 1.5 means 1.5%. */
  percent: string;
  minAmount: string;
  maxAmount: string;
  description: string;
  isActive: boolean;
  effectiveFrom: string;
  effectiveTo: string;
  reason: string;
};

const CATEGORIES: Array<[string, string]> = [
  ["AIRTIME", "Airtime"],
  ["DATA", "Data"],
  ["ELECTRICITY", "Electricity"],
  ["CABLE", "TV / Cable"],
  ["BET", "Betting"],
  ["EXAM_PIN", "Exam pin"],
];

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES);

const BLANK: Form = {
  kind: "MARKUP",
  category: "AIRTIME",
  billerCode: "",
  itemCode: "",
  currencyCode: "NGN",
  feeType: "PERCENTAGE",
  flatAmount: "0",
  percent: "1",
  minAmount: "",
  maxAmount: "",
  description: "",
  isActive: true,
  effectiveFrom: "",
  effectiveTo: "",
  reason: "",
};

const toPercent = (rate: string) => {
  const value = Number(rate) * 100;
  if (Number.isNaN(value)) return "0";
  return `${Number(value.toFixed(4))}`;
};
/** Stored as a fraction; Decimal(18,6) on the column, so 6 places. */
const toRate = (percent: string) => {
  const value = Number(percent) / 100;
  if (Number.isNaN(value)) return "0";
  return value.toFixed(6);
};

function scopeLabel(rule: Rule) {
  const scope = [
    rule.category ? CATEGORY_LABEL[rule.category] ?? rule.category : "All bills",
    rule.billerCode ? rule.billerCode : null,
    rule.itemCode ? rule.itemCode : null,
  ].filter(Boolean);
  return scope.join(" · ");
}

function ruleText(rule: Rule) {
  const money = (amount: string) => formatCurrency(amount, rule.currencyCode);
  if (rule.feeType === "FLAT") return `${money(rule.flatAmount)} flat`;
  if (rule.feeType === "PERCENTAGE") return `${toPercent(rule.percentageRate)}%`;
  return `${money(rule.flatAmount)} + ${toPercent(rule.percentageRate)}%`;
}

const field =
  "mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export default function BillPricingClient() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [kind, setKind] = useState<Kind>("MARKUP");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Form>({ ...BLANK });
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewAmount, setPreviewAmount] = useState("1000");

  const load = useCallback(
    () =>
      adminApi
        .billPricingRules({ includeInactive: "true" })
        .then((response) => {
          setRules((response.data as Rule[]) ?? []);
          setError("");
        })
        .catch((cause: Error) => setError(cause.message))
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const visible = useMemo(() => rules.filter((rule) => rule.kind === kind), [rules, kind]);

  function openNew() {
    setEditingId(null);
    setEditing({ ...BLANK, kind });
    setPreview(null);
    setEditorOpen(true);
  }

  function openEdit(rule: Rule) {
    setEditingId(rule.id);
    setEditing({
      kind: rule.kind,
      category: rule.category ?? "",
      billerCode: rule.billerCode ?? "",
      itemCode: rule.itemCode ?? "",
      currencyCode: rule.currencyCode,
      feeType: rule.feeType,
      flatAmount: rule.flatAmount,
      percent: toPercent(rule.percentageRate),
      minAmount: rule.minAmount ?? "",
      maxAmount: rule.maxAmount ?? "",
      description: rule.description ?? "",
      isActive: rule.isActive,
      effectiveFrom: rule.effectiveFrom ? rule.effectiveFrom.slice(0, 10) : "",
      effectiveTo: rule.effectiveTo ? rule.effectiveTo.slice(0, 10) : "",
      reason: "",
    });
    setPreview(null);
    setEditorOpen(true);
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditingId(null);
    setPreview(null);
  }

  async function submit() {
    if (editing.kind === "MARKUP" && !editing.category) {
      setError("A markup rule must name a bill category.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await adminApi.upsertBillPricingRule({
        kind: editing.kind,
        // Omitted category on a cashback rule means "every bill".
        category: editing.category || undefined,
        billerCode: editing.billerCode.trim() || undefined,
        itemCode: editing.itemCode.trim() || undefined,
        currencyCode: editing.currencyCode.toUpperCase(),
        feeType: editing.feeType,
        flatAmount: editing.feeType === "PERCENTAGE" ? "0" : editing.flatAmount || "0",
        percentageRate:
          editing.feeType === "FLAT" ? "0" : toRate(editing.percent || "0"),
        minAmount: editing.minAmount === "" ? undefined : editing.minAmount,
        maxAmount: editing.maxAmount === "" ? undefined : editing.maxAmount,
        description: editing.description.trim() || undefined,
        isActive: editing.isActive,
        effectiveFrom: editing.effectiveFrom || undefined,
        effectiveTo: editing.effectiveTo || undefined,
        reason: editing.reason.trim() || undefined,
      });
      setToast(
        editing.kind === "MARKUP"
          ? "Markup saved. The next quote and payment use it immediately."
          : "Cashback saved. Settled purchases earn it immediately.",
      );
      closeEditor();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the rule");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(rule: Rule) {
    setBusy(true);
    try {
      await adminApi.upsertBillPricingRule({
        kind: rule.kind,
        category: rule.category ?? undefined,
        billerCode: rule.billerCode ?? undefined,
        itemCode: rule.itemCode ?? undefined,
        currencyCode: rule.currencyCode,
        feeType: rule.feeType,
        flatAmount: rule.flatAmount,
        percentageRate: rule.percentageRate,
        minAmount: rule.minAmount ?? undefined,
        maxAmount: rule.maxAmount ?? undefined,
        description: rule.description ?? undefined,
        isActive: !rule.isActive,
        effectiveFrom: rule.effectiveFrom ?? undefined,
        effectiveTo: rule.effectiveTo ?? undefined,
        reason: rule.isActive ? "Paused from the admin console" : "Resumed from the admin console",
      });
      setToast(rule.isActive ? "Rule paused." : "Rule resumed.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the rule");
    } finally {
      setBusy(false);
    }
  }

  async function remove(rule: Rule) {
    if (!window.confirm(`Delete the ${rule.kind.toLowerCase()} rule for ${scopeLabel(rule)}?`)) {
      return;
    }
    setBusy(true);
    try {
      await adminApi.deleteBillPricingRule(
        rule.id,
        `${rule.kind} rule for ${scopeLabel(rule)} deleted from the admin console`,
      );
      setToast("Rule deleted.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the rule");
    } finally {
      setBusy(false);
    }
  }

  async function runPreview() {
    setBusy(true);
    setError("");
    try {
      const response = await adminApi.previewBillPricing({
        // Omitted for a cashback that applies to every bill.
        category: editing.category || undefined,
        billerCode: editing.billerCode.trim() || undefined,
        itemCode: editing.itemCode.trim() || undefined,
        amount: previewAmount || "1000",
        currencyCode: editing.currencyCode.toUpperCase(),
        // Price the draft being edited, not the last-saved rule for this kind.
        kind: editing.kind,
        feeType: editing.feeType,
        flatAmount: editing.feeType === "PERCENTAGE" ? "0" : editing.flatAmount || "0",
        percentageRate:
          editing.feeType === "FLAT" ? "0" : toRate(editing.percent || "0"),
        minAmount: editing.minAmount || undefined,
        maxAmount: editing.maxAmount || undefined,
      });
      setPreview(response.data as Preview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not preview the price");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1240px] flex-1 space-y-5 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Link href="/fees" className="hover:text-blue-600">
              Pricing &amp; fees
            </Link>
            <span>/</span>
            <span>Bill pricing</span>
          </div>
          <h1 className="mt-1 text-[25px] font-extrabold tracking-tight">Bill pricing</h1>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-600">
            Markups are added on top of the face value the customer pays and recognised as revenue;
            the biller is still delivered the face value. Cashback is credited to the wallet once a
            purchase settles. The most specific rule wins: item over biller over category.
          </p>
        </div>
        <button
          onClick={openNew}
          className="h-11 shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
        >
          New {kind === "MARKUP" ? "markup" : "cashback"} rule
        </button>
      </div>

      <div className="flex w-full max-w-sm rounded-xl border border-slate-200 bg-white p-1">
        {(["MARKUP", "CASHBACK"] as Kind[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setKind(tab)}
            className={`h-9 flex-1 rounded-lg text-sm font-bold transition ${
              kind === tab ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            {tab === "MARKUP" ? "Markups" : "Cashback"}
          </button>
        ))}
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}
      {toast && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {toast}
        </p>
      )}

      {editorOpen && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900">
              {editingId ? "Edit" : "New"} {editing.kind === "MARKUP" ? "markup" : "cashback"} rule
            </h2>
            <button onClick={closeEditor} className="text-sm font-bold text-slate-500 hover:text-slate-800">
              Close
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Kind
              <AdminSelect
                value={editing.kind}
                onChange={(event) =>
                  setEditing({ ...editing, kind: event.target.value as Kind })
                }
                containerClassName="mt-1 w-full"
              >
                <option value="MARKUP">Markup — charged to the customer</option>
                <option value="CASHBACK">Cashback — paid back after settlement</option>
              </AdminSelect>
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Category
              <AdminSelect
                value={editing.category}
                onChange={(event) => setEditing({ ...editing, category: event.target.value })}
                containerClassName="mt-1 w-full"
              >
                {editing.kind === "CASHBACK" && <option value="">All bills</option>}
                {CATEGORIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </AdminSelect>
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Currency
              <input
                value={editing.currencyCode}
                onChange={(event) => setEditing({ ...editing, currencyCode: event.target.value })}
                maxLength={3}
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Biller code <span className="font-normal normal-case text-slate-400">(optional)</span>
              <input
                value={editing.billerCode}
                onChange={(event) => setEditing({ ...editing, billerCode: event.target.value })}
                placeholder="mtn, ikeja-electric…"
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Item code <span className="font-normal normal-case text-slate-400">(optional)</span>
              <input
                value={editing.itemCode}
                onChange={(event) => setEditing({ ...editing, itemCode: event.target.value })}
                placeholder="mtn-1gb-30d"
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Model
              <AdminSelect
                value={editing.feeType}
                onChange={(event) =>
                  setEditing({ ...editing, feeType: event.target.value as FeeType })
                }
                containerClassName="mt-1 w-full"
              >
                <option value="FLAT">Flat</option>
                <option value="PERCENTAGE">Percentage</option>
                <option value="HYBRID">Hybrid</option>
              </AdminSelect>
            </label>

            {editing.feeType !== "PERCENTAGE" && (
              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Flat amount ({editing.currencyCode})
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={editing.flatAmount}
                  onChange={(event) => setEditing({ ...editing, flatAmount: event.target.value })}
                  className={field}
                />
              </label>
            )}

            {editing.feeType !== "FLAT" && (
              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Percentage
                <div className="relative mt-1">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    inputMode="decimal"
                    value={editing.percent}
                    onChange={(event) => setEditing({ ...editing, percent: event.target.value })}
                    className={`${field} mt-0 pr-8`}
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-bold text-slate-400">
                    %
                  </span>
                </div>
                <span className="mt-1 block font-semibold normal-case tracking-normal text-slate-400">
                  Stored as {toRate(editing.percent || "0")}
                </span>
              </label>
            )}

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Minimum ({editing.currencyCode})
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="No floor"
                value={editing.minAmount}
                onChange={(event) => setEditing({ ...editing, minAmount: event.target.value })}
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Maximum ({editing.currencyCode})
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="No cap"
                value={editing.maxAmount}
                onChange={(event) => setEditing({ ...editing, maxAmount: event.target.value })}
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Effective from <span className="font-normal normal-case text-slate-400">(optional)</span>
              <input
                type="date"
                value={editing.effectiveFrom}
                onChange={(event) => setEditing({ ...editing, effectiveFrom: event.target.value })}
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Effective to <span className="font-normal normal-case text-slate-400">(optional)</span>
              <input
                type="date"
                value={editing.effectiveTo}
                onChange={(event) => setEditing({ ...editing, effectiveTo: event.target.value })}
                className={field}
              />
            </label>

            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
              Description <span className="font-normal normal-case text-slate-400">(optional)</span>
              <input
                value={editing.description}
                onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                placeholder="Shown to future you, not the customer"
                className={field}
              />
            </label>

            <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <input
                type="checkbox"
                checked={editing.isActive}
                onChange={(event) => setEditing({ ...editing, isActive: event.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
              Active
            </label>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Preview on an amount ({editing.currencyCode})
                <input
                  type="number"
                  min="0"
                  value={previewAmount}
                  onChange={(event) => setPreviewAmount(event.target.value)}
                  className={field}
                />
              </label>
              <button
                onClick={() => void runPreview()}
                disabled={busy}
                className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              >
                Preview
              </button>
            </div>
            {preview && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Amount", preview.amount],
                  ["Markup", preview.markup],
                  ["Total debit", preview.total],
                  ["Cashback", preview.cashback],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] text-slate-500">{label}</p>
                    <p className="text-sm font-black tabular-nums text-slate-900">
                      {formatCurrency(value, preview.currencyCode)}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {preview?.usingDraft && (
              <p className="mt-2 text-[11px] text-slate-500">
                Previewing the rule in this form; any other markup or cashback comes from saved rules.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            <p className="text-xs text-slate-500 sm:mr-auto">
              Saving the same scope twice updates that rule in place.
            </p>
            <button
              onClick={closeEditor}
              className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-600"
            >
              Cancel
            </button>
            <button
              onClick={() => void submit()}
              disabled={busy}
              className="h-10 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save rule"}
            </button>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-bold">Scope</th>
              <th className="px-4 py-3 font-bold">Model</th>
              <th className="px-4 py-3 font-bold">{kind === "MARKUP" ? "Charge" : "Reward"}</th>
              <th className="px-4 py-3 font-bold">Clamp</th>
              <th className="px-4 py-3 font-bold">Status</th>
              <th className="hidden px-4 py-3 font-bold xl:table-cell">Updated</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {visible.map((rule) => (
              <tr key={rule.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{scopeLabel(rule)}</p>
                  <p className="text-xs text-slate-500">{rule.currencyCode}</p>
                </td>
                <td className="px-4 py-3 text-xs font-semibold text-slate-600">{rule.feeType}</td>
                <td className="px-4 py-3 font-semibold text-slate-800">{ruleText(rule)}</td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {rule.minAmount ? `min ${formatCurrency(rule.minAmount, rule.currencyCode)}` : "—"}
                  {rule.maxAmount ? ` · max ${formatCurrency(rule.maxAmount, rule.currencyCode)}` : ""}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      rule.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {rule.isActive ? "Active" : "Paused"}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-xs text-slate-500 xl:table-cell">
                  {formatDate(rule.updatedAt, { timeStyle: undefined })}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button onClick={() => openEdit(rule)} className="font-bold text-blue-600 hover:underline">
                    Edit
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void toggle(rule)}
                    className="ml-3 font-bold text-slate-500 hover:underline disabled:opacity-40"
                  >
                    {rule.isActive ? "Pause" : "Resume"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void remove(rule)}
                    className="ml-3 font-bold text-slate-400 hover:text-red-600 hover:underline disabled:opacity-40"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !visible.length && (
          <p className="p-10 text-center text-sm text-slate-500">
            No {kind === "MARKUP" ? "markups" : "cashback"} configured
            {kind === "MARKUP"
              ? " — customers currently pay the face value only."
              : " — customers currently earn no cashback."}
          </p>
        )}
        {loading && <p className="p-10 text-center text-sm text-slate-500">Loading…</p>}
      </section>
    </main>
  );
}
