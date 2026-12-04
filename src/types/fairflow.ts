export type JurisdictionCode = "US" | "UK" | "EU" | "SG" | "IN";

export interface JurisdictionConfig {
  code: JurisdictionCode;
  name: string;
  shortLabel: string;
  currencyCode: string;
  currencySymbol: string;
  locale: string;
  reportName: "SAR" | "STR";
  regulator: string;
  victimPortalName: string;
  victimPortalUrl: string;
  victimPhone: string;
  structuringThreshold: number;
  roundStep: number;
  paymentChannels: string[];
  cities: string[];
}

export type CustomerType = "individual" | "small business";
export type KycRiskRating = "Low" | "Medium" | "High";
export type RecommendedAction =
  | "Escalate to SAR/STR review"
  | "Request more KYC documents"
  | "Close as false positive";

export interface SyntheticTransaction {
  id: string;
  date: string; // ISO timestamp
  direction: "in" | "out";
  amount: number;
  counterparty: string;
  counterpartyAlertId?: string;
  channel: string;
  deviceId: string;
}

export interface RawAlert {
  alertId: string;
  customerName: string;
  customerType: CustomerType;
  city: string;
  accountAgeDays: number;
  kycRiskRating: KycRiskRating;
  deviceIds: string[];
  transactions: SyntheticTransaction[];
}

export interface RuleEvaluation {
  id:
    | "rapid_pass_through"
    | "shared_device"
    | "structuring"
    | "new_account_high_volume"
    | "high_kyc";
  label: string;
  shortChip: string;
  maxPoints: number;
  points: number;
  fired: boolean;
  description: string;
  dataPoints: string[];
}

export interface ScoredAlert extends RawAlert {
  riskScore: number;
  riskTier: "High" | "Medium" | "Low";
  totalVolume: number;
  inboundTotal: number;
  outboundTotal: number;
  industry: string;
  onboardingChannel: string;
  kycVerificationStatus: string;
  expectedMonthlyVolume: number;
  accountOpenedDate: string;
  channelsUsed: string[];
  sharedDeviceIds: string[];
  linkedAlerts: Array<{ alertId: string; customerName: string; linkType: string }>;
  rules: RuleEvaluation[];
  firedRules: RuleEvaluation[];
}

export interface AiTriageResult {
  summary: string;
  reasons: string[];
  recommendedAction: RecommendedAction;
  confidence: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  alertId: string;
  jurisdictionCode: JurisdictionCode;
  decision: string;
  note: string;
}

export interface SavedCaseItem {
  id: string;
  alertId: string;
  customerName: string;
  jurisdictionCode: JurisdictionCode;
  riskScore: number;
  riskTier: "High" | "Medium" | "Low";
  status: "Escalated" | "KYC Requested" | "Closed";
  savedAt: string;
  summary: string;
  firedRuleChips: string[];
  analystNote: string;
}

export interface VictimChatMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  timestamp: string;
}

export interface ExtractedIncidentReport {
  safetyConfirmed: string;
  whatHappened: string;
  incidentDate: string;
  amount: string;
  currency: string;
  paymentMethod: string;
  credentialsShared: string;
  summary: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: "device" | "transfer";
  label: string;
}

export interface NetworkGraphData {
  nodes: Array<{
    alert: ScoredAlert;
    x: number;
    y: number;
    clusterId: number;
    clusterSize: number;
    inRedCluster: boolean;
  }>;
  edges: Array<GraphEdge & { inRedCluster: boolean }>;
  redClusters: Array<{ clusterId: number; members: string[]; centerX: number; centerY: number }>;
}
