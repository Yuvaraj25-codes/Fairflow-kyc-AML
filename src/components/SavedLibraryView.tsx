import React, { useMemo, useState } from "react";
import { Bookmark, Download, Edit3, Info, Trash2 } from "lucide-react";
import { JURISDICTIONS, formatDateTime, sanitizeFormText } from "../config/jurisdictions";
import type { SavedCaseItem } from "../types/fairflow";

interface SavedLibraryViewProps {
  savedCases: SavedCaseItem[];
  onUpdateCase: (
    id: string,
    updates: { status?: SavedCaseItem["status"]; analystNote?: string }
  ) => void;
  onDeleteCase: (id: string) => void;
  onInspectInTriage: (caseItem: SavedCaseItem) => void;
}

export const SavedLibraryView: React.FC<SavedLibraryViewProps> = ({
  savedCases,
  onUpdateCase,
  onDeleteCase,
  onInspectInTriage,
}) => {
  const [statusFilter, setStatusFilter] = useState<"ALL" | SavedCaseItem["status"]>("ALL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState<string>("");
  const [draftStatus, setDraftStatus] = useState<SavedCaseItem["status"]>("Escalated");

  const visibleCases = useMemo(() => {
    if (statusFilter === "ALL") return savedCases;
    return savedCases.filter((item) => item.status === statusFilter);
  }, [savedCases, statusFilter]);

  const startEdit = (item: SavedCaseItem) => {
    setEditingId(item.id);
    setDraftNote(item.analystNote);
    setDraftStatus(item.status);
  };

  const commitEdit = (id: string) => {
    onUpdateCase(id, {
      status: draftStatus,
      analystNote: sanitizeFormText(draftNote, 500),
    });
    setEditingId(null);
  };

  const exportCaseDossier = (item: SavedCaseItem) => {
    const j = JURISDICTIONS[item.jurisdictionCode];
    const lines = [
      "====================================================================",
      "FAIRFLOW — SAVED ANALYST CASE DOSSIER",
      "====================================================================",
      `Case ID: ${item.id}`,
      `Alert ID: ${item.alertId}`,
      `Entity: ${item.customerName}`,
      `Jurisdiction: ${j.name} (${j.reportName} / ${j.regulator})`,
      `Deterministic Score: ${item.riskScore}/100 (${item.riskTier} Risk)`,
      `Disposition Status: ${item.status}`,
      `Saved At: ${formatDateTime(item.savedAt, j)}`,
      `Triggered Rules: ${item.firedRuleChips.join(", ") || "None"}`,
      "",
      "--- CASE SUMMARY ---",
      item.summary,
      "",
      "--- ANALYST NOTE ---",
      item.analystNote || "No note recorded.",
      "",
      "Notice: Demo uses synthetic data. Human analyst makes all final decisions.",
      "====================================================================",
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fairflow-case-${item.alertId.toLowerCase()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section
        aria-label="How Saved Library works"
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-start gap-3"
      >
        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="text-sm text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">Saved Case Library: </span>
          Preloaded with 3 realistic synthetic case dossiers so you can immediately organize
          dispositions, edit analyst notes, jump back into full alert triage, or export case
          summaries (.txt). Sign in with Google to save your cases and audit trail across sessions.
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Saved Case Dossiers ({visibleCases.length})
              </h2>
              <p className="text-xs text-slate-500">
                Organize triaged alerts, edit disposition notes, and export plain-text dossiers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start sm:self-auto">
            {(["ALL", "Escalated", "KYC Requested", "Closed"] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === status
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {status === "ALL" ? "All" : status}
              </button>
            ))}
          </div>
        </div>

        {visibleCases.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No saved cases match this filter. Save an alert from Analyst Triage or switch filter to{" "}
            <strong className="font-semibold text-slate-700">All</strong>.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleCases.map((item) => {
              const j = JURISDICTIONS[item.jurisdictionCode];
              const isEditing = editingId === item.id;
              return (
                <article key={item.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">
                          {item.alertId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {j.name} ({j.reportName})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Score {item.riskScore}/100 ({item.riskTier})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Saved {formatDateTime(item.savedAt, j)}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">
                        {item.customerName}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                          item.status === "Escalated"
                            ? "bg-red-50 text-red-700 border-red-200"
                            : item.status === "KYC Requested"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {item.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectInTriage(item)}
                        className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Open in Triage
                      </button>
                      <button
                        type="button"
                        onClick={() => exportCaseDossier(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Export (.txt)
                      </button>
                      {item.status !== "Closed" ? (
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      ) : (
                        <span className="px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded-md">
                          Locked
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteCase(item.id)}
                        aria-label={`Remove ${item.alertId} from saved library`}
                        className="p-1.5 text-slate-500 hover:text-red-700 bg-white border border-slate-200 hover:border-red-200 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{item.summary}</p>

                  {item.firedRuleChips.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.firedRuleChips.map((chip) => (
                        <span
                          key={chip}
                          className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-md"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}

                  {isEditing ? (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label
                            htmlFor={`edit-status-${item.id}`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Disposition Status
                          </label>
                          <select
                            id={`edit-status-${item.id}`}
                            value={draftStatus}
                            onChange={(e) =>
                              setDraftStatus(e.target.value as SavedCaseItem["status"])
                            }
                            className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md"
                          >
                            <option value="Escalated">Escalated</option>
                            <option value="KYC Requested">KYC Requested</option>
                            <option value="Closed">Closed</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`edit-note-${item.id}`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Analyst Note (max 500 chars)
                          </label>
                          <input
                            id={`edit-note-${item.id}`}
                            type="text"
                            maxLength={500}
                            value={draftNote}
                            onChange={(e) => setDraftNote(e.target.value)}
                            className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => commitEdit(item.id)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                      <span className="font-semibold text-slate-800">Analyst note: </span>
                      {item.analystNote || "No note added yet."}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
