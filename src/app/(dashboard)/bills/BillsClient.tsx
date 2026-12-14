"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminApi } from "@/lib/api";
import { useDebounce } from "@/hooks/use-debounce";
import { useAdminSession } from "@/components/providers/session-provider";
import { formatCurrency, formatDate } from "@/lib/utils";

type BillRow = {
  id: string;
  transactionId: string;
  category: string;
  billerCode: string;
  billerName: string;
  itemName?: string | null;
  customer: string;
  customerName?: string | null;
  amount: string;
  feeAmount?: string | null;
  currencyCode: string;
  status: string;
  token?: string | null;
  failureReason?: string | null;
  providerReference?: string | null;
  createdAt: string;
  user?: {
    id: string;
    phone?: string | null;
    profile?: { firstName?: string | null; lastName?: string | null } | null;
  } | null;
  transaction?: { id: string; transactionReference: string } | null;
};

type Summary = {
  totalPayments: number;
  successful: number;
  pending: number;
  failed: number;
  volume: number;
  volumeToday: number;
};

const CATEGORY_LABELS: Record<string, string> = {
  AIRTIME: "Airtime",
  DATA: "Data",
  ELECTRICITY: "Electricity",
  CABLE: "TV / Cable",
  BET: "Betting",
  EXAM_PIN: "Exam pin",
};

const CATEGORY_OPTIONS: Array<[string, string]> = [
  ["", "All services"],
  ["AIRTIME", "Airtime"],
  ["DATA", "Data"],
  ["ELECTRICITY", "Electricity"],
  ["CABLE", "TV / Cable"],
  ["BET", "Betting"],
  ["EXAM_PIN", "Exam pins"],
];

const STATUS_OPTIONS: Array<[string, string]> = [
  ["", "All statuses"],
  ["SUCCESS", "Paid"],
  ["PENDING", "Pending"],
  ["PROCESSING", "Processing"],
  ["INITIATED", "Initiated"],
  ["FAILED", "Failed"],
  ["REVERSED", "Reversed"],
];

export default function BillsClient() {
  const { can } = useAdminSession();
  const [search, setSearch] = useState("");
  const deferred = useDebounce(search, 350);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BillRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const params: Record<string, string | number | undefined> = {
        page,
        limit: 25,
        category: category || undefined,
        status: status || undefined,
        search: deferred || undefined,
      };
      try {
        const r = await adminApi.billPayments(params);
        if (cancelled) return;
        const payload = r.data as {
          items?: BillRow[];
          total?: number;
          totalPages?: number;
          summary?: Summary;
        };
        setData(payload.items ?? []);
        setTotal(payload.total ?? 0);
        setTotalPages(payload.totalPages ?? 1);
        setSummary(payload.summary ?? null);
        setError("");
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, category, status, deferred]);

  const metrics: Array<[string, string, string]> = [
    ["Collected (paid)", formatCurrency(summary?.volume ?? 0, "NGN"), "good"],
    ["Today", formatCurrency(summary?.volumeToday ?? 0, "NGN"), ""],
    ["Payments", (summary?.totalPayments ?? total).toLocaleString(), ""],
    ["Successful", String(summary?.successful ?? 0), "good"],
    ["Pending", String(summary?.pending ?? 0), "warn"],
    ["Failed", String(summary?.failed ?? 0), "bad"],
  ];

  return (
    <div className="min-w-0 flex-1 bg-[#F7F9FC]">
      <main className="mx-auto max-w-[1240px] space-y-5 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-[25px] font-extrabold tracking-tight">Bill payments</h1>
            <p className="mt-1 text-xs text-slate-600">
              Every airtime, data, electricity, TV, betting and exam-pin purchase across all users.
            </p>
          </div>
          {can("fees") && (
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link
                href="/money-flow/bills"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Money in from bills
              </Link>
              <Link
                href="/fees/bills"
                className="inline-flex h-10 items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
              >
                Bill pricing
              </Link>
            </div>
          )}
        </div>

        <section className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3 xl:grid-cols-6">
          {metrics.map(([labelText, value, tone]) => (
            <div key={labelText}>
              <p className="text-[11px] text-slate-600">{labelText}</p>
              <p
                className={`mt-1 text-lg font-extrabold ${
                  tone === "good"
                    ? "text-emerald-600"
                    : tone === "bad"
                      ? "text-red-600"
                      : tone === "warn"
                        ? "text-amber-600"
                        : ""
                }`}
              >
                {value}
              </p>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative min-w-0 flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">⌕</span>
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Ref, phone, customer name, biller, meter / smartcard"
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-blue-500"
            />
          </div>
          <Select
            label="Service"
            value={category}
            onChange={(v) => {
              setCategory(v);
              setPage(1);
            }}
            options={CATEGORY_OPTIONS}
          />
          <Select
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-xs">
              <thead className="bg-[#E9EEF6] text-[10px] uppercase tracking-wider text-slate-600">
                <tr>
                  <Th>Reference</Th>
                  <Th>Date / time</Th>
                  <Th>Customer</Th>
                  <Th>Service</Th>
                  <Th>Biller / package</Th>
                  <Th>Recipient</Th>
                  <Th right>Amount</Th>
                  <Th>Status</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <Empty text="Loading bill payments…" />
                ) : data.length ? (
                  data.map((t) => {
                    const name = person(t);
                    return (
                      <tr
                        key={t.id}
                        className={`border-t border-slate-200 transition hover:bg-blue-50/40 ${
                          t.status === "PENDING" || t.status === "PROCESSING" ? "bg-blue-50/30" : ""
                        }`}
                      >
                        <Td>
                          <Link
                            href={`/transactions/${t.transactionId}`}
                            className="font-mono font-semibold text-slate-800 hover:text-blue-600"
                          >
                            {t.transaction?.transactionReference ?? t.providerReference ?? t.id.slice(0, 12)}
                          </Link>
                        </Td>
                        <Td>{formatDate(t.createdAt)}</Td>
                        <Td>
                          {t.user ? (
                            <Link href={`/users/${t.user.id}`} className="font-bold hover:text-blue-600">
                              {name}
                            </Link>
                          ) : (
                            <span className="font-bold">{name}</span>
                          )}
                          <span className="block text-[10px] text-slate-500">{maskPhone(t.user?.phone)}</span>
                        </Td>
                        <Td>{categoryLabel(t.category)}</Td>
                        <Td>
                          <span className="font-semibold text-slate-800">{t.billerName}</span>
                          {t.itemName ? (
                            <span className="block text-[10px] text-slate-500">{t.itemName}</span>
                          ) : null}
                          {t.token ? (
                            <span className="mt-0.5 block font-mono text-[10px] font-semibold text-emerald-700">
                              {t.token}
                            </span>
                          ) : null}
                        </Td>
                        <Td>
                          <span className="font-mono text-slate-700">{t.customer}</span>
                          {t.customerName ? (
                            <span className="block text-[10px] text-slate-500">{t.customerName}</span>
                          ) : null}
                          {t.failureReason && t.status === "FAILED" ? (
                            <span className="block max-w-[180px] truncate text-[10px] text-red-500" title={t.failureReason}>
                              {t.failureReason}
                            </span>
                          ) : null}
                        </Td>
                        <Td right strong>
                          {formatCurrency(t.amount, t.currencyCode)}
                        </Td>
                        <Td>
                          <Status value={t.status} />
                        </Td>
                        <Td>
                          <Link
                            href={`/transactions/${t.transactionId}`}
                            aria-label="Open transaction"
                            className="text-lg font-bold text-slate-400"
                          >
                            •••
                          </Link>
                        </Td>
                      </tr>
                    );
                  })
                ) : (
                  <Empty text="No bill payments match these filters." />
                )}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="flex flex-col justify-between gap-3 px-2 text-xs text-slate-600 sm:flex-row sm:items-center">
          <span>
            Showing {data.length ? `${(page - 1) * 25 + 1}–${(page - 1) * 25 + data.length}` : "0"} of{" "}
            {total.toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page === 1}
              onClick={() => setPage((p) => p - 1)}
              className="h-9 rounded-lg border bg-white px-3 disabled:opacity-40"
            >
              ‹
            </button>
            <span className="flex h-9 min-w-9 items-center justify-center rounded-lg bg-slate-950 px-3 font-bold text-white">
              {page}
            </span>
            <span>of {totalPages}</span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="h-9 rounded-lg border bg-white px-3 disabled:opacity-40"
            >
              ›
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<[string, string]>;
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 min-w-[132px] appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-xs"
      >
        {options.map(([v, l]) => (
          <option key={v || "all"} value={v}>
            {l}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
        viewBox="0 0 16 16"
        fill="none"
      >
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function Status({ value }: { value: string }) {
  const v = value.toUpperCase();
  const color =
    v.includes("SUCCESS") || v.includes("COMPLETED")
      ? "bg-emerald-50 text-emerald-700"
      : v.includes("FAILED") || v.includes("HELD")
        ? "bg-red-50 text-red-600"
        : v.includes("PENDING") || v.includes("PROCESSING") || v.includes("INITIATED")
          ? "bg-blue-50 text-blue-600"
          : v.includes("REVERSED")
            ? "bg-slate-100 text-slate-600"
            : "bg-amber-50 text-amber-700";
  const label = v === "INITIATED" ? "Pending" : v.replaceAll("_", " ");
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${color}`}>
      ●&nbsp; {label}
    </span>
  );
}

function Th({ children, right }: { children?: React.ReactNode; right?: boolean }) {
  return <th className={`px-3 py-3 ${right ? "text-right" : ""}`}>{children}</th>;
}
function Td({
  children,
  right,
  strong,
}: {
  children: React.ReactNode;
  right?: boolean;
  strong?: boolean;
}) {
  return (
    <td className={`px-3 py-3 ${right ? "text-right" : ""} ${strong ? "font-bold" : ""}`}>
      {children}
    </td>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <tr>
      <td colSpan={9} className="p-12 text-center text-slate-500">
        {text}
      </td>
    </tr>
  );
}

function categoryLabel(c: string) {
  return (
    CATEGORY_LABELS[c] ??
    c
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (m) => m.toUpperCase())
  );
}

function person(t: BillRow) {
  const first = t.user?.profile?.firstName ?? "";
  const last = t.user?.profile?.lastName ?? "";
  const name = `${first} ${last}`.trim();
  return name || t.customerName || "Customer";
}

function maskPhone(phone?: string | null) {
  if (!phone) return "";
  return `${phone.slice(0, 4)} ••• ${phone.slice(-4)}`;
}
