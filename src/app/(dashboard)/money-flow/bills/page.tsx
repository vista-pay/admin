"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminApi } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { AreaTrend } from "@/components/admin/area-trend";
import { MoneyFlowTabs } from "@/components/admin/money-flow-tabs";

type BillRevenue = {
  currency: string;
  periodDays: number;
  totals: {
    revenue: string;
    collected: string;
    payments: number;
    revenueAllTime: string;
    collectedAllTime: string;
  };
  byCategory: Array<{
    category: string;
    revenue: string;
    collected: string;
    payments: number;
  }>;
  series: Array<{ date: string; amount: string }>;
  billers: Array<{
    billerCode: string;
    billerName: string;
    category: string;
    revenue: string;
    payments: number;
  }>;
};

const CATEGORY_LABELS: Record<string, string> = {
  AIRTIME: "Airtime",
  DATA: "Data",
  ELECTRICITY: "Electricity",
  CABLE: "TV / Cable",
  BET: "Betting",
  EXAM_PIN: "Exam pin",
};

const label = (category: string) => CATEGORY_LABELS[category] ?? category;

const CATEGORY_COLOURS: Record<string, string> = {
  AIRTIME: "#1F3770",
  DATA: "#059669",
  ELECTRICITY: "#B45309",
  CABLE: "#7C3AED",
  BET: "#DB2777",
  EXAM_PIN: "#0891B2",
};

function Stat({
  title,
  value,
  hint,
  tone,
}: {
  title: string;
  value: string;
  hint?: string;
  tone?: "good" | "muted";
}) {
  return (
    <div className="rounded-xl border border-[#E3E8F0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">{title}</p>
      <p
        className={`mt-1 text-xl font-bold tabular-nums ${
          tone === "good" ? "text-emerald-600" : tone === "muted" ? "text-slate-500" : "text-[#0F172A]"
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default function BillRevenuePage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<BillRevenue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      adminApi
        .revenueBills(days, "NGN")
        .then((response) => {
          setData(response.data as BillRevenue);
          setError("");
        })
        .catch((cause: Error) => setError(cause.message))
        .finally(() => setLoading(false)),
    [days],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const revenueTotal = useMemo(
    () => Math.max(Number(data?.totals.revenue ?? 0), 0),
    [data],
  );
  const hasRevenue = revenueTotal > 0;

  return (
    <div className="min-w-0 flex-1 bg-[#F8FAFC]">
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 py-5 sm:px-6 lg:px-8">
        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[26px] font-bold tracking-[-0.035em] text-[#0F172A]">Money in from bills</h1>
            <p className="mt-1 max-w-2xl text-xs text-[#64748B]">
              What the platform kept from airtime, data, electricity, TV, betting and exam pins. Revenue is the
              markup credited to the platform account; collected is the full amount customers paid.
            </p>
            <MoneyFlowTabs active="bills" />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="h-10 rounded-lg border border-[#E3E8F0] bg-white px-3 text-xs"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          </div>
        </section>

        {error ? (
          <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>
        ) : null}

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat
            title={`Markup revenue · ${days}d`}
            value={formatCurrency(data?.totals.revenue ?? 0, "NGN")}
            hint="Kept by the platform"
            tone="good"
          />
          <Stat
            title={`Collected · ${days}d`}
            value={formatCurrency(data?.totals.collected ?? 0, "NGN")}
            hint="Full amount paid by customers"
          />
          <Stat
            title="Successful payments"
            value={(data?.totals.payments ?? 0).toLocaleString()}
            hint={`In the last ${days} days`}
          />
          <Stat
            title="Revenue all time"
            value={formatCurrency(data?.totals.revenueAllTime ?? 0, "NGN")}
            hint="Every bill markup ever credited"
            tone="muted"
          />
        </section>

        <section className="rounded-xl border border-[#E3E8F0] bg-white">
          <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
            <h2 className="text-sm font-bold">Bill markup, per day</h2>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              Credits to the platform revenue account attributable to bill payments
            </p>
          </div>
          <div className="px-4 py-4 sm:px-5">
            {loading && !data ? (
              <p className="py-16 text-center text-sm text-slate-500">Loading…</p>
            ) : (
              <AreaTrend
                data={data?.series ?? []}
                x="date"
                height={240}
                series={[{ key: "amount", name: "Bill revenue", color: "#059669" }]}
              />
            )}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <article className="overflow-hidden rounded-xl border border-[#E3E8F0] bg-white">
            <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
              <h2 className="text-sm font-bold">By product</h2>
              <p className="mt-0.5 text-[11px] text-[#64748B]">Revenue and gross collected, last {days} days</p>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Product</th>
                  <th className="px-4 py-2.5 text-right font-bold">Revenue</th>
                  <th className="px-4 py-2.5 text-right font-bold">Collected</th>
                  <th className="px-4 py-2.5 text-right font-bold">Payments</th>
                  <th className="px-4 py-2.5 text-right font-bold">Share</th>
                </tr>
              </thead>
              <tbody>
                {(data?.byCategory ?? []).map((row) => {
                  const share = data && Number(data.totals.revenue) > 0
                    ? Math.round((Number(row.revenue) / Number(data.totals.revenue)) * 100)
                    : 0;
                  return (
                    <tr key={row.category} className="border-t border-slate-100">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: CATEGORY_COLOURS[row.category] ?? "#64748B" }}
                          />
                          {label(row.category)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
                        {formatCurrency(row.revenue, data?.currency ?? "NGN")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(row.collected, data?.currency ?? "NGN")}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {row.payments.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">{share}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!loading && !hasRevenue ? (
              <p className="p-8 text-center text-sm text-slate-500">
                No bill markup was earned in this period.
              </p>
            ) : null}
          </article>

          <article className="overflow-hidden rounded-xl border border-[#E3E8F0] bg-white">
            <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
              <h2 className="text-sm font-bold">Top billers</h2>
              <p className="mt-0.5 text-[11px] text-[#64748B]">Revenue by provider, last {days} days</p>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Biller</th>
                  <th className="px-4 py-2.5 font-bold">Product</th>
                  <th className="px-4 py-2.5 text-right font-bold">Revenue</th>
                  <th className="px-4 py-2.5 text-right font-bold">Payments</th>
                </tr>
              </thead>
              <tbody>
                {(data?.billers ?? []).map((row) => (
                  <tr key={`${row.billerCode}-${row.category}`} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-semibold text-slate-800">{row.billerName}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{label(row.category)}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
                      {formatCurrency(row.revenue, data?.currency ?? "NGN")}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                      {row.payments.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && !(data?.billers.length ?? 0) ? (
              <p className="p-8 text-center text-sm text-slate-500">No bill revenue to attribute yet.</p>
            ) : null}
          </article>
        </section>

        <p className="text-[10px] leading-4 text-slate-500">
          Revenue is the markup kept from each bill, credited to the platform revenue account and reduced by
          refunds. Collected is the face value plus markup the customer paid; the face value is settled to the
          biller, so it is not platform income.
        </p>
      </main>
    </div>
  );
}
