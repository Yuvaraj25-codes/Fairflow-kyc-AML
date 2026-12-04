import React from "react";
import { Network } from "lucide-react";
import type { NetworkGraphData } from "../types/fairflow";

interface NetworkGraphProps {
  graph: NetworkGraphData;
  selectedAlertId: string;
  onSelectAlert: (alertId: string) => void;
}

export const NetworkGraph: React.FC<NetworkGraphProps> = ({
  graph,
  selectedAlertId,
  onSelectAlert,
}) => {
  return (
    <section
      aria-label="Network View"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Network className="w-4 h-4 text-slate-700" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Network View — Account &amp; Device Link Analysis
            </h2>
            <p className="text-xs text-slate-500">
              Click any account node to inspect its alert. Clusters of 3 or more linked accounts
              are highlighted in red.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-slate-500 inline-block" />
            Shared device
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-slate-700 inline-block" />
            Direct transfer
          </span>
          <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
            <span className="w-3 h-3 rounded-full border-2 border-red-600 bg-red-50 inline-block" />
            Cluster (3+ accounts): {graph.redClusters.length} detected
          </span>
        </div>
      </div>

      <div className="p-4 overflow-x-auto bg-slate-50/40">
        <svg
          viewBox="0 0 960 360"
          role="img"
          aria-label="Interactive network graph of accounts linked by shared devices and direct transfers"
          className="w-full min-w-[740px] h-[360px]"
        >
          {graph.redClusters.map((cluster) => (
            <g key={cluster.clusterId}>
              <circle
                cx={cluster.centerX}
                cy={cluster.centerY}
                r={154}
                fill="#fef2f2"
                stroke="#fca5a5"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text
                x={cluster.centerX}
                y={22}
                textAnchor="middle"
                className="fill-red-700 text-[11px] font-semibold"
              >
                High-Risk Cluster ({cluster.members.length} linked accounts)
              </text>
            </g>
          ))}

          {graph.edges.map((edge) => {
            const src = graph.nodes.find((n) => n.alert.alertId === edge.source);
            const tgt = graph.nodes.find((n) => n.alert.alertId === edge.target);
            if (!src || !tgt) return null;

            const dx = tgt.x - src.x;
            const dy = tgt.y - src.y;
            const len = Math.hypot(dx, dy) || 1;
            const offset = edge.type === "transfer" ? 4 : -4;
            const nx = (-dy / len) * offset;
            const ny = (dx / len) * offset;

            return (
              <line
                key={edge.id}
                x1={src.x + nx}
                y1={src.y + ny}
                x2={tgt.x + nx}
                y2={tgt.y + ny}
                stroke={edge.inRedCluster ? "#dc2626" : "#64748b"}
                strokeWidth={edge.type === "transfer" ? 2.2 : 1.5}
                strokeDasharray={edge.type === "device" ? "5 4" : undefined}
                opacity={edge.inRedCluster ? 0.85 : 0.65}
              >
                <title>
                  {edge.type === "device"
                    ? `Shared device (${edge.label})`
                    : `Direct transfer (${edge.label})`}
                </title>
              </line>
            );
          })}

          {graph.nodes.map((node) => {
            const isSelected = node.alert.alertId === selectedAlertId;
            const fillColor = node.inRedCluster
              ? "#fee2e2"
              : node.alert.riskTier === "Medium"
                ? "#fef3c7"
                : "#ecfdf5";
            const strokeColor = isSelected
              ? "#1d4ed8"
              : node.inRedCluster
                ? "#dc2626"
                : node.alert.riskTier === "Medium"
                  ? "#d97706"
                  : "#16a34a";

            const shortName =
              node.alert.customerName.length > 16
                ? `${node.alert.customerName.slice(0, 15)}…`
                : node.alert.customerName;

            return (
              <g
                key={node.alert.alertId}
                transform={`translate(${node.x}, ${node.y})`}
                onClick={() => onSelectAlert(node.alert.alertId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectAlert(node.alert.alertId);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`Select alert ${node.alert.alertId}, ${node.alert.customerName}, risk score ${node.alert.riskScore}`}
                className="cursor-pointer focus:outline-none"
              >
                {isSelected && (
                  <circle
                    r={27}
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    opacity={0.35}
                  />
                )}
                <circle
                  r={21}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3 : 2}
                />
                <text
                  y={4}
                  textAnchor="middle"
                  className="fill-slate-900 font-mono text-[11px] font-bold pointer-events-none"
                >
                  {node.alert.riskScore}
                </text>
                <text
                  y={35}
                  textAnchor="middle"
                  className="fill-slate-800 font-mono text-[10px] font-semibold pointer-events-none"
                >
                  {node.alert.alertId}
                </text>
                <text
                  y={47}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] pointer-events-none"
                >
                  {shortName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
