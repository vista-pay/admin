"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAdminSession } from "@/components/providers/session-provider";
import { formatDate } from "@/lib/utils";

type Document = {
  id: string;
  type: string;
  fileUrl: string;
  status: string;
  createdAt: string;
};
type Kyc = {
  status: string;
  tier: string;
  submittedForReviewAt?: string;
  idVerifiedAt?: string;
  selfieVerifiedAt?: string;
  tier1CompletedAt?: string;
  tier2CompletedAt?: string;
  tier3CompletedAt?: string;
  dojahStatus?: string;
  rejectionReason?: string;
  updatedAt: string;
  documents: Document[];
};
type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  kycStatus: string;
  kycTier: string;
  createdAt: string;
  profile?: {
    dateOfBirth?: string;
    country?: string;
    address?: string;
    city?: string;
    state?: string;
  } | null;
  kycRecord?: Kyc | null;
};
type ReviewQueue = {
  items: UserRow[];
  total: number;
  pending: number;
  page: number;
  totalPages: number;
};
type StaffAdmin = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
};
type DocumentShare = {
  adminUserId: string;
  adminName: string;
  adminEmail: string;
  roleName: string;
  reason: string;
  createdAt: string;
};

export default function KycPage() {
  const { profile } = useAdminSession();
  const isSuperAdmin = Boolean(profile?.isSuperAdmin);
  const [data, setData] = useState<ReviewQueue | null>(null);
  const [selected, setSelected] = useState<UserRow | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [documentType, setDocumentType] = useState("PROOF_OF_ADDRESS");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [staff, setStaff] = useState<StaffAdmin[]>([]);
  const [shares, setShares] = useState<DocumentShare[]>([]);
  const [shareAdminId, setShareAdminId] = useState("");
  const [shareReason, setShareReason] = useState("");
const [showManualApproval, setShowManualApproval] = useState(false);
const [manualReason, setManualReason] = useState("");
const [showTier3Override, setShowTier3Override] = useState(false);
const [tier3Reason, setTier3Reason] = useState("");

  const loadShares = useCallback(async (userId: string) => {
    try {
      const res = await apiFetch<DocumentShare[]>(
        `/admin/kyc/users/${userId}/document-shares`,
      );
      setShares(res.data ?? []);
    } catch {
      setShares([]);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<ReviewQueue>("/admin/kyc/review-queue", {
        params: { page, limit: 30, status: status || undefined },
      });
      setData(res.data);
setSelected(
 (current) =>
 res.data.items.find((u) => u.id === current?.id) ??
 res.data.items[0] ??
 null,
 );
 setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load KYC queue");
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiFetch<StaffAdmin[]>("/admin/admins")
      .then((r) => setStaff((r.data as StaffAdmin[]) ?? []))
      .catch(() => setStaff([]));
  }, [isSuperAdmin]);

useEffect(() => {
const id = selected?.id;
if (!isSuperAdmin) return;
void Promise.resolve(id).then((userId) => {
if (userId) void loadShares(userId);
else setShares([]);
});
}, [selected?.id, isSuperAdmin, loadShares]);

async function review(next: "APPROVED" | "REJECTED") {
    if (!selected?.kycRecord) return;
    if (next === "REJECTED" && reason.trim().length < 5) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/kyc/users/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: next,
          reason: next === "REJECTED" ? reason.trim() : undefined,
        }),
      });
      setToast(
        next === "APPROVED"
          ? "Verification approved successfully."
          : "Verification rejected and customer notified.",
      );
      setReason("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review failed");
    } finally {
      setBusy(false);
    }
  }

  async function manualApprove() {
    if (!selected || manualReason.trim().length < 10) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/kyc/users/${selected.id}/manual-approve`, {
        method: "PATCH",
        body: JSON.stringify({ reason: manualReason.trim() }),
      });
      setToast("Verification approved manually; the waiver has been recorded.");
      setManualReason("");
      setShowManualApproval(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Manual approval failed");
    } finally {
      setBusy(false);
    }
  }

  async function promoteTier3() {
 if (!selected || tier3Reason.trim().length < 10) return;
 setBusy(true);
 try {
 await apiFetch(`/admin/kyc/users/${selected.id}/tier3/manual`, {
 method: "PATCH",
 body: JSON.stringify({ reason: tier3Reason.trim() }),
 });
 setToast("Tier 3 granted manually; the Dojah bypass has been recorded.");
 setTier3Reason("");
 setShowTier3Override(false);
 await load();
 } catch (e) {
 setError(e instanceof Error ? e.message : "Tier 3 override failed");
 } finally {
 setBusy(false);
 }
}

async function requestDocument() {
    if (!selected?.kycRecord) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/kyc/users/${selected.id}/request-document`, {
        method: "POST",
        body: JSON.stringify({ type: documentType, note: reason.trim() || undefined }),
      });
      setToast("Document request sent to the customer.");
      setReason("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not request document");
    } finally {
      setBusy(false);
    }
  }

  async function shareDocuments() {
    if (!selected || !shareAdminId) return;
    setBusy(true);
    try {
      await apiFetch(`/admin/kyc/users/${selected.id}/document-shares`, {
        method: "POST",
        body: JSON.stringify({
          adminUserId: shareAdminId,
          reason: shareReason.trim() || undefined,
        }),
      });
      setToast("Documents shared with the selected staff member.");
      setShareAdminId("");
      setShareReason("");
      await loadShares(selected.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share documents");
    } finally {
      setBusy(false);
    }
  }

  async function revokeShare(adminUserId: string) {
    if (!selected) return;
    setBusy(true);
    try {
      await apiFetch(
        `/admin/kyc/users/${selected.id}/document-shares/${adminUserId}`,
        { method: "DELETE" },
      );
      setToast("Document access revoked.");
      await loadShares(selected.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not revoke access");
    } finally {
      setBusy(false);
    }
  }

  const users = data?.items ?? [];
  const record = selected?.kycRecord;
  const ready = Boolean(record?.tier3CompletedAt && record?.selfieVerifiedAt);
  return (
    <div className="min-w-0 flex-1 bg-[#F7F9FC]">
      <main className="mx-auto max-w-[1240px] space-y-5 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h1 className="text-[25px] font-extrabold tracking-tight">KYC reviews</h1>
            <p className="mt-1 text-xs text-slate-600">
              {data?.pending ?? 0} waiting · automated checks support the final human decision
            </p>
          </div>
          <Filter
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
        </div>
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}
        <section className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Queue</h2>
              <span className="text-xs text-slate-500">Oldest first</span>
            </div>
            <div className="mt-3 space-y-2">
              {loading ? (
                <p className="py-10 text-center text-xs text-slate-500">Loading queue…</p>
              ) : users.length ? (
                users.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => {
                      setSelected(u);
                      setReason("");
                      setShowManualApproval(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${
                      selected?.id === u.id
                        ? "border-blue-500 bg-emerald-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold">
                      {initials(u.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-xs">{u.name || "Unnamed customer"}</b>
                      <small className="block truncate text-[10px] text-slate-500">
                        {u.kycTier.replace("TIER_", "Tier ")} ·{" "}
                        {u.kycRecord?.documents?.[0]?.type?.replaceAll("_", " ") ?? "No document"}
                      </small>
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {age(u.kycRecord?.submittedForReviewAt ?? u.kycRecord?.updatedAt ?? u.createdAt)}
                    </span>
                  </button>
                ))
              ) : (
                <p className="py-10 text-center text-xs text-slate-500">
                  No applications in this queue.
                </p>
              )}
            </div>
            <div className="mt-4 flex justify-between text-xs">
              <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                ← Previous
              </button>
              <button
                disabled={page >= (data?.totalPages ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Next →
              </button>
            </div>
          </aside>
          <article className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            {selected && record ? (
              <>
                <div className="flex flex-col justify-between gap-3 sm:flex-row">
                  <div>
                    <h2 className="text-lg font-extrabold">
                      {selected.name} · {record.tier.replace("TIER_", "Tier ")}
                    </h2>
                    <p className="mt-1 text-xs text-red-500">
                      {selected.id} · submitted {formatDate(record.submittedForReviewAt ?? record.updatedAt)}
                    </p>
                  </div>
                  <Badge value={selected.kycStatus} />
                </div>
                <div className="mt-5 grid gap-4 md:grid-cols-[1.2fr_.8fr]">
                  <div className="rounded-2xl border border-blue-400 bg-emerald-50 p-4">
                    <p className="text-[10px] font-extrabold uppercase text-emerald-800">
                      {record.documents?.[0]?.type?.replaceAll("_", " ") ??
                        (record.selfieVerifiedAt ? "Dojah provider evidence" : "Identity document")}
                    </p>
                    <div className="mt-4 grid grid-cols-[84px_1fr] gap-4">
                      {/^https:\/\//.test(record.documents?.[0]?.fileUrl ?? "") ? (
                        <a
                          href={record.documents[0].fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open full size"
                        >
                          <img
                            src={record.documents[0].fileUrl}
                            alt={record.documents[0].type.replaceAll("_", " ")}
                            className="h-28 w-[84px] rounded-xl border border-slate-200 bg-slate-100 object-cover"
                          />
                        </a>
                      ) : (
                        <div className="h-28 rounded-xl bg-slate-200" />
                      )}
                      <div className="space-y-3 pt-1">
                        {Array.from({ length: 4 }, (_, i) => (
                          <div
                            key={i}
                            className="h-2 rounded bg-slate-200"
                            style={{ width: `${85 - i * 9}%` }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-4 truncate text-[10px] text-slate-600">
                      Secure reference:{" "}
                      {record.documents?.[0]?.fileUrl ?? record.dojahStatus ?? "Not attached"}
                    </p>
                  </div>
                  <div className="grid grid-cols-[1fr_120px] gap-3">
                    <div className="flex min-h-44 items-center justify-center rounded-full bg-blue-100 text-5xl text-blue-300">
                      ●
                    </div>
                    <div className="space-y-3">
                      <CheckCard
                        label="Dojah verification"
                        passed={ready || selected.kycStatus === "APPROVED"}
                      />
                      <CheckCard
                        label="Liveness"
                        passed={Boolean(record.selfieVerifiedAt) || selected.kycStatus === "APPROVED"}
                      />
                    </div>
                  </div>
                </div>
                <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#EDF3FB] text-[10px] uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="px-3 py-3">Field</th>
                        <th className="px-3 py-3">Submitted</th>
                        <th className="px-3 py-3">Verification result</th>
                      </tr>
                    </thead>
                    <tbody>
                      <Field
                        label="Full name"
                        value={selected.name}
                        passed={Boolean(record.tier1CompletedAt) || selected.kycStatus === "APPROVED"}
                      />
                      <Field
                        label="Date of birth"
                        value={selected.profile?.dateOfBirth ? formatDate(selected.profile.dateOfBirth) : "Not provided"}
                        passed={Boolean(record.tier1CompletedAt) || selected.kycStatus === "APPROVED"}
                      />
                      <Field
                        label="Phone"
                        value={mask(selected.phone)}
                        passed={Boolean(record.tier1CompletedAt) || selected.kycStatus === "APPROVED"}
                      />
                      <Field
                        label="Address"
                        value={
                          [selected.profile?.address, selected.profile?.city, selected.profile?.state]
                            .filter(Boolean)
                            .join(", ") || "Not provided"
                        }
                        passed={Boolean(record.tier2CompletedAt) || selected.kycStatus === "APPROVED"}
                      />
                    </tbody>
                  </table>
                </div>
                {record.rejectionReason && (
                  <div className="mt-4 rounded-xl bg-red-50 p-4 text-xs text-red-700">
                    Previous decision or request: {record.rejectionReason}
                  </div>
                )}
                {isSuperAdmin && (
                  <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-amber-900">
                          Superadmin controls
                        </h3>
                        <p className="mt-1 text-[11px] text-amber-800">
                          Manually approve without a liveness check, or grant staff access to this customer&apos;s documents.
                        </p>
                      </div>
{!ready && selected.kycStatus !== "APPROVED" && (
 <button
 onClick={() => setShowManualApproval((v) => !v)}
 className="h-10 rounded-xl border border-amber-500 px-4 text-xs font-bold text-amber-800"
 >
 {showManualApproval ? "Cancel override" : "Manually approve"}
 </button>
 )}
{Boolean(record?.tier2CompletedAt) && selected.kycTier !== "TIER_3" && selected.kycStatus !== "REJECTED" && (
<button
disabled={busy}
onClick={() => setShowTier3Override((v) => !v)}
className="h-10 rounded-xl bg-amber-700 px-4 text-xs font-bold text-white disabled:opacity-40"
>
 {showTier3Override ? "Cancel Tier 3 grant" : "Grant Tier 3"}
 </button>
 )}

                    </div>
{showManualApproval && (
 <div className="mt-3 space-y-2">
 <textarea
 value={manualReason}
 onChange={(e) => setManualReason(e.target.value)}
 rows={2}
 placeholder="Why is the liveness requirement being waived? (10 characters minimum)"
 className="w-full rounded-xl border border-amber-300 bg-white p-3 text-xs outline-none focus:border-amber-500"
 />
 <button
 disabled={busy || manualReason.trim().length < 10}
 onClick={() => void manualApprove()}
 className="h-10 rounded-xl bg-amber-700 px-4 text-xs font-bold text-white disabled:opacity-40"
 >
 Confirm manual approval
 </button>
 </div>
 )}
 {showTier3Override && (
 <div className="mt-3 space-y-2">
 <p className="text-[11px] text-amber-800">
 Tier 2 is complete, so this bypasses only the Dojah liveness step. The grant is recorded against your admin account.
 </p>
 <textarea
 value={tier3Reason}
 onChange={(e) => setTier3Reason(e.target.value)}
 rows={2}
 placeholder="Why is Tier 3 being granted without Dojah? (10 characters minimum)"
 className="w-full rounded-xl border border-amber-300 bg-white p-3 text-xs outline-none focus:border-amber-500"
 />
 <button
 disabled={busy || tier3Reason.trim().length < 10}
 onClick={() => void promoteTier3()}
 className="h-10 rounded-xl bg-amber-800 px-4 text-xs font-bold text-white disabled:opacity-40"
 >
 Confirm Tier 3 grant
 </button>
 </div>
 )}

                    <div className="mt-4 border-t border-amber-200 pt-4">
                      <h4 className="text-xs font-bold text-amber-900">Share documents with staff</h4>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <select
                          value={shareAdminId}
                          onChange={(e) => setShareAdminId(e.target.value)}
                          className="h-10 min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-3 text-xs"
                        >
                          <option value="">Select a staff administrator…</option>
                          {staff
                            .filter((s) => s.isActive && s.id !== profile?.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.firstName} {s.lastName} — {s.email} ({s.role.replaceAll("_", " ")})
                              </option>
                            ))}
                        </select>
                        <input
                          value={shareReason}
                          onChange={(e) => setShareReason(e.target.value)}
                          placeholder="Reason (optional)"
                          className="h-10 min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-3 text-xs"
                        />
                        <button
                          disabled={busy || !shareAdminId}
                          onClick={() => void shareDocuments()}
                          className="h-10 rounded-xl bg-amber-700 px-4 text-xs font-bold text-white disabled:opacity-40"
                        >
                          Grant access
                        </button>
                      </div>
                      {shares.length > 0 && (
                        <ul className="mt-3 space-y-2">
                          {shares.map((s) => (
                            <li
                              key={s.adminUserId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-[11px]"
                            >
                              <span>
                                <b>{s.adminName}</b> · {s.adminEmail} · {s.roleName}
                                <span className="block text-slate-500">
                                  {s.reason} · {formatDate(s.createdAt)}
                                </span>
                              </span>
                              <button
                                disabled={busy}
                                onClick={() => void revokeShare(s.adminUserId)}
                                className="font-bold text-red-600 disabled:opacity-40"
                              >
                                Revoke
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>
                )}
                <div className="mt-5 flex flex-col gap-3 border-t pt-5 xl:flex-row xl:items-center">
                  <select
                    value={documentType}
                    onChange={(e) => setDocumentType(e.target.value)}
                    className="h-11 rounded-xl border border-slate-200 px-3 text-xs"
                  >
                    <option value="PROOF_OF_ADDRESS">Proof of address</option>
                    <option value="NATIONAL_ID">National ID</option>
                    <option value="PASSPORT">Passport</option>
                    <option value="DRIVERS_LICENSE">Driver&apos;s licence</option>
                    <option value="VOTERS_CARD">Voter&apos;s card</option>
                    <option value="UTILITY_BILL">Utility bill</option>
                    <option value="CAC_CERTIFICATE">CAC certificate</option>
                  </select>
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    placeholder="Rejection reason or document instructions"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-blue-500"
                  />
                  <button
                    disabled={busy}
                    onClick={requestDocument}
                    className="h-11 rounded-xl border border-blue-600 px-4 text-sm font-bold text-blue-700 disabled:opacity-40"
                  >
                    Request document
                  </button>
                  <button
                    disabled={busy || reason.trim().length < 5}
                    onClick={() => review("REJECTED")}
                    className="h-11 rounded-xl bg-red-600 px-5 text-sm font-bold text-white disabled:opacity-40"
                  >
                    × &nbsp;Reject
                  </button>
                  <button
                    disabled={busy || !ready || selected.kycStatus === "APPROVED"}
                    onClick={() => review("APPROVED")}
                    className="h-11 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-40"
                  >
                    ✓ &nbsp;Approve
                  </button>
                </div>
                <p className="mt-3 text-[10px] text-slate-500">
                  A successful Dojah liveness check is sufficient for Tier 3. The Tier 2 proof of address is uploaded by the customer and appears above; additionally requested files appear here after upload.
                </p>
              </>
            ) : selected ? (
              <div className="py-16 text-center">
                <h2 className="font-bold">No KYC application</h2>
                <p className="mt-2 text-xs text-slate-500">
                  This customer has not started identity verification.
                </p>
                <Link href={`/users/${selected.id}`} className="mt-4 inline-block text-xs font-bold text-blue-700">
                  View customer profile →
                </Link>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-slate-500">
                Select a customer from the queue to review.
              </div>
            )}
          </article>
        </section>
      </main>
      {toast && (
        <div className="fixed bottom-5 right-5 z-[90] rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-xl">
          ✓ &nbsp;{toast}
        </div>
      )}
    </div>
  );
}

function Filter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 appearance-none rounded-xl border border-slate-200 bg-white pl-3 pr-9 text-xs font-semibold"
      >
        <option value="PENDING">Queue: Pending reviews</option>
        <option value="">Queue: All customers</option>
        <option value="APPROVED">Queue: Approved</option>
        <option value="REJECTED">Queue: Rejected</option>
        <option value="NOT_STARTED">Queue: Not started</option>
      </select>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
        viewBox="0 0 16 16"
        fill="none"
      >
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}
function CheckCard({ label, passed }: { label: string; passed: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${passed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
      <p className="text-[10px] text-slate-600">{label}</p>
      <p className="mt-1 text-lg font-extrabold">{passed ? "Pass" : "Pending"}</p>
    </div>
  );
}
function Field({ label, value, passed }: { label: string; value: string; passed: boolean }) {
  return (
    <tr className="border-t">
      <td className="px-3 py-3">{label}</td>
      <td className="px-3 py-3">{value}</td>
      <td className="px-3 py-3">
        <Badge value={passed ? "MATCH" : "PENDING"} />
      </td>
    </tr>
  );
}
function Badge({ value }: { value: string }) {
  const good = ["APPROVED", "MATCH"].includes(value);
  const bad = value === "REJECTED";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${
        good ? "bg-emerald-50 text-emerald-700" : bad ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700"
      }`}
    >
      ● &nbsp;{value.replaceAll("_", " ")}
    </span>
  );
}
function initials(v: string) {
  return (
    v
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join("")
      .toUpperCase() || "U"
  );
}
function mask(v: string) {
  return v ? `${v.slice(0, 4)} ••• ${v.slice(-4)}` : "Not provided";
}
function age(v: string) {
  const h = Math.max(0, Math.floor((Date.now() - new Date(v).getTime()) / 3600000));
  return h < 1 ? "Now" : `${h}h`;
}
