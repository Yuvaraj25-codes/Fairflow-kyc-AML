import React, { useEffect } from "react";
import { X } from "lucide-react";

export type LegalDocType = "privacy" | "terms";

interface LegalModalProps {
  docType: LegalDocType;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ docType, onClose }) => {
  const isPrivacy = docType === "privacy";

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="legal-modal-title" className="text-base font-bold text-slate-900">
            {isPrivacy ? "Privacy Policy (FairFlow Demo)" : "Terms of Service (FairFlow Demo)"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal notice"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm text-slate-700 leading-relaxed">
          {isPrivacy ? (
            <>
              <p>
                <strong>Synthetic Data Only:</strong> All alert profiles, customer names, device
                identifiers, and transaction histories displayed in FairFlow are deterministically
                generated synthetic records. No real personal banking data is stored or displayed.
              </p>
              <p>
                <strong>In-Memory Session Storage:</strong> FairFlow does not write session data,
                analyst audit logs, or victim chat transcripts to browser{" "}
                <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">
                  localStorage
                </code>{" "}
                or third-party tracking cookies. Refreshing the page clears all session state.
              </p>
              <p>
                <strong>AI Processing &amp; Credential Safety:</strong> When you select an alert or
                submit a Victim Assistant message, your request is sent through FairFlow&apos;s
                server-side API to Gemini solely to generate the triage summary or intake response.
                Never enter real passwords, PINs, OTPs, or full payment card numbers.
              </p>
              <p>
                <strong>Production Deployment Note:</strong> Before onboarding live customer data,
                replace this demo notice with your institution&apos;s legal Privacy Policy, Data
                Processing Addendum (DPA), and data-deletion contact channel.
              </p>
            </>
          ) : (
            <>
              <p>
                <strong>Human-in-the-Loop Requirement:</strong> FairFlow provides deterministic rule
                explanations and advisory AI triage summaries strictly to support human analysts.
                All escalation, SAR/STR filing, KYC outreach, and account closure decisions must be
                reviewed and approved by qualified compliance personnel.
              </p>
              <p>
                <strong>No Legal or Financial Advice:</strong> Victim Assistant guidance and
                downloadable incident reports are informational documentation aids. Always verify
                jurisdiction reporting portal URLs and official helpline numbers before production
                use.
              </p>
              <p>
                <strong>Acceptable Use:</strong> Do not submit real personally identifiable
                information (PII), live account credentials, or production customer records into
                this synthetic hackathon environment.
              </p>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
