import type { JurisdictionCode, JurisdictionConfig } from "../types/fairflow";

// =============================================================================
// JURISDICTION CONFIGURATION
// Defines currency, locale formatting, suspicious activity report regime,
// official victim reporting portals/helplines, structuring thresholds, and
// local payment rails for US, UK, EU (SEPA), SG, and IN.
// Switching jurisdictions in the header dynamically regenerates synthetic
// alerts, re-evaluates thresholds, and updates all reporting guidance.
// =============================================================================
export const JURISDICTIONS: Record<JurisdictionCode, JurisdictionConfig> = {
  US: {
    code: "US",
    name: "United States",
    shortLabel: "US · USD",
    currencyCode: "USD",
    currencySymbol: "$",
    locale: "en-US",
    reportName: "SAR",
    regulator: "FinCEN",
    victimPortalName: "FBI Internet Crime Complaint Center (IC3)",
    victimPortalUrl: "https://www.ic3.gov", // Verify before production use
    victimPhone: "1-800-225-5324 (FBI)", // Verify before production use
    structuringThreshold: 10000,
    roundStep: 100,
    paymentChannels: ["ACH", "Fedwire", "Zelle", "RTP", "Debit Card"],
    cities: ["Austin", "Chicago", "Seattle", "Miami", "Denver", "Boston"],
  },
  UK: {
    code: "UK",
    name: "United Kingdom",
    shortLabel: "UK · GBP",
    currencyCode: "GBP",
    currencySymbol: "£",
    locale: "en-GB",
    reportName: "SAR",
    regulator: "NCA",
    victimPortalName: "Action Fraud (UK National Reporting Centre)",
    victimPortalUrl: "https://www.actionfraud.police.uk", // Verify before production use
    victimPhone: "0300 123 2040", // Verify before production use
    structuringThreshold: 10000,
    roundStep: 100,
    paymentChannels: ["Faster Payments", "CHAPS", "BACS", "Open Banking", "Debit Card"],
    cities: ["London", "Manchester", "Bristol", "Edinburgh", "Leeds", "Birmingham"],
  },
  EU: {
    code: "EU",
    name: "European Union (SEPA)",
    shortLabel: "EU (SEPA) · EUR",
    currencyCode: "EUR",
    currencySymbol: "€",
    locale: "de-DE",
    reportName: "STR",
    regulator: "national FIU",
    victimPortalName: "Europol National Cybercrime Reporting Directory",
    victimPortalUrl: "https://www.europol.europa.eu/report-a-crime/report-cybercrime-online", // Verify before production use
    victimPhone: "112 (EU Emergency) / National Police Desk", // Verify before production use
    structuringThreshold: 10000,
    roundStep: 100,
    paymentChannels: ["SEPA Instant", "SEPA Credit", "TARGET2", "Card Transfer", "Direct Debit"],
    cities: ["Frankfurt", "Amsterdam", "Dublin", "Madrid", "Lyon", "Milan"],
  },
  SG: {
    code: "SG",
    name: "Singapore",
    shortLabel: "SG · SGD",
    currencyCode: "SGD",
    currencySymbol: "S$",
    locale: "en-SG",
    reportName: "STR",
    regulator: "STRO",
    victimPortalName: "ScamShield & Singapore Police Force e-Services",
    victimPortalUrl: "https://www.scamshield.gov.sg", // Verify before production use
    victimPhone: "1799 (ScamShield Helpline)", // Verify before production use
    structuringThreshold: 20000,
    roundStep: 500,
    paymentChannels: ["FAST", "PayNow", "MEPS+", "GIRO", "Card Transfer"],
    cities: ["Central Region", "Tampines", "Jurong East", "Woodlands", "Punggol", "Bukit Merah"],
  },
  IN: {
    code: "IN",
    name: "India",
    shortLabel: "IN · INR",
    currencyCode: "INR",
    currencySymbol: "₹",
    locale: "en-IN",
    reportName: "STR",
    regulator: "FIU-IND",
    victimPortalName: "National Cyber Crime Reporting Portal",
    victimPortalUrl: "https://cybercrime.gov.in", // Verify before production use
    victimPhone: "1930 (National Cybercrime Helpline)", // Verify before production use
    structuringThreshold: 1000000,
    roundStep: 10000,
    paymentChannels: ["UPI", "IMPS", "NEFT", "RTGS", "RuPay Card"],
    cities: ["Bengaluru", "Mumbai", "Hyderabad", "Pune", "Chennai", "Gurugram"],
  },
};

export function formatCurrency(amount: number, jurisdiction: JurisdictionConfig): string {
  try {
    return new Intl.NumberFormat(jurisdiction.locale, {
      style: "currency",
      currency: jurisdiction.currencyCode,
      maximumFractionDigits: jurisdiction.currencyCode === "INR" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${jurisdiction.currencySymbol}${amount.toLocaleString()}`;
  }
}

export function formatDateTime(iso: string, jurisdiction: JurisdictionConfig): string {
  try {
    return new Intl.DateTimeFormat(jurisdiction.locale, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string, jurisdiction: JurisdictionConfig): string {
  try {
    return new Intl.DateTimeFormat(jurisdiction.locale, {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// Form sanitization helper: strips unsafe control characters and clamps max length
export function sanitizeFormText(input: string, maxLen = 1000): string {
  return input
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, maxLen);
}

// Safe URL validator to block javascript:, data:, or malformed URLs in dynamic <a href>
export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
