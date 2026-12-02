"use client";

import { useEffect, useRef, useState } from "react";

export type ExportCell = string | number | boolean | null | undefined;
export type ExportRow = Record<string, ExportCell>;

type Props = { title: string; filename: string; rows: ExportRow[]; size?: "sm" | "md" };

const printable = (value: ExportCell) => value == null ? "" : String(value);
const escapeHtml = (value: ExportCell) => printable(value)
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const csvCell = (value: ExportCell) => `"${printable(value).replaceAll('"', '""')}"`;

function save(contents: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ExportMenu({ title, filename, rows, size = "md" }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const columns = rows.length ? Object.keys(rows[0]) : [];

  useEffect(() => {
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  const exportCsv = () => {
    const csv = [columns.map(csvCell), ...rows.map((row) => columns.map((column) => csvCell(row[column])))]
      .map((line) => line.join(",")).join("\n");
    save(`\uFEFF${csv}`, "text/csv;charset=utf-8", `${filename}.csv`);
    setOpen(false);
  };
  const exportTxt = () => {
    const txt = [columns, ...rows.map((row) => columns.map((column) => printable(row[column])))]
      .map((line) => line.join("\t")).join("\n");
    save(txt, "text/plain;charset=utf-8", `${filename}.txt`);
    setOpen(false);
  };
  const exportPdf = () => {
    const popup = window.open("", "_blank");
    if (!popup) return;
    popup.opener = null;
    popup.document.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title><style>body{font:12px system-ui;margin:32px;color:#0f172a}h1{font-size:20px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #cbd5e1;text-align:left}th{background:#f1f5f9}@media print{body{margin:12mm}}</style></head><body><h1>${escapeHtml(title)}</h1><table><thead><tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map((column) => `<td>${escapeHtml(row[column])}</td>`).join("")}</tr>`).join("")}</tbody></table><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
    popup.document.close();
    setOpen(false);
  };

  return <div ref={root} className="relative inline-block">
    <button type="button" onClick={() => setOpen((value) => !value)} disabled={!rows.length} aria-haspopup="menu" aria-expanded={open} className={`${size === "sm" ? "h-10 px-4 text-xs" : "h-11 px-5 text-sm"} inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white font-bold shadow-sm disabled:cursor-not-allowed disabled:opacity-40`}>
      ⇩ &nbsp;Export this page
    </button>
    {open && <div role="menu" className="absolute right-0 z-50 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
      <button role="menuitem" onClick={exportPdf} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-slate-100">Export as PDF</button>
      <button role="menuitem" onClick={exportTxt} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-slate-100">Export as TXT</button>
      <button role="menuitem" onClick={exportCsv} className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-slate-100">Export as CSV</button>
    </div>}
  </div>;
}
