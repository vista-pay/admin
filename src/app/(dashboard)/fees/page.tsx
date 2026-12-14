"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAdminSession } from "@/components/providers/session-provider";
import { AdminSelect } from "@/components/ui/admin-select";
import { formatCurrency, formatDate } from "@/lib/utils";

type Audience = "EVERYONE" | "MERCHANT";

type Rule = {
  id: string;
  transactionType: string;
  currencyCode: string;
  /** Who the rate is for. A merchant takes MERCHANT where one exists. */
  audience: Audience;
  feeType: "FLAT" | "PERCENTAGE" | "HYBRID";
  flatAmount: string;
  /** A fraction of the amount, not a percentage: 0.015 means 1.5%. */
  percentageRate: string;
  minFee: string;
  maxFee?: string | null;
  /** VAT fraction: 0.075 is 7.5%. */
  taxRate: string;
  isActive: boolean;
  updatedAt: string;
};

type Log = {
  id: string;
  action: string;
  actorName?: string;
  createdAt: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
};

type Response = { items: Rule[]; history: Log[]; chargeableTypes?: string[] };

type Form = {
  transactionType: string;
  currencyCode: string;
  audience: Audience;
  feeType: Rule["feeType"];
  flatAmount: string;
  /** Held as a percentage, the way an operator says it: 1.5 means 1.5%. */
  percent: string;
  minFee: string;
  maxFee: string;
  vatPercent: string;
  isActive: boolean;
  reason: string;
};

const BLANK: Form = {
  transactionType: "TRANSFER",
  currencyCode: "NGN",
  audience: "EVERYONE",
  feeType: "FLAT",
  flatAmount: "0",
  percent: "0",
  minFee: "0",
  maxFee: "",
  vatPercent: "0",
  isActive: true,
  reason: "",
};

const FALLBACK_TYPES = [
  "DEPOSIT",
  "WITHDRAWAL",
  "TRANSFER",
  "FX_CONVERSION",
  "PAYMENT_LINK",
  "INTERNATIONAL_TRANSFER",
  "MERCHANT_SETTLEMENT",
  "ACCOUNT_MAINTENANCE",
];

/**
 * Hidden from this screen: the products are not ones the business is pricing
 * today, so their rows were noise an operator had to read past every visit.
 *
 * This is a console-only filter. Any rule stored against these types is still
 * live in the engine and still charged — delete an entry here to bring the
 * type back into the table, the history and the "New fee rule" list.
 */
const HIDDEN_TYPES = ["FX_CONVERSION", "INTERNATIONAL_TRANSFER"];

/**
 * Types whose charging path tells the engine who is paying.
 *
 * The merchant rate is only reachable when the code that charges passes the
 * payer's business or community along — `calculateFee(..., { communityId })`.
 * Where it does not, the engine sees an anonymous payer, considers only the
 * Everyone rule, and a merchant rate saved against that type sits in the
 * table looking live while never being charged. Listing them here lets the
 * form say so instead of letting an operator configure a rate that cannot
 * fire. Keep in step with the `calculateFee` call sites.
 */
const MERCHANT_AWARE_TYPES = [
  "DEPOSIT",
  "WITHDRAWAL",
  "PAYMENT_LINK",
  "MERCHANT_SETTLEMENT",
  "ACCOUNT_MAINTENANCE",
];

/**
 * Who each rate is for, in the operator's words rather than the enum's.
 *
 * EVERYONE is the floor: a payer with no more specific rate pays it. MERCHANT
 * covers business and community wallets — the same two the platform calls a
 * merchant account — and wins for them wherever it exists.
 */
const AUDIENCE_LABEL: Record<Audience, string> = {
  EVERYONE: "Everyone",
  MERCHANT: "Merchants",
};

const AUDIENCE_HINT: Record<Audience, string> = {
  EVERYONE: "Anyone without a more specific rate",
  MERCHANT: "Business and community accounts",
};

const pretty = (value: string) =>
  value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The engine stores a rate as a fraction and multiplies the amount by it, so
 * 0.015 is 1.5%. Printing the stored number with a % sign read as 0.015% — a
 * hundredfold understatement of every percentage fee on this page.
 */
const toPercent = (rate: string) => {
  const value = Number(rate) * 100;
  if (Number.isNaN(value)) return "0";
  return `${Number(value.toFixed(4))}`;
};
const toRate = (percent: string) => {
  const value = Number(percent) / 100;
  if (Number.isNaN(value)) return "0";
  // Decimal(18,4) on the column: anything finer is silently truncated.
  return value.toFixed(4);
};

/** What the rule charges, said the way it is actually computed. */
function ruleText(rule: Rule) {
  const money = (amount: string | number) => formatCurrency(amount, rule.currencyCode);
  if (rule.feeType === "FLAT") return `${money(rule.flatAmount)} flat${Number(rule.taxRate) ? ` + ${toPercent(rule.taxRate)}% VAT` : ""}`;
  const percent = `${toPercent(rule.percentageRate)}%`;
  const base = rule.feeType === "HYBRID" ? `${money(rule.flatAmount)} + ${percent}` : percent;
  const caps = [
    Number(rule.minFee) > 0 ? `min ${money(rule.minFee)}` : null,
    rule.maxFee && Number(rule.maxFee) > 0 ? `cap ${money(rule.maxFee)}` : null,
  ].filter(Boolean);
  const priced = caps.length ? `${base} · ${caps.join(" · ")}` : base;
  return `${priced}${Number(rule.taxRate) ? ` + ${toPercent(rule.taxRate)}% VAT` : ""}`;
}

/** Mirrors FeesAndLimitsService.calculateFee so the preview cannot disagree. */
function feeOn(amount: number, form: Form) {
  const flat = Number(form.flatAmount) || 0;
  const rate = Number(toRate(form.percent)) || 0;
  let fee = form.feeType === "FLAT" ? flat : form.feeType === "PERCENTAGE" ? amount * rate : flat + amount * rate;
  const min = Number(form.minFee) || 0;
  const max = form.maxFee === "" ? null : Number(form.maxFee);
  if (min > fee) fee = min;
  if (max !== null && !Number.isNaN(max) && fee > max) fee = max;
  return fee + fee * ((Number(form.vatPercent) || 0) / 100);
}

/** The ₦10,000 column and the mobile card both want this. */
const previewOf = (rule: Rule) =>
  feeOn(10000, {
    ...BLANK,
    feeType: rule.feeType,
    flatAmount: rule.flatAmount,
    percent: toPercent(rule.percentageRate),
    minFee: rule.minFee,
    maxFee: rule.maxFee ?? "",
    vatPercent: toPercent(rule.taxRate ?? "0"),
  });

const PREVIEW_AMOUNTS = [1000, 10000, 100000, 1000000];

/** The fields a history entry compares, in the order they are read. */
const AUDITED_FIELDS: Array<[string, string]> = [
  ["audience", "Applies to"],
  ["feeType", "Fee model"],
  ["flatAmount", "Flat amount"],
  ["percentageRate", "Percentage rate"],
  ["minFee", "Minimum fee"],
  ["maxFee", "Maximum fee"],
  ["taxRate", "VAT rate"],
  ["isActive", "Status"],
];

function auditValue(field: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (field === "audience") return AUDIENCE_LABEL[value as Audience] ?? String(value);
  if (field === "percentageRate") return `${toPercent(String(value))}%`;
  if (field === "taxRate") return `${toPercent(String(value))}%`;
  if (field === "isActive") return value ? "Live" : "Paused";
  return String(value);
}

export default function FeesPage() {
  const [data, setData] = useState<Response | null>(null);
  const [editing, setEditing] = useState<Form | null>(null);
  /** Set when editing an existing rule: its key may not be changed. */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const load = useCallback(
    () =>
      apiFetch<Response>("/admin/fees")
        .then((response) => {
          setData(response.data);
          setError("");
        })
        .catch((cause: Error) => setError(cause.message)),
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

  const types = useMemo(() => {
    const all = data?.chargeableTypes?.length ? data.chargeableTypes : FALLBACK_TYPES;
    return all.filter((type) => !HIDDEN_TYPES.includes(type));
  }, [data]);

  const rules = useMemo(
    () => (data?.items ?? []).filter((rule) => !HIDDEN_TYPES.includes(rule.transactionType)),
    [data],
  );

  /** Chargeable types with no rule at all: those transactions are free today. */
  const uncovered = useMemo(
    () =>
      types.filter(
        (type) =>
          !rules.some((rule) => rule.transactionType === type && rule.audience === "EVERYONE"),
      ),
    [types, rules],
  );

  const liveCount = rules.filter((rule) => rule.isActive).length;

  const historyRows = useMemo(
    () =>
      (data?.history ?? []).filter((log) => {
        const type = (log.newValues as Record<string, unknown> | null)?.transactionType;
        return typeof type === "string" ? !HIDDEN_TYPES.includes(type) : true;
      }),
    [data],
  );

  function openNew() {
    setEditingId(null);
    setEditing({ ...BLANK, transactionType: uncovered[0] ?? types[0] ?? "TRANSFER" });
  }

  function openEdit(rule: Rule) {
    setEditingId(rule.id);
    setEditing({
      transactionType: rule.transactionType,
      currencyCode: rule.currencyCode,
      audience: rule.audience,
      feeType: rule.feeType,
      flatAmount: rule.flatAmount,
      percent: toPercent(rule.percentageRate),
      minFee: rule.minFee,
      maxFee: rule.maxFee ?? "",
      vatPercent: toPercent(rule.taxRate ?? "0"),
      isActive: rule.isActive,
      reason: "",
    });
  }

  function closeEditor() {
    setEditing(null);
    setEditingId(null);
  }

  async function submit() {
    if (!editing || editing.reason.trim().length < 5) return;
    setBusy(true);
    try {
      await apiFetch("/admin/fees", {
        method: "POST",
        body: JSON.stringify({
          transactionType: editing.transactionType,
          currencyCode: editing.currencyCode.toUpperCase(),
          audience: editing.audience,
          feeType: editing.feeType,
          flatAmount: editing.flatAmount || "0",
          percentageRate: toRate(editing.percent),
          minFee: editing.minFee || "0",
          maxFee: editing.maxFee === "" ? undefined : editing.maxFee,
          taxRate: toRate(editing.vatPercent),
          isActive: editing.isActive,
          reason: editing.reason.trim(),
        }),
      });
      setToast("Fee rule saved. It applies to new transactions from now.");
      closeEditor();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Fee update failed");
    } finally {
      setBusy(false);
    }
  }

  async function togglePaused(rule: Rule) {
    setBusy(true);
    try {
      await apiFetch("/admin/fees", {
        method: "POST",
        body: JSON.stringify({
          transactionType: rule.transactionType,
          currencyCode: rule.currencyCode,
          audience: rule.audience,
          feeType: rule.feeType,
          flatAmount: rule.flatAmount,
          percentageRate: rule.percentageRate,
          minFee: rule.minFee,
          maxFee: rule.maxFee ?? undefined,
          taxRate: rule.taxRate,
          isActive: !rule.isActive,
          reason: rule.isActive
            ? `${pretty(rule.transactionType)} ${AUDIENCE_LABEL[rule.audience].toLowerCase()} fee paused from the admin console`
            : `${pretty(rule.transactionType)} ${AUDIENCE_LABEL[rule.audience].toLowerCase()} fee resumed from the admin console`,
        }),
      });
      setToast(
        rule.isActive
          ? `${pretty(rule.transactionType)} is now free for ${AUDIENCE_LABEL[rule.audience].toLowerCase()}.`
          : `${pretty(rule.transactionType)} fee is live again for ${AUDIENCE_LABEL[rule.audience].toLowerCase()}.`,
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the rule status");
    } finally {
      setBusy(false);
    }
  }

  /**
   * Removing a merchant rate is not pausing it. Pausing makes the transaction
   * type free for merchants; removing returns them to the Everyone rate.
   */
  async function removeMerchantRate(rule: Rule) {
    const ordinary = rules.find(
      (other) =>
        other.transactionType === rule.transactionType &&
        other.currencyCode === rule.currencyCode &&
        other.audience === "EVERYONE",
    );
    const after = ordinary
      ? `Merchants will pay the Everyone rate: ${ruleText(ordinary)}.`
      : "There is no Everyone rate on this transaction type, so it becomes free for merchants.";
    if (!window.confirm(`Remove the merchant rate on ${pretty(rule.transactionType)}?\n\n${after}`)) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/admin/fees/${rule.id}`, {
        method: "DELETE",
        body: JSON.stringify({
          reason: `${pretty(rule.transactionType)} merchant rate removed from the admin console`,
        }),
      });
      setToast(`Merchants now pay the Everyone rate on ${pretty(rule.transactionType).toLowerCase()}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove that rate");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-black text-slate-950 sm:text-2xl">Pricing &amp; fees</h1>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-600">
            What Rendi charges on each transaction type. A saved change is live immediately for new
            transactions, reason-gated, and recorded against you in the audit trail.
          </p>
          {rules.length > 0 && (
            <p className="mt-2 text-xs font-semibold text-slate-500">
              {rules.length} rule{rules.length === 1 ? "" : "s"} · {liveCount} live ·{" "}
              {rules.length - liveCount} paused
            </p>
          )}
        </div>
        {/* Full-width and stacked on a phone, inline from `sm` up. */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
          <Link
            href="/fees/bills"
            className="flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
          >
            Bill pricing
          </Link>
          <button
            onClick={() => setHistory(true)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
          >
            Change history
          </button>
          <button
            onClick={openNew}
            className="h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            New fee rule
          </button>
        </div>
      </header>

      {error && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* Two presentations of the same rules: a table where there is room for
          one, and a stack of cards where there is not. Neither scrolls
          sideways — a fee you have to drag into view is a fee nobody checks. */}
      <section className="mt-5 hidden overflow-hidden rounded-2xl border border-slate-200 bg-white lg:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-bold">Transaction</th>
              <th className="px-4 py-3 font-bold">Applies to</th>
              <th className="px-4 py-3 font-bold">Model</th>
              <th className="px-4 py-3 font-bold">What it charges</th>
              <th className="px-4 py-3 text-right font-bold">Fee on ₦10,000</th>
              <th className="px-4 py-3 font-bold">Status</th>
              <th className="hidden px-4 py-3 font-bold xl:table-cell">Last changed</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr key={rule.id} className="border-t border-slate-100 hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{pretty(rule.transactionType)}</p>
                  <p className="text-xs text-slate-500">{rule.currencyCode}</p>
                </td>
                <td className="px-4 py-3">
                  <AudiencePill audience={rule.audience} />
                </td>
                <td className="px-4 py-3 text-xs font-semibold text-slate-600">
                  {pretty(rule.feeType)}
                </td>
                <td className="px-4 py-3 font-semibold text-slate-800">{ruleText(rule)}</td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                  {rule.isActive ? formatCurrency(previewOf(rule), rule.currencyCode) : "—"}
                </td>
                <td className="px-4 py-3">
                  <StatusPill active={rule.isActive} />
                </td>
                <td className="hidden px-4 py-3 text-xs text-slate-500 xl:table-cell">
                  {formatDate(rule.updatedAt, { timeStyle: undefined })}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <button
                    onClick={() => openEdit(rule)}
                    className="font-bold text-blue-600 hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => void togglePaused(rule)}
                    className="ml-3 font-bold text-slate-500 hover:underline disabled:opacity-40"
                  >
                    {rule.isActive ? "Pause" : "Resume"}
                  </button>
                  {rule.audience === "MERCHANT" && (
                    <button
                      disabled={busy}
                      onClick={() => void removeMerchantRate(rule)}
                      title="Merchants go back to paying the Everyone rate"
                      className="ml-3 font-bold text-slate-400 hover:text-red-600 hover:underline disabled:opacity-40"
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rules.length && (
          <p className="p-10 text-center text-sm text-slate-500">
            No fee rules configured — every transaction is currently free.
          </p>
        )}
      </section>

      <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:hidden">
        {rules.map((rule) => (
          <article
            key={rule.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate font-bold text-slate-900">
                  {pretty(rule.transactionType)}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {rule.currencyCode} · {pretty(rule.feeType)}
                </p>
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <StatusPill active={rule.isActive} />
                <AudiencePill audience={rule.audience} />
              </span>
            </div>

            <p className="mt-3 font-semibold text-slate-800">{ruleText(rule)}</p>

            <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">Fee on ₦10,000</span>
              <span className="font-bold tabular-nums text-slate-900">
                {rule.isActive ? formatCurrency(previewOf(rule), rule.currencyCode) : "—"}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                {formatDate(rule.updatedAt, { timeStyle: undefined })}
              </span>
              <span className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={() => void togglePaused(rule)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40"
                >
                  {rule.isActive ? "Pause" : "Resume"}
                </button>
                {rule.audience === "MERCHANT" && (
                  <button
                    disabled={busy}
                    onClick={() => void removeMerchantRate(rule)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-500 disabled:opacity-40"
                  >
                    Remove
                  </button>
                )}
                <button
                  onClick={() => openEdit(rule)}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Edit
                </button>
              </span>
            </div>
          </article>
        ))}
        {!rules.length && (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 sm:col-span-2">
            No fee rules configured — every transaction is currently free.
          </p>
        )}
      </section>

      <AjoFeeRules />

      {uncovered.length > 0 && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          <strong>No rule on {uncovered.map(pretty).join(", ")}.</strong> A transaction type with no
          matching rule is charged nothing — that is a decision, so make it deliberately.
        </p>
      )}

      <section className="mt-5 grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-black text-slate-950">How a fee is worked out</h2>
          <ol className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
            <li>
              <strong className="text-slate-900">1.</strong> The rule matching the transaction
              type and currency is found — the merchant rate for a business or community account
              where one exists, otherwise the Everyone rate. No match means no fee.
            </li>
            <li>
              <strong className="text-slate-900">2.</strong> Flat charges the fixed amount;
              percentage charges a share of the amount; hybrid charges both added together.
            </li>
            <li>
              <strong className="text-slate-900">3.</strong> The minimum raises the result, then the
              cap lowers it. The cap wins when both apply.
            </li>
          </ol>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-black text-slate-950">What a change reaches</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            New transactions only. Existing ledger entries are never repriced, and a fee already
            charged is never refunded by editing the rule. Every save records the previous and new
            configuration, your reason and your name — pausing a rule is recorded the same way, and
            makes that transaction type free rather than zero-rated.
          </p>
        </article>
      </section>

      {editing && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-black text-slate-950">
                  {editingId
                    ? `Edit ${pretty(editing.transactionType)} fee · ${AUDIENCE_LABEL[editing.audience]}`
                    : "New fee rule"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Saved changes are live for new transactions immediately.
                </p>
              </div>
              <button
                onClick={closeEditor}
                aria-label="Close"
                className="shrink-0 text-2xl leading-none text-slate-400"
              >
                ×
              </button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Transaction type
                {/* The rule is keyed on type + currency + audience, so changing
                    any of the three on an existing rule would silently write a
                    different row and leave this one as it was. */}
                {editingId ? (
                  <p className="mt-1 flex h-10 items-center rounded-xl bg-slate-100 px-3 text-sm font-semibold normal-case tracking-normal text-slate-700">
                    {pretty(editing.transactionType)}
                  </p>
                ) : (
                  <AdminSelect
                    value={editing.transactionType}
                    onChange={(event) =>
                      setEditing({ ...editing, transactionType: event.target.value, ...(event.target.value === "ACCOUNT_MAINTENANCE" ? { feeType: "FLAT", flatAmount: editing.flatAmount || "0" } : {}) })
                    }
                    containerClassName="mt-1 w-full"
                  >
                    {types.map((type) => (
                      <option key={type} value={type}>
                        {pretty(type)}
                      </option>
                    ))}
                  </AdminSelect>
                )}
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Currency
                {editingId ? (
                  <p className="mt-1 flex h-10 items-center rounded-xl bg-slate-100 px-3 text-sm font-semibold text-slate-700">
                    {editing.currencyCode}
                  </p>
                ) : (
                  <input
                    value={editing.currencyCode}
                    onChange={(event) =>
                      setEditing({ ...editing, currencyCode: event.target.value.toUpperCase() })
                    }
                    maxLength={3}
                    className={field}
                  />
                )}
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
                Applies to
                {editingId ? (
                  <p className="mt-1 flex h-10 items-center rounded-xl bg-slate-100 px-3 text-sm font-semibold normal-case tracking-normal text-slate-700">
                    {AUDIENCE_LABEL[editing.audience]}
                  </p>
                ) : (
                  <AdminSelect
                    value={editing.audience}
                    onChange={(event) =>
                      setEditing({ ...editing, audience: event.target.value as Audience })
                    }
                    containerClassName="mt-1 w-full"
                  >
                    <option value="EVERYONE">Everyone — anyone without a more specific rate</option>
                    <option value="MERCHANT">Merchants — business and community accounts</option>
                  </AdminSelect>
                )}
                <span className="mt-1 block font-semibold normal-case tracking-normal text-slate-400">
                  {editing.audience === "MERCHANT"
                    ? "Merchants take this instead of the Everyone rate. Pause it to make this transaction type free for them alone."
                    : "The rate a payer falls back to when no merchant rate is set."}
                </span>

                {/* A rate that cannot be charged is worse than no rate: the
                    table shows it as live and the money quietly goes out at
                    the Everyone price. */}
                {editing.audience === "MERCHANT" &&
                  !MERCHANT_AWARE_TYPES.includes(editing.transactionType) && (
                    <span className="mt-2 block rounded-lg bg-amber-50 px-3 py-2 font-semibold normal-case leading-5 tracking-normal text-amber-900">
                      {pretty(editing.transactionType)} does not price by payer yet, so this rate
                      would never be charged — merchants would pay the Everyone rate. For money
                      leaving a community or business account, use{" "}
                      <strong>Withdrawal</strong> (to a bank) or <strong>Merchant Settlement</strong>{" "}
                      (a settlement run).
                    </span>
                  )}
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
                Fee model
                <AdminSelect
                  value={editing.feeType}
                  disabled={editing.transactionType === "ACCOUNT_MAINTENANCE"}
                  onChange={(event) =>
                    setEditing({ ...editing, feeType: event.target.value as Rule["feeType"] })
                  }
                  containerClassName="mt-1 w-full"
                >
                  <option value="FLAT">Flat — a fixed amount per transaction</option>
                  <option value="PERCENTAGE">Percentage — a share of the amount</option>
                  <option value="HYBRID">Hybrid — a fixed amount plus a share</option>
                </AdminSelect>
                {editing.transactionType === "ACCOUNT_MAINTENANCE" && <span className="mt-1 block font-semibold normal-case tracking-normal text-slate-400">Debited at most once per wallet per calendar month. Set Everyone for personal accounts and Merchants for business and community accounts.</span>}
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
                  Percentage of the amount
                  <div className="relative mt-1">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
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
                    Stored as {toRate(editing.percent)}
                  </span>
                </label>
              )}

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Minimum fee ({editing.currencyCode})
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={editing.minFee}
                  onChange={(event) => setEditing({ ...editing, minFee: event.target.value })}
                  className={field}
                />
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Maximum fee ({editing.currencyCode})
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  placeholder="No cap"
                  value={editing.maxFee}
                  onChange={(event) => setEditing({ ...editing, maxFee: event.target.value })}
                  className={field}
                />
              </label>

              <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
                VAT on the fee
                <div className="relative mt-1">
                  <input type="number" min="0" max="100" step="0.01" value={editing.vatPercent} onChange={(event) => setEditing({ ...editing, vatPercent: event.target.value })} className={`${field} mt-0 pr-8`} />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-bold text-slate-400">%</span>
                </div>
                <span className="mt-1 block font-semibold normal-case tracking-normal text-slate-400">Added transparently on top of the configured fee.</span>
              </label>
            </div>

            {/* The question an operator is actually asking: what will a
                customer be charged? Computed the way the engine computes it. */}
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                What this charges
              </p>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {PREVIEW_AMOUNTS.map((amount) => (
                  <div key={amount}>
                    <p className="text-[11px] text-slate-500">
                      on {formatCurrency(amount, editing.currencyCode, { compact: true })}
                    </p>
                    <p className="text-sm font-black tabular-nums text-slate-900">
                      {formatCurrency(feeOn(amount, editing), editing.currencyCode)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5">
              <input
                type="checkbox"
                checked={editing.isActive}
                onChange={(event) => setEditing({ ...editing, isActive: event.target.checked })}
                className="mt-0.5 h-4 w-4 accent-blue-600"
              />
              <span>
                <span className="block text-[13px] font-semibold text-slate-800">
                  Charge this fee
                </span>
                <span className="block text-[11px] leading-4 text-slate-500">
                  Unticked, the rule is kept but nothing is charged on this transaction type.
                </span>
              </span>
            </label>

            <label className="mt-4 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Reason for the change
              <textarea
                rows={3}
                value={editing.reason}
                onChange={(event) => setEditing({ ...editing, reason: event.target.value })}
                placeholder="Recorded in the audit trail against your name"
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm font-normal normal-case tracking-normal text-slate-900 outline-none focus:border-blue-500"
              />
            </label>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <button
                onClick={closeEditor}
                className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                disabled={busy || editing.reason.trim().length < 5}
                onClick={() => void submit()}
                className="h-11 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                {busy ? "Saving…" : "Save fee rule"}
              </button>
            </div>
          </div>
        </div>
      )}

      {history && (
        <div className="fixed inset-0 z-[80] bg-slate-950/50" onClick={() => setHistory(false)}>
          <aside
            onClick={(event) => event.stopPropagation()}
            className="ml-auto flex h-full w-full max-w-lg flex-col bg-white"
          >
            <div className="flex items-start justify-between border-b border-slate-100 p-5 sm:p-6">
              <div>
                <h2 className="text-lg font-black text-slate-950 sm:text-xl">Fee change history</h2>
                <p className="mt-1 text-xs text-slate-500">
                  The last 30 changes, newest first, with what each one moved.
                </p>
              </div>
              <button
                onClick={() => setHistory(false)}
                aria-label="Close"
                className="shrink-0 text-2xl leading-none text-slate-400"
              >
                ×
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5 sm:p-6">
              {historyRows.map((log) => {
                const after = (log.newValues ?? {}) as Record<string, unknown>;
                const before = log.oldValues as Record<string, unknown> | null;
                const changes = AUDITED_FIELDS.filter(
                  ([key]) => before && String(before[key] ?? "") !== String(after[key] ?? ""),
                );
                return (
                  <div key={log.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {after.transactionType ? pretty(String(after.transactionType)) : pretty(log.action)}
                        {after.currencyCode ? ` · ${after.currencyCode}` : ""}
                      </p>
                      <p className="text-xs text-slate-500">{formatDate(log.createdAt)}</p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">by {log.actorName ?? "Unknown"}</p>
                    {changes.length > 0 ? (
                      <ul className="mt-3 space-y-1">
                        {changes.map(([key, label]) => (
                          <li key={key} className="text-xs leading-5 text-slate-600">
                            {label}:{" "}
                            <span className="font-semibold text-slate-500 line-through">
                              {auditValue(key, before?.[key])}
                            </span>{" "}
                            → <span className="font-bold text-slate-900">{auditValue(key, after[key])}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500">
                        {before
                          ? "Saved with no change to the charged amounts."
                          : "No previous configuration was recorded against this change."}
                      </p>
                    )}
                    {typeof after.reason === "string" && (
                      <p className="mt-3 border-t border-slate-100 pt-2 text-xs italic leading-5 text-slate-600">
                        “{after.reason}”
                      </p>
                    )}
                  </div>
                );
              })}
              {!historyRows.length && (
                <p className="text-sm text-slate-500">No fee changes recorded yet.</p>
              )}
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="fixed inset-x-4 bottom-5 z-[90] rounded-xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 shadow-xl sm:inset-x-auto sm:right-5">
          ✓ {toast}
        </div>
      )}
    </main>
  );
}

type AjoPricingRule = {
  id: string;
  code: string;
  version: number;
  name: string;
  model: "FIXED" | "PERCENTAGE" | "HYBRID";
  flatAmount: string;
  percentageRate: string;
  minFee: string | null;
  maxFee: string | null;
  taxRate: string;
  taxInclusive: boolean;
  status: string;
  effectiveFrom: string;
};

const AJO_EVENTS = {
  contribution: {
    code: "AJO_CONTRIBUTION_VISTA_FEE",
    label: "Charge each contribution",
    description: "Added to what the member pays whenever an Ajo contribution is collected.",
    payer: "MEMBER",
    application: "ADDED_ON_TOP",
    calculationBase: "CONTRIBUTION_AMOUNT",
  },
  payout: {
    code: "AJO_PAYOUT_VISTA_FEE",
    label: "Charge each payout",
    description: "Deducted when a member receives an Ajo payout.",
    payer: "RECIPIENT",
    application: "DEDUCTED_FROM_AMOUNT",
    calculationBase: "PAYOUT_AMOUNT",
  },
} as const;

function AjoFeeRules() {
  const { profile } = useAdminSession();
  const isSuperAdmin = Boolean(profile?.isSuperAdmin);
  const [rules, setRules] = useState<AjoPricingRule[]>([]);
  const [event, setEvent] = useState<keyof typeof AJO_EVENTS>("contribution");
  const [model, setModel] = useState<AjoPricingRule["model"]>("PERCENTAGE");
  const [flatAmount, setFlatAmount] = useState("0");
  const [percent, setPercent] = useState("0.5");
  const [minFee, setMinFee] = useState("0");
  const [maxFee, setMaxFee] = useState("500");
  const [vatPercent, setVatPercent] = useState("0");
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [contribution, payout] = await Promise.all([
        apiFetch<AjoPricingRule[]>(`/platform/fee-rules?code=${AJO_EVENTS.contribution.code}`),
        apiFetch<AjoPricingRule[]>(`/platform/fee-rules?code=${AJO_EVENTS.payout.code}`),
      ]);
      setRules([...(contribution.data ?? []), ...(payout.data ?? [])]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Ajo pricing");
    }
  }, []);

  useEffect(() => {
    // Fetch settles before state is updated; this is not derived render state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const latest = (code: string) => rules.filter((rule) => rule.code === code).sort((a, b) => b.version - a.version)[0];
  const preview = (rule: AjoPricingRule | undefined) => {
    if (!rule || rule.status !== "ACTIVE") return "No live charge";
    const base = 10000;
    const raw = rule.model === "FIXED" ? Number(rule.flatAmount) : rule.model === "PERCENTAGE" ? base * Number(rule.percentageRate) : Number(rule.flatAmount) + base * Number(rule.percentageRate);
    const fee = Math.min(rule.maxFee ? Number(rule.maxFee) : raw, Math.max(rule.minFee ? Number(rule.minFee) : 0, raw));
    const vat = rule.taxInclusive ? 0 : fee * Number(rule.taxRate || 0);
    return `${formatCurrency(fee + vat, "NGN")} on ₦10,000${Number(rule.taxRate || 0) ? ` (includes ${toPercent(rule.taxRate)}% VAT)` : ""}`;
  };

  const openEditor = (key: keyof typeof AJO_EVENTS) => {
    const rule = latest(AJO_EVENTS[key].code);
    setEvent(key);
    if (rule) {
      setModel(rule.model);
      setFlatAmount(rule.flatAmount);
      setPercent(toPercent(rule.percentageRate));
      setMinFee(rule.minFee ?? "0");
      setMaxFee(rule.maxFee ?? "");
      setVatPercent(toPercent(rule.taxRate ?? "0"));
    }
    setOpen(true);
  };

const cancelPending = async (rule: AjoPricingRule) => {
  if (!window.confirm(`Are you sure you want to cancel version ${rule.version}? This will revert to the previous active version.`)) return;
  setBusy(true); setError(""); setNotice("");
  try {
    await apiFetch(`/platform/fee-rules/${rule.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "SUSPENDED", reason: `Ajo fee version ${rule.version} canceled by administrator` }),
    });
    setNotice(`Version ${rule.version} has been cancelled.`);
    await load();
  } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not cancel the Ajo fee version"); }
  finally { setBusy(false); }
};

const purgeRule = async (rule: AjoPricingRule) => {
  if (!window.confirm(`Are you sure you want to remove/purge the live ${pretty(rule.name)} rule? Active Ajo cycles keep their original pricing.`)) return;
  setBusy(true); setError(""); setNotice("");
  try {
    await apiFetch(`/platform/fee-rules/${rule.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "ARCHIVED", reason: `Ajo fee version ${rule.version} removed/purged by administrator` }),
    });
    setNotice(`Version ${rule.version} has been removed.`);
    await load();
  } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove the Ajo fee"); }
  finally { setBusy(false); }
};

const approve = async (rule: AjoPricingRule) => {
  setBusy(true);
    setError("");
    setNotice("");
    setApprovingId(rule.id);
    try {
      await apiFetch(`/platform/fee-rules/${rule.id}/approve`, {
        method: "POST",
        body: JSON.stringify({
          reason: `Ajo fee version ${rule.version} approved by super administrator`,
        }),
      });
      setNotice(`Version ${rule.version} is now live.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not approve the Ajo fee");
    } finally {
      setApprovingId(null);
      setBusy(false);
    }
  };

  const publish = async () => {
    if (reason.trim().length < 5) { setError("Add a reason of at least 5 characters."); return; }
    setBusy(true); setError("");
    const selected = AJO_EVENTS[event];
    if (!selected) {
      setBusy(false);
      setError("Account maintenance is now configured as a monthly rule in the main fee table above.");
      return;
    }
    try {
      await apiFetch("/platform/fee-rules", {
        method: "POST",
        body: JSON.stringify({
          code: selected.code,
          name: event === "contribution" ? "Rendi Ajo contribution fee" : "Rendi Ajo payout fee",
          description: selected.description,
          model,
          payer: selected.payer,
          beneficiary: "VISTA",
          application: selected.application,
          calculationBase: selected.calculationBase,
          flatAmount: model === "PERCENTAGE" ? "0" : (flatAmount || "0"),
          percentageRate: model === "FIXED" ? "0" : toRate(percent),
          minFee: minFee || undefined,
          maxFee: maxFee || undefined,
          taxRate: toRate(vatPercent),
          taxInclusive: false,
          currencyCode: "NGN",
          countryCode: "NGA",
          productScope: "AJO",
          requiresApproval: !isSuperAdmin,
          reason: reason.trim(),
        }),
      });
      setNotice(isSuperAdmin ? "A new Ajo fee version is now live." : "A new Ajo fee version was submitted for maker-checker approval.");
      setOpen(false); setReason("");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not publish the Ajo fee"); }
    finally { setBusy(false); }
  };

  return (
    <section className="mt-6 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-black text-slate-950">Ajo contribution &amp; payout fees</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Choose where Rendi earns the fee: on every contribution, on every payout, or configure both. These rules are read directly by the Ajo checkout and payout ledger.</p></div>
        <button onClick={() => openEditor("contribution")} className="h-10 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white">Configure Ajo fee</button>
      </div>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {notice && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
        {isSuperAdmin && rules.some((rule) => rule.status === "PENDING_APPROVAL") && (
  <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
    Super admin: pending pricing versions below can be activated immediately.
  </p>
        )}
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(AJO_EVENTS) as Array<keyof typeof AJO_EVENTS>).map((key) => {
          const definition = AJO_EVENTS[key]; const rule = latest(definition.code);
          return <article key={key} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-slate-900">{definition.label}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{definition.description}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${rule?.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{rule?.status?.replaceAll("_", " ") ?? "NOT SET"}</span></div><p className="mt-3 break-words text-sm font-bold text-slate-800">{preview(rule)}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><div className="min-w-0">{rule ? <p className="text-[11px] text-slate-400">Version {rule.version} · {pretty(rule.model)}</p> : <span />}</div><div className="flex shrink-0 flex-wrap items-center gap-3">{isSuperAdmin && rule?.status === "PENDING_APPROVAL" && <button disabled={busy} onClick={() => void approve(rule)} className="text-xs font-bold text-emerald-700 disabled:opacity-50">{approvingId === rule.id ? "Activating…" : "Make live"}</button>}<button onClick={() => openEditor(key)} className="text-xs font-bold text-blue-700">{rule ? "Edit rule" : "Set rule"}</button>{rule?.status === "PENDING_APPROVAL" && <button disabled={busy} onClick={() => void cancelPending(rule)} className="text-xs font-bold text-amber-700 disabled:opacity-50">Cancel</button>}{rule?.status === "ACTIVE" && <button disabled={busy} onClick={() => void purgeRule(rule)} className="text-xs font-bold text-red-700 disabled:opacity-50">Remove</button>}</div></div></article>;
        })}
      </div>

      {open && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4" onClick={() => setOpen(false)}><div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}><div className="flex justify-between"><div><h3 className="text-lg font-black">Configure Ajo fee</h3><p className="mt-1 text-xs text-slate-500">The selected event determines who pays and how the fee enters the ledger.</p></div><button onClick={() => setOpen(false)} className="text-2xl text-slate-400">×</button></div><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-xs font-bold text-slate-600 sm:col-span-2">Charge event<select value={event} onChange={(e) => setEvent(e.target.value as keyof typeof AJO_EVENTS)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="contribution">Each contribution — added to member payment</option><option value="payout">Each payout — deducted from recipient payout</option></select></label><label className="text-xs font-bold text-slate-600 sm:col-span-2">Fee model<select value={model} onChange={(e) => setModel(e.target.value as AjoPricingRule["model"])} className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="FIXED">Flat amount</option><option value="PERCENTAGE">Percentage</option><option value="HYBRID">Flat amount + percentage</option></select></label>{model !== "PERCENTAGE" && <label className="text-xs font-bold text-slate-600">Flat amount (NGN)<input type="number" min="0" value={flatAmount} onChange={(e) => setFlatAmount(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>}{model !== "FIXED" && <label className="text-xs font-bold text-slate-600">Percentage<input type="number" min="0" max="100" step="0.01" value={percent} onChange={(e) => setPercent(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label>}<label className="text-xs font-bold text-slate-600">Minimum fee<input type="number" min="0" value={minFee} onChange={(e) => setMinFee(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-bold text-slate-600">Maximum fee<input type="number" min="0" value={maxFee} onChange={(e) => setMaxFee(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-bold text-slate-600 sm:col-span-2">VAT on this fee (%)<input type="number" min="0" max="100" step="0.01" value={vatPercent} onChange={(e) => setVatPercent(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-bold text-slate-600 sm:col-span-2">Reason for change<input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder="Why this rate is being introduced or changed" /></label></div><p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">{isSuperAdmin ? "As super admin, this change goes live immediately. Active Ajo cycles keep their original pricing; this version applies only to cycles created after this change." : "A second authorised administrator must approve this pricing version. Active Ajo cycles keep their original pricing; this version applies only to cycles created after approval."}</p><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button onClick={() => setOpen(false)} className="h-10 w-full rounded-xl border border-slate-200 px-4 text-sm font-bold sm:w-auto">Cancel</button><button disabled={busy} onClick={() => void publish()} className="h-10 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-50 sm:w-auto">{busy ? "Saving…" : isSuperAdmin ? "Publish now" : "Submit for approval"}</button></div></div></div>}
    </section>
  );
}

/**
 * Marks which payers a row is for. Only drawn with colour for MERCHANT: the
 * ordinary rate is the default case and badging every row the same shade
 * would make the one exception harder to spot, not easier.
 */
function AudiencePill({ audience }: { audience: Audience }) {
  return (
    <span
      title={AUDIENCE_HINT[audience]}
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold ${
        audience === "MERCHANT" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"
      }`}
    >
      {AUDIENCE_LABEL[audience]}
    </span>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-bold ${active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
    >
      {active ? "Live" : "Paused — free"}
    </span>
  );
}

const field =
  "mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold normal-case tracking-normal text-slate-900 outline-none focus:border-blue-500";
