import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ExternalLink,
  MessageCircleQuestion,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { isSafeHttpUrl, sanitizeFormText } from "../config/jurisdictions";
import type { JurisdictionConfig, ScoredAlert } from "../types/fairflow";

interface HelpMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
}

interface HelpChatbotProps {
  jurisdiction: JurisdictionConfig;
  activeTab: "analyst" | "victim" | "library";
  selectedAlert?: ScoredAlert;
}

const WELCOME_MESSAGE =
  "Hi! I'm the FairFlow Help Assistant. Ask me anything about risk scoring rules, the selected alert, network clusters, jurisdiction filing thresholds, or how to use Victim Assistant.";

function createInitialMessages(): HelpMessage[] {
  return [
    {
      id: "help-welcome",
      role: "assistant",
      text: WELCOME_MESSAGE,
      timestamp: new Date().toISOString(),
    },
  ];
}

export const HelpChatbot: React.FC<HelpChatbotProps> = ({
  jurisdiction,
  activeTab,
  selectedAlert,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<HelpMessage[]>(() => createInitialMessages());
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [billingUrl, setBillingUrl] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Close widget on Escape key for clean keyboard accessibility
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Auto-scroll to latest message and focus input when opened
  useEffect(() => {
    if (!isOpen) return;
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  const quickPrompts = [
    "How are deterministic risk scores calculated?",
    activeTab === "analyst" && selectedAlert
      ? `Explain why ${selectedAlert.alertId} scored ${selectedAlert.riskScore}/100`
      : "How does the Victim Assistant work?",
    `What filing rules apply in ${jurisdiction.shortLabel}?`,
  ];

  const sendQuery = async (rawText: string) => {
    const cleaned = sanitizeFormText(rawText, 600);
    if (!cleaned || loading) return;

    const userMsg: HelpMessage = {
      id: `help-user-${Date.now()}`,
      role: "user",
      text: cleaned,
      timestamp: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    setError(null);
    setBillingUrl(null);

    try {
      const res = await fetch("/api/help-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, text: m.text })),
          jurisdiction: {
            code: jurisdiction.code,
            name: jurisdiction.name,
            reportName: jurisdiction.reportName,
            regulator: jurisdiction.regulator,
            currencyCode: jurisdiction.currencyCode,
            structuringThreshold: jurisdiction.structuringThreshold,
          },
          context: {
            activeTab,
            selectedAlertId: selectedAlert?.alertId ?? "",
            selectedCustomerName: selectedAlert?.customerName ?? "",
            selectedRiskScore: selectedAlert?.riskScore ?? null,
            selectedFiredRules: selectedAlert?.firedRules.map((r) => r.label) ?? [],
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data?.billingUrl) setBillingUrl(String(data.billingUrl));
        throw new Error(data?.error || "Unable to reach the Help Assistant right now.");
      }

      const assistantMsg: HelpMessage = {
        id: `help-asst-${Date.now()}`,
        role: "assistant",
        text:
          typeof data.reply === "string" && data.reply.trim().length > 0
            ? data.reply.trim()
            : "I couldn't generate an answer just now. Please try rephrasing your question.",
        timestamp: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Connection issue. Please try sending your question again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuery(input);
  };

  const handleReset = () => {
    setMessages(createInitialMessages());
    setInput("");
    setError(null);
    setBillingUrl(null);
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end">
      {isOpen && (
        <section
          aria-label="FairFlow Help and Q&A Chatbot"
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[390px] max-h-[min(560px,calc(100vh-6rem))] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                <MessageCircleQuestion className="w-4 h-4 text-blue-300" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold leading-tight truncate">
                  FairFlow Help &amp; Q&amp;A
                </h2>
                <p className="text-[11px] text-slate-300 truncate">
                  {jurisdiction.shortLabel} · {jurisdiction.reportName} ({jurisdiction.regulator})
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                title="Clear conversation"
                aria-label="Clear help conversation"
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close help chat"
                aria-label="Close help chat"
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Privacy & Synthetic Reminder */}
          <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-[11px] text-slate-600">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Do not share real passwords, OTPs, or card numbers.</span>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3 bg-white min-h-[220px]">
            {messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? "bg-slate-900 text-white rounded-br-sm"
                        : "bg-slate-100 text-slate-800 border border-slate-200/80 rounded-bl-sm"
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}

            {messages.length === 1 && !loading && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">Suggested questions</p>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendQuery(prompt)}
                      className="text-left text-xs text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-200 rounded-lg px-3 py-2 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-slate-100 border border-slate-200/80 rounded-xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">{error}</p>
                </div>
                {billingUrl && isSafeHttpUrl(billingUrl) && (
                  <a
                    href={billingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
                  >
                    Manage AI Studio billing
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2"
          >
            <label htmlFor="fairflow-help-input" className="sr-only">
              Ask FairFlow Help Assistant a question
            </label>
            <input
              ref={inputRef}
              id="fairflow-help-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={600}
              disabled={loading}
              placeholder="Ask a question about FairFlow..."
              className="flex-1 min-w-0 h-10 px-3 text-xs sm:text-sm text-slate-900 bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:bg-slate-100"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length === 0}
              aria-label="Send question"
              className="h-10 px-3.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      {/* Bottom-Right Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isOpen ? "Close FairFlow Help Assistant" : "Open FairFlow Help Assistant"}
        className="h-12 px-4 rounded-full bg-slate-900 text-white hover:bg-slate-800 shadow-lg border border-slate-700/80 flex items-center gap-2 text-sm font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Close Help</span>
          </>
        ) : (
          <>
            <MessageCircleQuestion className="w-5 h-5 text-blue-300" aria-hidden="true" />
            <span className="hidden sm:inline">Help &amp; Q&amp;A</span>
          </>
        )}
      </button>
    </div>
  );
};
