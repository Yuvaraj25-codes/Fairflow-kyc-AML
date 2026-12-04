import { formatCurrency, formatShortDate } from "../config/jurisdictions";
import type {
  CustomerType,
  GraphEdge,
  JurisdictionConfig,
  NetworkGraphData,
  RawAlert,
  RuleEvaluation,
  SavedCaseItem,
  ScoredAlert,
  SyntheticTransaction,
} from "../types/fairflow";

// =============================================================================
// DETERMINISTIC SEEDED PRNG & SYNTHETIC DATA GENERATOR
// Generates 12 fully fictional alerts per jurisdiction with 3 planted patterns:
//   1. Rapid pass-through on a brand-new account (Alert 1)
//   2. Multiple accounts sharing one device + transfer links forming a 4-node cluster (Alerts 1-4)
//   3. Round amounts structured just under the jurisdiction threshold (Alerts 2 & 5)
// Plus a benign 2-account shared-device pair (Alerts 6 & 7) to contrast with
// the 3+ account red cluster highlight in the Network View.
// =============================================================================
function createSeededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Strictly fictional individuals & small businesses (no real personal data or bank names)
export const FICTIONAL_CUSTOMERS: Array<{
  name: string;
  type: CustomerType;
  industry: string;
  onboardingChannel: string;
}> = [
  {
    name: "Kestrel Freight Logistics LLC",
    type: "small business",
    industry: "Cross-Border Freight & Logistics",
    onboardingChannel: "Online Self-Serve",
  },
  {
    name: "Mira Solanki",
    type: "individual",
    industry: "Independent Consultant",
    onboardingChannel: "Mobile App",
  },
  {
    name: "Northstar Digital Goods Co.",
    type: "small business",
    industry: "Digital Goods & Vouchers",
    onboardingChannel: "Online Self-Serve",
  },
  {
    name: "Devon Calderon",
    type: "individual",
    industry: "Consumer Account",
    onboardingChannel: "Mobile App",
  },
  {
    name: "Linden Export Trading Ltd",
    type: "small business",
    industry: "Wholesale Export Trading",
    onboardingChannel: "Partner Referral",
  },
  {
    name: "Tessa Lindholm",
    type: "individual",
    industry: "Consumer Account",
    onboardingChannel: "Mobile App",
  },
  {
    name: "Rohan Varma",
    type: "individual",
    industry: "Consumer Account",
    onboardingChannel: "Mobile App",
  },
  {
    name: "Alder Creek Bakery",
    type: "small business",
    industry: "Food & Retail Hospitality",
    onboardingChannel: "Branch Digital Desk",
  },
  {
    name: "Naomi Okafor",
    type: "individual",
    industry: "Freelance Design Services",
    onboardingChannel: "Mobile App",
  },
  {
    name: "Harborline Repair Studio",
    type: "small business",
    industry: "Equipment Repair Services",
    onboardingChannel: "Branch Digital Desk",
  },
  {
    name: "Caleb Novak",
    type: "individual",
    industry: "Consumer Account",
    onboardingChannel: "Online Self-Serve",
  },
  {
    name: "Sora Takahashi",
    type: "individual",
    industry: "Consumer Account",
    onboardingChannel: "Mobile App",
  },
];

const FICTIONAL_COUNTERPARTIES = [
  "Bluefin Wholesale Supply",
  "Cinder Cloud Hosting",
  "Vespera Advisory Group",
  "Oakhaven Property Mgmt",
  "Meridian Parcel Services",
  "Solis Retail Marketplace",
  "Kitework Design Collective",
  "Bramble Coffee Roasters",
  "Helios Travel Portal",
  "Cobalt Hardware Depot",
  "Pinnacle Freight Clearing",
  "Arbor Metro Utilities",
];

export function generateSyntheticAlerts(jurisdiction: JurisdictionConfig): RawAlert[] {
  const rng = createSeededRng(`FAIRFLOW-${jurisdiction.code}-2026`);
  const T = jurisdiction.structuringThreshold;
  const step = jurisdiction.roundStep;
  const channels = jurisdiction.paymentChannels;
  const cities = jurisdiction.cities;

  const pick = <TItem,>(arr: TItem[]): TItem => arr[Math.floor(rng() * arr.length)];
  const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
  const roundTo = (val: number, unit: number) => Math.max(unit, Math.round(val / unit) * unit);

  const baseTimestamp = new Date("2026-11-28T16:00:00Z").getTime();
  const isoMinusHours = (hoursAgo: number) =>
    new Date(baseTimestamp - Math.round(hoursAgo * 3600 * 1000)).toISOString();

  const alertIdFor = (idx: number) =>
    `FF-${jurisdiction.code}-${String(idx + 1).padStart(3, "0")}`;

  const CLUSTER_DEVICE = `DEV-${jurisdiction.code}-RING91`;
  const PAIR_DEVICE = `DEV-${jurisdiction.code}-FAM24`;

  const alerts: RawAlert[] = [];

  for (let i = 0; i < 12; i++) {
    const profile = FICTIONAL_CUSTOMERS[i];
    const alertId = alertIdFor(i);
    const ownDevice = `DEV-${jurisdiction.code}-${1040 + i * 37}`;
    const city = cities[i % cities.length];
    const txs: SyntheticTransaction[] = [];
    let txSeq = 1;

    const pushTx = (
      hoursAgo: number,
      direction: "in" | "out",
      amount: number,
      counterparty: string,
      channel: string,
      deviceId: string,
      counterpartyAlertId?: string
    ) => {
      txs.push({
        id: `TX-${jurisdiction.code}-${i + 1}-${String(txSeq++).padStart(2, "0")}`,
        date: isoMinusHours(hoursAgo),
        direction,
        amount: Number(amount.toFixed(jurisdiction.currencyCode === "INR" ? 0 : 2)),
        counterparty,
        counterpartyAlertId,
        channel,
        deviceId,
      });
    };

    const addRoutineTxs = (count: number, deviceId: string, scaleLow: number, scaleHigh: number) => {
      for (let k = 0; k < count; k++) {
        const hoursAgo = 48 + k * 29 + randInt(2, 16);
        const dir: "in" | "out" = rng() > 0.5 ? "in" : "out";
        const amt = roundTo(T * (scaleLow + rng() * (scaleHigh - scaleLow)), Math.max(10, step / 10));
        pushTx(hoursAgo, dir, amt, pick(FICTIONAL_COUNTERPARTIES), pick(channels), deviceId);
      }
    };

    if (i === 0) {
      const inboundAmount = roundTo(T * 1.8, step);
      const outLeg1 = roundTo(inboundAmount * 0.56, step);
      const outLeg2 = roundTo(inboundAmount * 0.38, step);
      pushTx(18, "in", inboundAmount, "Vespera Advisory Group", channels[1], CLUSTER_DEVICE);
      pushTx(
        14.5,
        "out",
        outLeg1,
        FICTIONAL_CUSTOMERS[1].name,
        channels[0],
        CLUSTER_DEVICE,
        alertIdFor(1)
      );
      pushTx(12.2, "out", outLeg2, "Pinnacle Freight Clearing", channels[1], CLUSTER_DEVICE);
      const inbound2 = roundTo(T * 1.2, step);
      pushTx(72, "in", inbound2, "Bluefin Wholesale Supply", channels[0], ownDevice);
      pushTx(65, "out", roundTo(inbound2 * 0.88, step), "Cinder Cloud Hosting", channels[1], CLUSTER_DEVICE);
      addRoutineTxs(4, ownDevice, 0.04, 0.14);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 11,
        kycRiskRating: "High",
        deviceIds: [ownDevice, CLUSTER_DEVICE],
        transactions: txs,
      });
    } else if (i === 1) {
      const s1 = roundTo(T * 0.96, step);
      const s2 = roundTo(T * 0.98, step);
      const s3 = roundTo(T * 0.94, step);
      pushTx(
        14.5,
        "in",
        roundTo(T * 1.8 * 0.56, step),
        FICTIONAL_CUSTOMERS[0].name,
        channels[0],
        CLUSTER_DEVICE,
        alertIdFor(0)
      );
      pushTx(46, "in", s1, "Solis Retail Marketplace", channels[0], CLUSTER_DEVICE);
      pushTx(82, "in", s2, "Meridian Parcel Services", channels[2], CLUSTER_DEVICE);
      pushTx(118, "out", s3, FICTIONAL_CUSTOMERS[2].name, channels[0], CLUSTER_DEVICE, alertIdFor(2));
      addRoutineTxs(5, ownDevice, 0.03, 0.12);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 24,
        kycRiskRating: "High",
        deviceIds: [ownDevice, CLUSTER_DEVICE],
        transactions: txs,
      });
    } else if (i === 2) {
      const inbound = roundTo(T * 0.94, step);
      pushTx(
        118,
        "in",
        inbound,
        FICTIONAL_CUSTOMERS[1].name,
        channels[0],
        CLUSTER_DEVICE,
        alertIdFor(1)
      );
      pushTx(
        111,
        "out",
        roundTo(inbound * 0.91, step),
        FICTIONAL_CUSTOMERS[3].name,
        channels[1],
        CLUSTER_DEVICE,
        alertIdFor(3)
      );
      addRoutineTxs(5, ownDevice, 0.05, 0.16);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 42,
        kycRiskRating: "High",
        deviceIds: [ownDevice, CLUSTER_DEVICE],
        transactions: txs,
      });
    } else if (i === 3) {
      pushTx(
        111,
        "in",
        roundTo(T * 0.94 * 0.91, step),
        FICTIONAL_CUSTOMERS[2].name,
        channels[1],
        CLUSTER_DEVICE,
        alertIdFor(2)
      );
      pushTx(146, "out", roundTo(T * 0.95, step), "Cobalt Hardware Depot", channels[0], CLUSTER_DEVICE);
      pushTx(190, "out", roundTo(T * 0.92, step), "Pinnacle Freight Clearing", channels[2], CLUSTER_DEVICE);
      addRoutineTxs(4, ownDevice, 0.03, 0.11);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 88,
        kycRiskRating: "Medium",
        deviceIds: [ownDevice, CLUSTER_DEVICE],
        transactions: txs,
      });
    } else if (i === 4) {
      pushTx(20, "in", roundTo(T * 0.97, step), "Bluefin Wholesale Supply", channels[0], ownDevice);
      pushTx(68, "in", roundTo(T * 0.95, step), "Vespera Advisory Group", channels[0], ownDevice);
      pushTx(116, "in", roundTo(T * 0.98, step), "Meridian Parcel Services", channels[2], ownDevice);
      pushTx(164, "out", roundTo(T * 0.93, step), "Cobalt Hardware Depot", channels[1], ownDevice);
      addRoutineTxs(4, ownDevice, 0.04, 0.13);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 21,
        kycRiskRating: "High",
        deviceIds: [ownDevice],
        transactions: txs,
      });
    } else if (i === 5) {
      pushTx(34, "out", roundTo(T * 0.35, step), FICTIONAL_CUSTOMERS[6].name, channels[2], PAIR_DEVICE, alertIdFor(6));
      addRoutineTxs(6, PAIR_DEVICE, 0.04, 0.18);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 190,
        kycRiskRating: "Medium",
        deviceIds: [ownDevice, PAIR_DEVICE],
        transactions: txs,
      });
    } else if (i === 6) {
      pushTx(34, "in", roundTo(T * 0.35, step), FICTIONAL_CUSTOMERS[5].name, channels[2], PAIR_DEVICE, alertIdFor(5));
      addRoutineTxs(5, ownDevice, 0.03, 0.14);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 265,
        kycRiskRating: "Low",
        deviceIds: [ownDevice, PAIR_DEVICE],
        transactions: txs,
      });
    } else if (i === 7) {
      const inAmt = roundTo(T * 0.85, step);
      pushTx(28, "in", inAmt, "Oakhaven Property Mgmt", channels[0], ownDevice);
      pushTx(19, "out", roundTo(inAmt * 0.82, step), "Bramble Coffee Roasters", channels[0], ownDevice);
      addRoutineTxs(7, ownDevice, 0.04, 0.18);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 412,
        kycRiskRating: "High",
        deviceIds: [ownDevice],
        transactions: txs,
      });
    } else if (i === 8) {
      pushTx(30, "in", roundTo(T * 0.72, step), "Solis Retail Marketplace", channels[0], ownDevice);
      pushTx(80, "in", roundTo(T * 0.68, step), "Kitework Design Collective", channels[2], ownDevice);
      pushTx(140, "out", roundTo(T * 0.55, step), "Arbor Metro Utilities", channels[3], ownDevice);
      addRoutineTxs(5, ownDevice, 0.03, 0.12);

      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 19,
        kycRiskRating: "Medium",
        deviceIds: [ownDevice],
        transactions: txs,
      });
    } else if (i === 9) {
      addRoutineTxs(9, ownDevice, 0.02, 0.14);
      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: 520,
        kycRiskRating: "High",
        deviceIds: [ownDevice],
        transactions: txs,
      });
    } else {
      addRoutineTxs(i === 10 ? 7 : 6, ownDevice, 0.015, 0.11);
      alerts.push({
        alertId,
        customerName: profile.name,
        customerType: profile.type,
        city,
        accountAgeDays: i === 10 ? 640 : 915,
        kycRiskRating: "Low",
        deviceIds: [ownDevice],
        transactions: txs,
      });
    }

    alerts[alerts.length - 1].transactions.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }

  return alerts;
}

// =============================================================================
// DETERMINISTIC RISK SCORING ENGINE (0 to 100)
// Rules evaluated transparently from raw account & transaction data:
//   1. Rapid Pass-Through (+30): Outbound transfer within 24h of inbound >= 70%
//   2. Shared Device (+25): Any deviceId appears on another account in the batch
//   3. Structuring (+25): 2+ round amounts between 80% and 99.9% of threshold
//   4. New Account High Volume (+15): Account age <= 30d & volume >= 1.5x threshold
//   5. High KYC Rating (+15): Customer KYC risk rating is High
// =============================================================================
export function evaluateAndScoreAlerts(
  rawAlerts: RawAlert[],
  jurisdiction: JurisdictionConfig
): ScoredAlert[] {
  const deviceToAlerts = new Map<string, string[]>();
  for (const alert of rawAlerts) {
    const uniqueDevices = new Set([
      ...alert.deviceIds,
      ...alert.transactions.map((t) => t.deviceId),
    ]);
    for (const dev of uniqueDevices) {
      const list = deviceToAlerts.get(dev) ?? [];
      list.push(alert.alertId);
      deviceToAlerts.set(dev, list);
    }
  }

  const T = jurisdiction.structuringThreshold;
  const step = jurisdiction.roundStep;

  const scored: ScoredAlert[] = rawAlerts.map((alert) => {
    const totalVolume = alert.transactions.reduce((acc, t) => acc + t.amount, 0);
    const rules: RuleEvaluation[] = [];

    // Rule 1: Rapid Pass-Through
    const inboundTxs = alert.transactions.filter((t) => t.direction === "in" && t.amount >= T * 0.3);
    const outboundTxs = alert.transactions.filter((t) => t.direction === "out");
    const rapidMatches: string[] = [];

    for (const inTx of inboundTxs) {
      const inTime = new Date(inTx.date).getTime();
      const matchingOuts = outboundTxs.filter((outTx) => {
        const diffHours = (new Date(outTx.date).getTime() - inTime) / (3600 * 1000);
        return diffHours >= 0 && diffHours <= 24;
      });
      const outSum = matchingOuts.reduce((sum, t) => sum + t.amount, 0);
      if (matchingOuts.length > 0 && outSum >= inTx.amount * 0.7) {
        const minHours = Math.min(
          ...matchingOuts.map((o) => (new Date(o.date).getTime() - inTime) / (3600 * 1000))
        );
        const pct = Math.round((outSum / inTx.amount) * 100);
        rapidMatches.push(
          `${inTx.id} IN ${formatCurrency(inTx.amount, jurisdiction)} -> ${matchingOuts
            .map((o) => o.id)
            .join(", ")} OUT ${formatCurrency(outSum, jurisdiction)} (${pct}% passed through in ${minHours.toFixed(1)}h)`
        );
      }
    }
    const rapidFired = rapidMatches.length > 0;
    rules.push({
      id: "rapid_pass_through",
      label: "Rapid Pass-Through (<24h)",
      shortChip: "Rapid pass-through",
      maxPoints: 30,
      points: rapidFired ? 30 : 0,
      fired: rapidFired,
      description:
        "Outbound funds >= 70% of an inbound transfer moved out within 24 hours of receipt.",
      dataPoints: rapidFired
        ? rapidMatches
        : ["No inbound-to-outbound pass-through pairs detected within 24 hours."],
    });

    // Rule 2: Shared Device
    const sharedEvidence: string[] = [];
    const alertDevices = new Set([
      ...alert.deviceIds,
      ...alert.transactions.map((t) => t.deviceId),
    ]);
    for (const dev of alertDevices) {
      const linked = (deviceToAlerts.get(dev) ?? []).filter((id) => id !== alert.alertId);
      if (linked.length > 0) {
        sharedEvidence.push(`Device ${dev} shared with ${linked.join(", ")}`);
      }
    }
    const sharedFired = sharedEvidence.length > 0;
    rules.push({
      id: "shared_device",
      label: "Shared Device Fingerprint",
      shortChip: "Shared device",
      maxPoints: 25,
      points: sharedFired ? 25 : 0,
      fired: sharedFired,
      description: "One or more registered device IDs appear across multiple customer accounts.",
      dataPoints: sharedFired
        ? sharedEvidence
        : [`Unique devices only (${Array.from(alertDevices).join(", ")}).`],
    });

    // Rule 3: Structuring
    const structuringTxs = alert.transactions.filter((t) => {
      const ratio = t.amount / T;
      const isRound = t.amount % step === 0;
      return isRound && ratio >= 0.8 && ratio < 1.0;
    });
    const structuringFired = structuringTxs.length >= 2;
    rules.push({
      id: "structuring",
      label: "Threshold Structuring",
      shortChip: "Structuring",
      maxPoints: 25,
      points: structuringFired ? 25 : 0,
      fired: structuringFired,
      description: `2+ round-amount transactions between 80% and 99.9% of the ${formatCurrency(T, jurisdiction)} ${jurisdiction.code} threshold.`,
      dataPoints: structuringFired
        ? structuringTxs.map(
            (t) =>
              `${t.id} on ${formatShortDate(t.date, jurisdiction)}: ${formatCurrency(
                t.amount,
                jurisdiction
              )} (${Math.round((t.amount / T) * 100)}% of threshold via ${t.channel})`
          )
        : [
            `Found ${structuringTxs.length} transaction(s) just below ${formatCurrency(
              T,
              jurisdiction
            )} (threshold requires 2+).`,
          ],
    });

    // Rule 4: New Account High Volume
    const highVolThreshold = T * 1.5;
    const newHighVolFired = alert.accountAgeDays <= 30 && totalVolume >= highVolThreshold;
    rules.push({
      id: "new_account_high_volume",
      label: "New Account High Volume",
      shortChip: "New acct · High vol",
      maxPoints: 15,
      points: newHighVolFired ? 15 : 0,
      fired: newHighVolFired,
      description: `Account age <= 30 days with cumulative volume >= ${formatCurrency(
        highVolThreshold,
        jurisdiction
      )} (1.5x threshold).`,
      dataPoints: [
        `Account age: ${alert.accountAgeDays} days (limit <= 30 days).`,
        `Total observed volume: ${formatCurrency(totalVolume, jurisdiction)} across ${
          alert.transactions.length
        } transactions.`,
      ],
    });

    // Rule 5: High KYC Rating
    const highKycFired = alert.kycRiskRating === "High";
    rules.push({
      id: "high_kyc",
      label: "High KYC Risk Rating",
      shortChip: "High KYC",
      maxPoints: 15,
      points: highKycFired ? 15 : 0,
      fired: highKycFired,
      description: "Customer onboarding profile carries an elevated High KYC risk rating.",
      dataPoints: [
        `KYC rating: ${alert.kycRiskRating} (${alert.customerType} based in ${alert.city}).`,
      ],
    });

    const rawScore = rules.reduce((sum, r) => sum + r.points, 0);
    const riskScore = Math.min(100, rawScore);
    const riskTier: "High" | "Medium" | "Low" =
      riskScore >= 70 ? "High" : riskScore >= 40 ? "Medium" : "Low";

    const inboundTotal = alert.transactions
      .filter((t) => t.direction === "in")
      .reduce((sum, t) => sum + t.amount, 0);
    const outboundTotal = alert.transactions
      .filter((t) => t.direction === "out")
      .reduce((sum, t) => sum + t.amount, 0);

    const profileMeta = FICTIONAL_CUSTOMERS.find((c) => c.name === alert.customerName);
    const baseTimestamp = new Date("2026-11-28T16:00:00Z").getTime();
    const accountOpenedDate = new Date(
      baseTimestamp - alert.accountAgeDays * 24 * 3600 * 1000
    ).toISOString();

    const kycVerificationStatus =
      alert.kycRiskRating === "High"
        ? "Enhanced Due Diligence Required"
        : alert.kycRiskRating === "Medium"
          ? "Standard KYC · Periodic Review"
          : "Standard KYC Verified";

    const expectedMonthlyVolume =
      alert.customerType === "small business" ? T * 1.4 : T * 0.55;

    const channelsUsed = Array.from(new Set(alert.transactions.map((t) => t.channel)));

    const sharedDeviceIds = Array.from(alertDevices).filter(
      (dev) => (deviceToAlerts.get(dev)?.length ?? 0) > 1
    );

    const linkedMap = new Map<string, { alertId: string; customerName: string; linkType: string }>();
    for (const dev of sharedDeviceIds) {
      for (const otherId of deviceToAlerts.get(dev) ?? []) {
        if (otherId !== alert.alertId) {
          const other = rawAlerts.find((r) => r.alertId === otherId);
          if (other) {
            linkedMap.set(otherId, {
              alertId: otherId,
              customerName: other.customerName,
              linkType: `Shared device (${dev})`,
            });
          }
        }
      }
    }
    for (const tx of alert.transactions) {
      if (tx.counterpartyAlertId && tx.counterpartyAlertId !== alert.alertId) {
        const other = rawAlerts.find((r) => r.alertId === tx.counterpartyAlertId);
        if (other) {
          const existing = linkedMap.get(other.alertId);
          linkedMap.set(other.alertId, {
            alertId: other.alertId,
            customerName: other.customerName,
            linkType: existing
              ? `${existing.linkType} + Direct transfer`
              : `Direct transfer (${tx.channel})`,
          });
        }
      }
    }

    return {
      ...alert,
      riskScore,
      riskTier,
      totalVolume,
      inboundTotal,
      outboundTotal,
      industry: profileMeta?.industry ?? "General Banking",
      onboardingChannel: profileMeta?.onboardingChannel ?? "Online Self-Serve",
      kycVerificationStatus,
      expectedMonthlyVolume,
      accountOpenedDate,
      channelsUsed,
      sharedDeviceIds,
      linkedAlerts: Array.from(linkedMap.values()),
      rules,
      firedRules: rules.filter((r) => r.fired),
    };
  });

  scored.sort((a, b) => b.riskScore - a.riskScore || a.alertId.localeCompare(b.alertId));
  return scored;
}

// =============================================================================
// NETWORK GRAPH TOPOLOGY BUILDER
// Extracts edges (shared devices & direct transfers) and highlights connected
// components of 3 or more accounts in red.
// =============================================================================
export function buildNetworkGraph(alerts: ScoredAlert[]): NetworkGraphData {
  const edgeMap = new Map<string, GraphEdge>();

  const deviceMap = new Map<string, string[]>();
  for (const a of alerts) {
    for (const dev of a.deviceIds) {
      const list = deviceMap.get(dev) ?? [];
      list.push(a.alertId);
      deviceMap.set(dev, list);
    }
  }
  for (const [dev, ids] of deviceMap.entries()) {
    if (ids.length < 2) continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [u, v] = [ids[i], ids[j]].sort();
        const key = `device:${u}:${v}`;
        if (!edgeMap.has(key)) {
          edgeMap.set(key, {
            id: key,
            source: u,
            target: v,
            type: "device",
            label: dev,
          });
        }
      }
    }
  }

  const alertIdSet = new Set(alerts.map((a) => a.alertId));
  for (const a of alerts) {
    for (const tx of a.transactions) {
      if (tx.counterpartyAlertId && alertIdSet.has(tx.counterpartyAlertId)) {
        const [u, v] = [a.alertId, tx.counterpartyAlertId].sort();
        const key = `transfer:${u}:${v}`;
        if (!edgeMap.has(key)) {
          edgeMap.set(key, {
            id: key,
            source: u,
            target: v,
            type: "transfer",
            label: tx.channel,
          });
        }
      }
    }
  }

  const allEdges = Array.from(edgeMap.values());

  const adj = new Map<string, Set<string>>();
  for (const a of alerts) adj.set(a.alertId, new Set());
  for (const e of allEdges) {
    adj.get(e.source)?.add(e.target);
    adj.get(e.target)?.add(e.source);
  }

  const visited = new Set<string>();
  const nodeCluster = new Map<string, { clusterId: number; size: number }>();
  const components: string[][] = [];

  for (const a of alerts) {
    if (visited.has(a.alertId)) continue;
    const queue = [a.alertId];
    const comp: string[] = [];
    visited.add(a.alertId);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    const clusterId = components.length;
    components.push(comp);
    for (const id of comp) {
      nodeCluster.set(id, { clusterId, size: comp.length });
    }
  }

  const positions = new Map<string, { x: number; y: number }>();
  const redClusters: Array<{
    clusterId: number;
    members: string[];
    centerX: number;
    centerY: number;
  }> = [];

  const largeComponents = components
    .map((members, idx) => ({ members, clusterId: idx }))
    .filter((c) => c.members.length >= 3);
  const pairComponents = components
    .map((members, idx) => ({ members, clusterId: idx }))
    .filter((c) => c.members.length === 2);
  const singleComponents = components
    .map((members, idx) => ({ members, clusterId: idx }))
    .filter((c) => c.members.length === 1);

  largeComponents.forEach((comp, cIdx) => {
    const cx = 215 + cIdx * 240;
    const cy = 180;
    const radius = 98;
    comp.members.forEach((id, mIdx) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * mIdx) / comp.members.length;
      positions.set(id, {
        x: Math.round(cx + radius * Math.cos(angle)),
        y: Math.round(cy + radius * Math.sin(angle)),
      });
    });
    redClusters.push({
      clusterId: comp.clusterId,
      members: comp.members,
      centerX: cx,
      centerY: cy,
    });
  });

  pairComponents.forEach((comp, pIdx) => {
    const y = 92 + pIdx * 110;
    positions.set(comp.members[0], { x: 475, y });
    positions.set(comp.members[1], { x: 645, y });
  });

  singleComponents.forEach((comp, sIdx) => {
    const col = sIdx % 3;
    const row = Math.floor(sIdx / 3);
    positions.set(comp.members[0], {
      x: 475 + col * 180,
      y: 205 + row * 95,
    });
  });

  const nodes = alerts.map((alert) => {
    const info = nodeCluster.get(alert.alertId) ?? { clusterId: -1, size: 1 };
    const pos = positions.get(alert.alertId) ?? { x: 100, y: 100 };
    return {
      alert,
      x: pos.x,
      y: pos.y,
      clusterId: info.clusterId,
      clusterSize: info.size,
      inRedCluster: info.size >= 3,
    };
  });

  const edges = allEdges.map((edge) => {
    const srcInfo = nodeCluster.get(edge.source);
    return {
      ...edge,
      inRedCluster: (srcInfo?.size ?? 1) >= 3,
    };
  });

  return { nodes, edges, redClusters };
}

// Preload 3 realistic synthetic saved case dossiers so the Saved Library screen
// is immediately populated, editable, and testable on first launch.
export function createPreloadedSavedCases(): SavedCaseItem[] {
  return [
    {
      id: "CASE-PRE-001",
      alertId: "FF-US-001",
      customerName: "Kestrel Freight Logistics LLC",
      jurisdictionCode: "US",
      riskScore: 85,
      riskTier: "High",
      status: "Escalated",
      savedAt: "2026-11-28T15:10:00Z",
      summary:
        "11-day-old freight account passed 94% of an inbound wire outbound within 3.5 hours while sharing DEV-US-RING91 across a 4-account cluster.",
      firedRuleChips: ["Rapid pass-through", "Shared device", "New acct · High vol", "High KYC"],
      analystNote: "Escalated for FinCEN SAR drafting; linked entities FF-US-002 to FF-US-004 bundled.",
    },
    {
      id: "CASE-PRE-002",
      alertId: "FF-US-005",
      customerName: "Linden Export Trading Ltd",
      jurisdictionCode: "US",
      riskScore: 55,
      riskTier: "Medium",
      status: "KYC Requested",
      savedAt: "2026-11-28T14:25:00Z",
      summary:
        "Four round-figure transfers between 93% and 98% of the $10,000 threshold observed on a 21-day-old export business account.",
      firedRuleChips: ["Structuring", "New acct · High vol", "High KYC"],
      analystNote: "Requested commercial invoices and source-of-funds attestation before disposition.",
    },
    {
      id: "CASE-PRE-003",
      alertId: "FF-US-006",
      customerName: "Tessa Lindholm",
      jurisdictionCode: "US",
      riskScore: 25,
      riskTier: "Low",
      status: "Closed",
      savedAt: "2026-11-28T13:40:00Z",
      summary:
        "Established 190-day consumer account sharing a household device with a single linked account (FF-US-007) and routine spending amounts.",
      firedRuleChips: ["Shared device"],
      analystNote: "Verified household shared tablet; no structuring or rapid pass-through indicators.",
    },
  ];
}
