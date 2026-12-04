import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  FileText,
  Info,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import {
  JURISDICTIONS,
  formatCurrency,
  formatDateTime,
  formatShortDate,
  isSafeHttpUrl,
  sanitizeFormText,
} from "../config/jurisdictions";
import type {
  AiTriageResult,
  AuditLogEntry,
  JurisdictionConfig,
  NetworkGraphData,
  RecommendedAction,
  ScoredAlert,
} from "../types/fairflow";
import { NetworkGraph } from "./NetworkGraph";

interface AnalystTriageViewProps {
  jurisdiction: JurisdictionConfig;
  alerts: ScoredAlert[];
  selectedAlert: ScoredAlert | undefined;
  selectedAlertId: string;
  onSelectAlert: (alertId: string) => void;
  networkGraph: NetworkGraphData;
  currentTriage: AiTriageResult | undefined;
  triageLoading: boolean;
  triageError: string | null;
  triageBillingUrl: string | null;
  onRetryTriage: (alert: ScoredAlert) => void;
  auditLog: AuditLogEntry[];
  onRecordAudit: (alertId: string, decision: string, note: string) => void;
  onSaveCase: (alert: ScoredAlert, summary: string, note: string) => void;
  isCaseSaved: boolean;
}

function riskBadgeStyle(tier: "High" | "Medium" | "Low") {
  if (tier === "High") return "bg-red-50 text-red-700 border-red-200";
  if (tier === "Medium") return "bg-amber-50 text-amber-800 border-amber-200";
  return "bg-emerald-50 text-emerald-700 border-emerald-200";
}

function riskScoreColor(tier: "High" | "Medium" | "Low") {
  if (tier === "High") return "text-red-700";
  if (tier === "Medium") return "text-amber-700";
  return "text-emerald-700";
}

export const AnalystTriageView: React.FC<AnalystTriageViewProps> = ({
  jurisdiction,
  alerts,
  selectedAlert,
  selectedAlertId,
  onSelectAlert,
  networkGraph,
  currentTriage,
  triageLoading,
  triageError,
  triageBillingUrl,
  onRetryTriage,
  auditLog,
  onRecordAudit,
  onSaveCase,
  isCaseSaved,
}) => {
  const [riskFilter, setRiskFilter] = useState<"ALL" | "High" | "Medium" | "Low">("ALL");
  const [actionPanelMode, setActionPanelMode] = useState<"none" | "override" | "note">("none");
  const [overrideChoice, setOverrideChoice] = useState<RecommendedAction>(
    "Request more KYC documents"
  );
  const [analystNoteInput, setAnalystNoteInput] = useState<string>("");
  const [decisionBanner, setDecisionBanner] = useState<string | null>(null);

  const triageSectionRef = useRef<HTMLDivElement | null>(null);

  const filteredAlerts = useMemo(() => {
    if (riskFilter === "ALL") return alerts;
    return alerts.filter((a) => a.riskTier === riskFilter);
  }, [alerts, riskFilter]);

  const selectAlertAndResetUi = (alertId: string, scrollAlways = false) => {
    onSelectAlert(alertId);
    setActionPanelMode("none");
    setDecisionBanner(null);
    if (scrollAlways || (typeof window !== "undefined" && window.innerWidth < 1024)) {
      triageSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleApproveRecommendation = () => {
    if (!selectedAlert) return;
    const actionLabel = currentTriage?.recommendedAction ?? "Manual triage approval";
    onRecordAudit(
      selectedAlert.alertId,
      `Approved: ${actionLabel}`,
      "Analyst confirmed AI triage recommendation."
    );
    setDecisionBanner(`Logged "Approved: ${actionLabel}" for ${selectedAlert.alertId}.`);
    setActionPanelMode("none");
  };

  const handleConfirmOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlert) return;
    const cleanNote = sanitizeFormText(analystNoteInput, 500);
    onRecordAudit(
      selectedAlert.alertId,
      `Override: ${overrideChoice}`,
      cleanNote || "Analyst overrode automated recommendation."
    );
    setDecisionBanner(`Logged "Override: ${overrideChoice}" for ${selectedAlert.alertId}.`);
    setActionPanelMode("none");
    setAnalystNoteInput("");
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlert) return;
    const cleanNote = sanitizeFormText(analystNoteInput, 500);
    if (!cleanNote) return;
    onRecordAudit(selectedAlert.alertId, "Analyst note", cleanNote);
    setDecisionBanner(`Saved investigation note for ${selectedAlert.alertId}.`);
    setActionPanelMode("none");
    setAnalystNoteInput("");
  };

  const handleBookmarkCase = () => {
    if (!selectedAlert) return;
    const summaryText =
      currentTriage?.summary ||
      `${selectedAlert.customerName} scored ${selectedAlert.riskScore}/100 with ${selectedAlert.firedRules.length} triggered rule(s) in ${jurisdiction.name}.`;
    const cleanNote = sanitizeFormText(analystNoteInput, 500);
    onSaveCase(selectedAlert, summaryText, cleanNote);
    setDecisionBanner(`Saved ${selectedAlert.alertId} to the Saved Library.`);
  };

  return (
    <div className="space-y-6">
      {/* Compact "How it works" Info Card */}
      <section
        aria-label="How Analyst Triage works"
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-start gap-3"
      >
        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="text-sm text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">How Analyst Triage works: </span>
          12 deterministic synthetic alerts are scored transparently (0–100) using five AML and
          fraud rules tailored to the selected jurisdiction&apos;s threshold. Selecting an alert
          invokes Gemini 2.5 Flash for a structured summary and recommended action, kept separate
          from deterministic rule evidence, while human analysts approve, override, save dossiers,
          or record notes in the audit log.
        </div>
      </section>

      {/* Primary 2-Column Triage Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Sorted Alert Queue */}
        <section
          aria-label="Alert queue"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Alert Queue ({filteredAlerts.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Sorted by deterministic risk score</p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
              {(["ALL", "High", "Medium", "Low"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => {
                    setRiskFilter(tier);
                    const nextList =
                      tier === "ALL" ? alerts : alerts.filter((a) => a.riskTier === tier);
                    if (
                      nextList.length > 0 &&
                      !nextList.some((a) => a.alertId === selectedAlertId)
                    ) {
                      onSelectAlert(nextList[0].alertId);
                    }
                  }}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    riskFilter === tier
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tier === "ALL" ? "All" : tier}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[760px] overflow-y-auto">
            {filteredAlerts.map((alert) => {
              const isSelected = alert.alertId === selectedAlert?.alertId;
              return (
                <button
                  key={alert.alertId}
                  type="button"
                  onClick={() => selectAlertAndResetUi(alert.alertId, false)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                    isSelected ? "bg-blue-50/60" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">
                          {alert.alertId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{alert.customerType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{alert.city}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 truncate mt-1">
                        {alert.customerName}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold border rounded-md font-mono tabular-nums ${riskBadgeStyle(
                          alert.riskTier
                        )}`}
                      >
                        {alert.riskScore} · {alert.riskTier}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {alert.firedRules.length > 0 ? (
                      alert.firedRules.map((rule) => (
                        <span
                          key={rule.id}
                          className="inline-block px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 rounded-md"
                        >
                          {rule.shortChip}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No risk rules fired</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Column: Selected Alert Details */}
        {selectedAlert && (
          <div ref={triageSectionRef} className="lg:col-span-8 space-y-6">
            {/* Full Entity & Company Profile Summary Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">
                      {selectedAlert.alertId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{selectedAlert.customerType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedAlert.city}</span>
                    <span aria-hidden="true">·</span>
                    <span>KYC: {selectedAlert.kycRiskRating}</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                    {selectedAlert.customerName}
                  </h1>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleBookmarkCase}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isCaseSaved
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    {isCaseSaved ? "Saved in Library" : "Save Case"}
                  </button>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Rule Risk Score</div>
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums ${riskScoreColor(
                        selectedAlert.riskTier
                      )}`}
                    >
                      {selectedAlert.riskScore}
                      <span className="text-sm font-normal text-slate-400">/100</span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-semibold border rounded-md ${riskBadgeStyle(
                      selectedAlert.riskTier
                    )}`}
                  >
                    {selectedAlert.riskTier} Risk
                  </span>
                </div>
              </div>

              {/* Key Account & Company Metrics Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
                <div>
                  <div className="text-xs text-slate-500">Account Age</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {selectedAlert.accountAgeDays} days
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Opened {formatShortDate(selectedAlert.accountOpenedDate, jurisdiction)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Total Observed Volume</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatCurrency(selectedAlert.totalVolume, jurisdiction)}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    In {formatCurrency(selectedAlert.inboundTotal, jurisdiction)} · Out{" "}
                    {formatCurrency(selectedAlert.outboundTotal, jurisdiction)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Expected Monthly Baseline</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatCurrency(selectedAlert.expectedMonthlyVolume, jurisdiction)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {selectedAlert.transactions.length} transactions observed
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">KYC Verification</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {selectedAlert.kycRiskRating} Risk
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {selectedAlert.kycVerificationStatus}
                  </div>
                </div>
              </div>

              {/* Full Entity & Company Details Grid */}
              <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">
                    {selectedAlert.customerType === "small business"
                      ? "Company Sector"
                      : "Customer Profile"}
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAlert.industry}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    Onboarding: {selectedAlert.onboardingChannel}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500">Location &amp; Payment Rails</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {selectedAlert.city}, {jurisdiction.name}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Rails used: {selectedAlert.channelsUsed.join(", ")}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500">
                    Devices Observed ({selectedAlert.deviceIds.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {selectedAlert.deviceIds.map((devId) => {
                      const isShared = selectedAlert.sharedDeviceIds.includes(devId);
                      return (
                        <span
                          key={devId}
                          className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                            isShared
                              ? "bg-red-50 text-red-700 border-red-200 font-semibold"
                              : "bg-slate-50 text-slate-700 border-slate-200"
                          }`}
                        >
                          {devId}
                          {isShared ? " (shared)" : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {selectedAlert.linkedAlerts.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-700 mb-2">
                    Linked Entities ({selectedAlert.linkedAlerts.length}) — Click to inspect
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedAlert.linkedAlerts.map((link) => (
                      <button
                        key={link.alertId}
                        type="button"
                        onClick={() => selectAlertAndResetUi(link.alertId, true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-50 hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-200 hover:border-blue-300 rounded-md transition-colors cursor-pointer"
                      >
                        <span className="font-mono font-semibold">{link.alertId}</span>
                        <span>{link.customerName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{link.linkType}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* PANEL A: AI Triage Assessment (Gemini 2.5 Flash) */}
            <section
              aria-label="AI Triage Assessment"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    AI Triage Assessment (Gemini 2.5 Flash)
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span>Advisory only — separate from deterministic rules</span>
                  <button
                    type="button"
                    onClick={() => onRetryTriage(selectedAlert)}
                    disabled={triageLoading}
                    className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 font-medium cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${triageLoading ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {triageLoading && (
                  <div className="space-y-3" aria-busy="true">
                    <div className="h-4 bg-slate-200 rounded w-11/12 animate-pulse" />
                    <div className="h-4 bg-slate-200 rounded w-4/5 animate-pulse" />
                    <div className="pt-2 space-y-2">
                      <div className="h-3.5 bg-slate-100 rounded w-3/4 animate-pulse" />
                      <div className="h-3.5 bg-slate-100 rounded w-2/3 animate-pulse" />
                    </div>
                  </div>
                )}

                {!triageLoading && triageError && (
                  <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">AI summary temporarily unavailable</p>
                        <p className="text-xs text-amber-800 mt-0.5">{triageError}</p>
                        {isSafeHttpUrl(triageBillingUrl) && (
                          <a
                            href={triageBillingUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block mt-1.5 text-xs font-semibold text-amber-950 underline hover:text-blue-800"
                          >
                            Manage Gemini project billing in AI Studio
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRetryTriage(selectedAlert)}
                      className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 text-amber-900 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Retry Gemini Triage
                    </button>
                  </div>
                )}

                {!triageLoading && !triageError && currentTriage && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                      <div>
                        <div className="text-xs text-slate-500">Recommended Action</div>
                        <div className="text-base font-bold text-slate-900 mt-0.5">
                          {currentTriage.recommendedAction}
                          {currentTriage.recommendedAction === "Escalate to SAR/STR review" && (
                            <span className="ml-2 text-xs font-medium text-slate-500">
                              ({jurisdiction.reportName} to {jurisdiction.regulator})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Model Confidence</div>
                        <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                          {Math.round(currentTriage.confidence * 100)}%
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 mb-1">Summary</h3>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {currentTriage.summary}
                      </p>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 mb-2">
                        Evidence Cited by AI
                      </h3>
                      <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                        {currentTriage.reasons.map((reason, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* Human Analyst Decision Controls */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleApproveRecommendation}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      Approve recommendation
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActionPanelMode((prev) => (prev === "override" ? "none" : "override"))
                      }
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        actionPanelMode === "override"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                      Override
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActionPanelMode((prev) => (prev === "note" ? "none" : "note"))
                      }
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        actionPanelMode === "note"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <FileText className="w-4 h-4" aria-hidden="true" />
                      Add note
                    </button>
                  </div>

                  {decisionBanner && (
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>{decisionBanner}</span>
                    </div>
                  )}

                  {actionPanelMode === "override" && (
                    <form
                      onSubmit={handleConfirmOverride}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="override-action"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Analyst Override Decision
                          </label>
                          <select
                            id="override-action"
                            value={overrideChoice}
                            onChange={(e) =>
                              setOverrideChoice(e.target.value as RecommendedAction)
                            }
                            className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <option value="Escalate to SAR/STR review">
                              Escalate to SAR/STR review ({jurisdiction.reportName})
                            </option>
                            <option value="Request more KYC documents">
                              Request more KYC documents
                            </option>
                            <option value="Close as false positive">Close as false positive</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="override-reason"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Rationale (max 500 chars)
                          </label>
                          <input
                            id="override-reason"
                            type="text"
                            maxLength={500}
                            value={analystNoteInput}
                            onChange={(e) => setAnalystNoteInput(e.target.value)}
                            placeholder="Explain why you are overriding the model..."
                            className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanelMode("none")}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          Log Override
                        </button>
                      </div>
                    </form>
                  )}

                  {actionPanelMode === "note" && (
                    <form
                      onSubmit={handleSaveNote}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                    >
                      <label
                        htmlFor="analyst-note"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Analyst Investigation Note (max 500 chars)
                      </label>
                      <textarea
                        id="analyst-note"
                        rows={2}
                        maxLength={500}
                        value={analystNoteInput}
                        onChange={(e) => setAnalystNoteInput(e.target.value)}
                        placeholder="Document findings, outreach attempts, or supporting context..."
                        className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionPanelMode("none")}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!analystNoteInput.trim()}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
                        >
                          Save Note to Audit Log
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </section>

            {/* PANEL B: Deterministic Rule Explainability */}
            <section
              aria-label="Deterministic Rule Explainability"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Explainability — Deterministic Rule Breakdown
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600">
                  Total Score: {selectedAlert.riskScore}/100 (Non-LLM)
                </span>
              </div>

              <div className="divide-y divide-slate-200">
                {selectedAlert.rules.map((rule) => (
                  <div key={rule.id} className="p-4 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{rule.label}</span>
                        <span
                          className={`text-xs font-medium ${
                            rule.fired ? "text-red-700" : "text-slate-400"
                          }`}
                        >
                          {rule.fired ? "Triggered" : "Not triggered"}
                        </span>
                      </div>
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold ${
                          rule.fired ? "text-red-700" : "text-slate-400"
                        }`}
                      >
                        +{rule.points} / {rule.maxPoints} pts
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{rule.description}</p>
                    <ul className="mt-1 space-y-1 text-xs font-mono text-slate-700">
                      {rule.dataPoints.map((dp, i) => (
                        <li key={i} className="break-words">
                          • {dp}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* PANEL C: Transaction Ledger */}
            <section
              aria-label="Transaction ledger"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Transaction Activity ({selectedAlert.transactions.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Amounts &amp; dates formatted for {jurisdiction.locale}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">ID</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Dir</th>
                      <th className="py-2.5 px-4">Counterparty</th>
                      <th className="py-2.5 px-4">Channel</th>
                      <th className="py-2.5 px-4">Device</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedAlert.transactions.map((tx) => {
                      const nearThreshold =
                        tx.amount % jurisdiction.roundStep === 0 &&
                        tx.amount / jurisdiction.structuringThreshold >= 0.8 &&
                        tx.amount < jurisdiction.structuringThreshold;
                      return (
                        <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {tx.id}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatShortDate(tx.date, jurisdiction)}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                tx.direction === "in" ? "text-emerald-700" : "text-slate-700"
                              }`}
                            >
                              {tx.direction === "in" ? "IN" : "OUT"}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-slate-900">
                            <span className="font-medium">{tx.counterparty}</span>
                            {tx.counterpartyAlertId && (
                              <span className="ml-1.5 font-mono text-[11px] text-red-700">
                                ({tx.counterpartyAlertId})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                            {tx.channel}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {tx.deviceId}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              nearThreshold ? "text-amber-700" : "text-slate-900"
                            }`}
                          >
                            {tx.direction === "in" ? "+" : "-"}
                            {formatCurrency(tx.amount, jurisdiction)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Full-Width Interactive SVG Network View */}
      <NetworkGraph
        graph={networkGraph}
        selectedAlertId={selectedAlert?.alertId ?? ""}
        onSelectAlert={(id) => selectAlertAndResetUi(id, true)}
      />

      {/* Human Analyst Audit Log Table */}
      <section
        aria-label="Analyst Audit Log"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Human Analyst Audit Log ({auditLog.length})
            </h2>
            <p className="text-xs text-slate-500">
              Session-scoped audit trail kept in React memory (not persisted to localStorage)
            </p>
          </div>
        </div>

        {auditLog.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No analyst decisions recorded yet. Use{" "}
            <strong className="font-semibold text-slate-700">Approve recommendation</strong>,{" "}
            <strong className="font-semibold text-slate-700">Override</strong>, or{" "}
            <strong className="font-semibold text-slate-700">Add note</strong> on any alert to log a
            decision.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Alert ID</th>
                  <th className="py-2.5 px-4">Decision</th>
                  <th className="py-2.5 px-4">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLog.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTime(entry.timestamp, JURISDICTIONS[entry.jurisdictionCode])}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {entry.alertId}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {entry.decision}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{entry.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
