import React, { useEffect, useRef } from "react";
import { CheckCircle2, Download, Info, MessageSquare, RotateCcw, Send } from "lucide-react";
import {
  formatDateTime,
  formatShortDate,
  isSafeHttpUrl,
  sanitizeFormText,
} from "../config/jurisdictions";
import type {
  ExtractedIncidentReport,
  JurisdictionConfig,
  VictimChatMessage,
} from "../types/fairflow";

interface VictimAssistantViewProps {
  jurisdiction: JurisdictionConfig;
  messages: VictimChatMessage[];
  input: string;
  onInputChange: (val: string) => void;
  onSendMessage: (sanitizedText: string) => void;
  onResetChat: () => void;
  loading: boolean;
  error: string | null;
  billingUrl: string | null;
  detectedLanguage: string;
  reportComplete: boolean;
  incidentReport: ExtractedIncidentReport;
}

export const VictimAssistantView: React.FC<VictimAssistantViewProps> = ({
  jurisdiction,
  messages,
  input,
  onInputChange,
  onSendMessage,
  onResetChat,
  loading,
  error,
  billingUrl,
  detectedLanguage,
  reportComplete,
  incidentReport,
}) => {
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const intakeProgressItems = [
    { key: "whatHappened", label: "What happened", value: incidentReport.whatHappened },
    { key: "incidentDate", label: "Incident date", value: incidentReport.incidentDate },
    {
      key: "amount",
      label: "Amount & currency",
      value: incidentReport.amount
        ? `${incidentReport.amount} ${incidentReport.currency || jurisdiction.currencyCode}`
        : "",
    },
    { key: "paymentMethod", label: "Payment method", value: incidentReport.paymentMethod },
    {
      key: "credentialsShared",
      label: "Credentials shared",
      value: incidentReport.credentialsShared,
    },
  ];
  const collectedCount = intakeProgressItems.filter((item) => Boolean(item.value)).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeFormText(input, 2000);
    if (!cleaned || loading) return;
    onSendMessage(cleaned);
  };

  const handleDownloadReport = () => {
    const generatedAt = formatDateTime(new Date().toISOString(), jurisdiction);
    const lines = [
      "====================================================================",
      "FAIRFLOW — VICTIM INCIDENT DOCUMENTATION REPORT",
      "====================================================================",
      `Generated: ${generatedAt}`,
      `Selected Jurisdiction: ${jurisdiction.name} (${jurisdiction.code})`,
      `Detected Language: ${detectedLanguage || "Not specified"}`,
      "Notice: Demo uses synthetic data. Human analyst makes all final decisions.",
      "Privacy Reminder: Do not write passwords, PINs, OTPs, or full card numbers.",
      "",
      "--- INCIDENT DETAILS ---",
      `Safety Status: ${incidentReport.safetyConfirmed || "Not specified"}`,
      `What Happened: ${incidentReport.whatHappened || "Not specified"}`,
      `Date of Incident: ${incidentReport.incidentDate || "Not specified"}`,
      `Amount & Currency: ${incidentReport.amount || "Not specified"} ${incidentReport.currency || jurisdiction.currencyCode}`,
      `Payment Method: ${incidentReport.paymentMethod || "Not specified"}`,
      `Credentials Shared: ${incidentReport.credentialsShared || "Not specified"}`,
      "",
      "--- SUMMARY ---",
      incidentReport.summary || "See incident details above.",
      "",
      "--- IMMEDIATE ACTION CHECKLIST ---",
      "[ ] 1. Contact your bank or payment provider immediately to block or recall the payment.",
      `[ ] 2. File an official report with ${jurisdiction.victimPortalName}:`,
      `       Portal: ${jurisdiction.victimPortalUrl} (Verify before production use)`,
      `       Phone:  ${jurisdiction.victimPhone} (Verify before production use)`,
      "[ ] 3. Preserve all evidence: keep screenshots, chat logs, phone numbers, and transaction IDs.",
      "[ ] 4. Change passwords immediately on banking, email, and any reused accounts, and enable 2FA.",
      "====================================================================",
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fairflow-incident-report-${jurisdiction.code.toLowerCase()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section
        aria-label="How Victim Assistant works"
        className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-start gap-3"
      >
        <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="text-sm text-slate-600 leading-relaxed">
          <span className="font-semibold text-slate-900">How Victim Assistant works: </span>
          Powered by Gemini Pro, this calm intake assistant replies in your language and asks one
          question at a time to document what happened without ever asking for full card numbers,
          passwords, or OTPs. Once the core facts are collected, FairFlow compiles a downloadable
          incident report (.txt) paired with {jurisdiction.name}&apos;s official reporting portal
          and helpline.
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Multilingual Calm Chat UI */}
        <section
          aria-label="Victim Support Chat"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col h-[620px] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Victim Support Intake (Gemini Pro)
                </h2>
                <p className="text-xs text-slate-500">
                  Replies in your language · Asks one question at a time
                  {detectedLanguage ? ` · Detected: ${detectedLanguage}` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onResetChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              New chat
            </button>
          </div>

          <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            Safety notice: Never share full card numbers, bank account numbers, passwords, PINs, or
            one-time passcodes (OTPs).
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-900 border border-slate-200/80"
                  }`}
                >
                  {msg.text}
                </div>
                <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                  {formatShortDate(msg.timestamp, jurisdiction)}
                </span>
              </div>
            ))}

            {loading && (
              <div className="flex items-start">
                <div className="bg-slate-100 border border-slate-200/80 rounded-xl px-4 py-3 text-xs text-slate-600">
                  Drafting a calm response...
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                <p>{error}</p>
                {isSafeHttpUrl(billingUrl) && (
                  <a
                    href={billingUrl!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block font-semibold underline text-red-900 hover:text-blue-800"
                  >
                    Manage Gemini project billing in AI Studio
                  </a>
                )}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-4 border-t border-slate-200 bg-white flex items-center gap-2.5"
          >
            <label htmlFor="victim-chat-input" className="sr-only">
              Type your message in any language
            </label>
            <input
              id="victim-chat-input"
              type="text"
              maxLength={2000}
              value={input}
              onChange={(e) => onInputChange(e.target.value)}
              disabled={loading}
              placeholder="Reply in any language (e.g., English, Español, हिन्दी, Français)..."
              className="flex-1 h-11 px-3.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="h-11 px-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Send
            </button>
          </form>
        </section>

        {/* Right Column: Structured Incident Report & Action Checklist */}
        <div className="lg:col-span-5 space-y-6">
          <section
            aria-label="Structured Incident Report"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Structured Incident Report</h2>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                {collectedCount}/5 details collected
              </span>
            </div>

            <div className="p-5 space-y-4">
              {!reportComplete ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Answer the assistant&apos;s questions on the left. Once all 5 core items are
                    gathered, your structured incident report card and download button will unlock
                    automatically.
                  </p>
                  <dl className="divide-y divide-slate-100 border-t border-slate-100">
                    {intakeProgressItems.map((item) => (
                      <div
                        key={item.key}
                        className="py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <dt className="font-medium text-slate-600">{item.label}</dt>
                        <dd
                          className={`text-right ${
                            item.value ? "font-semibold text-slate-900" : "text-slate-400"
                          }`}
                        >
                          {item.value || "Pending"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Incident documentation complete and ready to download.</span>
                  </div>

                  {incidentReport.summary && (
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {incidentReport.summary}
                    </p>
                  )}

                  <dl className="divide-y divide-slate-100 border-y border-slate-200 text-xs sm:text-sm">
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">What happened</dt>
                      <dd className="text-right font-medium text-slate-900">
                        {incidentReport.whatHappened}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Date</dt>
                      <dd className="text-right font-mono tabular-nums font-medium text-slate-900">
                        {incidentReport.incidentDate}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Amount &amp; currency</dt>
                      <dd className="text-right font-mono tabular-nums font-semibold text-slate-900">
                        {incidentReport.amount}{" "}
                        {incidentReport.currency || jurisdiction.currencyCode}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Payment method</dt>
                      <dd className="text-right font-medium text-slate-900">
                        {incidentReport.paymentMethod}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-slate-500 shrink-0">Credentials shared</dt>
                      <dd className="text-right font-medium text-slate-900">
                        {incidentReport.credentialsShared}
                      </dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    onClick={handleDownloadReport}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download report (.txt)
                  </button>
                </div>
              )}
            </div>
          </section>

          <section
            aria-label="Immediate Action Checklist"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Action Checklist ({jurisdiction.name})
              </h2>
              <span className="text-xs text-slate-500">{jurisdiction.code}</span>
            </div>

            <ol className="p-5 space-y-3.5 text-sm text-slate-700 list-decimal pl-9">
              <li className="leading-relaxed">
                <span className="font-semibold text-slate-900">
                  Contact your bank immediately
                </span>{" "}
                using the official number on the back of your card to block or recall the payment
                and freeze compromised accounts.
              </li>
              <li className="leading-relaxed">
                <span className="font-semibold text-slate-900">
                  File with {jurisdiction.victimPortalName}:
                </span>
                <div className="mt-1.5 text-xs space-y-1 font-mono bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  <div className="break-all">
                    Portal:{" "}
                    {isSafeHttpUrl(jurisdiction.victimPortalUrl) ? (
                      <a
                        href={jurisdiction.victimPortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 underline hover:text-blue-900"
                      >
                        {jurisdiction.victimPortalUrl}
                      </a>
                    ) : (
                      <span>{jurisdiction.victimPortalUrl}</span>
                    )}
                  </div>
                  <div>Phone: {jurisdiction.victimPhone}</div>
                  <div className="font-sans text-[11px] text-slate-500 pt-0.5">
                    Verify official portal URL and phone number before production use.
                  </div>
                </div>
              </li>
              <li className="leading-relaxed">
                <span className="font-semibold text-slate-900">Preserve all evidence:</span> keep
                screenshots, messages, caller numbers, email headers, and transaction reference IDs.
              </li>
              <li className="leading-relaxed">
                <span className="font-semibold text-slate-900">
                  Change passwords immediately
                </span>{" "}
                on your banking, email, and any other accounts sharing credentials, and enable
                multi-factor authentication.
              </li>
            </ol>

            {!reportComplete && collectedCount > 0 && (
              <div className="px-5 pb-4">
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download partial draft (.txt)
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
