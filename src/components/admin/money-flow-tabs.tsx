"use client";

import Link from "next/link";

/**
 * The Transactions / Bills switch for the Money flow desk.
 *
 * Two views of the same money: every fee source, and the bill-specific cut
 * (airtime, data, electricity, TV, betting, exam pins). Kept as one component
 * so both pages always render the same control and neither drifts.
 */
export function MoneyFlowTabs({ active }: { active: "transactions" | "bills" }) {
  const tab = (key: "transactions" | "bills", label: string, href: string) =>
    active === key ? (
      <span className="rounded-md bg-[#1F3770] px-4 py-2 text-white shadow-sm">{label}</span>
    ) : (
      <Link
        href={href}
        className="rounded-md px-4 py-2 text-slate-600 transition hover:bg-slate-100"
      >
        {label}
      </Link>
    );

  return (
    <div className="mt-3 flex items-center gap-2">
      <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">View</span>
      <div className="inline-flex rounded-lg border border-[#E3E8F0] bg-white p-1 text-xs font-bold">
        {tab("transactions", "Transactions", "/money-flow")}
        {tab("bills", "Bills", "/money-flow/bills")}
      </div>
    </div>
  );
}
