import React from "react";
import "./DashboardTeamLeadCharts.css";
import { CASE_STATUSES } from "../constants/caseStatus";

// Bar Chart Component for Agent Success Rate
export function AgentStatusSuccessRateChart({ data }) {
  // If no data, show empty state
  if (!data || data.length === 0) {
    return (
      <div className="column-chart-empty">
        <p style={{ fontStyle: "italic", color: "#999" }}>No Available Data</p>
      </div>
    );
  }

  // Status options matching CaseStatusDropdown order
  const statusOptions = [
    CASE_STATUSES.UNTOUCHED,
    CASE_STATUSES.PENDING,
    CASE_STATUSES.IN_PROGRESS,
    CASE_STATUSES.SCHEDULED,
    CASE_STATUSES.CLOSED,
    CASE_STATUSES.ESCALATED,
    CASE_STATUSES.SEND_BACK,
  ];
  
  // Calculate count for each status (using caseStatus field)
  const statusCounts = statusOptions.map(status => ({
    status,
    count: data.filter((item) => item.caseStatus === status).length
  }));

  const total = data.length;
  const scheduledCount = statusCounts.find(s => s.status === CASE_STATUSES.SCHEDULED)?.count || 0;
  
  // Calculate success rate (Scheduled cases / Total cases)
  const successRate = total > 0 ? ((scheduledCount / total) * 100).toFixed(1) : 0;

  // Find max count for scaling
  const maxCount = Math.max(...statusCounts.map(s => s.count), 1);

  // Define colors for each status (completed statuses are green, pending is amber)
  const statusColors = {
    [CASE_STATUSES.UNTOUCHED]: "#9ca3af",
    [CASE_STATUSES.PENDING]: "#f59e0b",
    [CASE_STATUSES.IN_PROGRESS]: "#3b82f6",
    [CASE_STATUSES.SCHEDULED]: "#10b981",
    [CASE_STATUSES.CLOSED]: "#10b981",
    [CASE_STATUSES.ESCALATED]: "#10b981",
    [CASE_STATUSES.SEND_BACK]: "#10b981",
  };

  // Chart dimensions - expanded to fill the tile
  const chartWidth = 800;
  const rowHeight = 45;
  const chartHeight = statusCounts.length * rowHeight + 90;
  const marginLeft = 130;
  const marginRight = 80;
  const marginTop = 50;
  const marginBottom = 40;
  const barHeight = 28;
  const maxBarWidth = chartWidth - marginLeft - marginRight;

  // Generate X-axis scale labels
  const xAxisSteps = 5;
  const xAxisLabels = [];
  for (let i = 0; i <= xAxisSteps; i++) {
    const value = Math.round((maxCount / xAxisSteps) * i);
    const x = marginLeft + (i / xAxisSteps) * maxBarWidth;
    xAxisLabels.push({ value, x });
  }

  return (
    <div className="column-chart-container">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="column-chart-svg"
        aria-label="Case status distribution bar chart"
      >
        {/* Vertical grid lines */}
        {xAxisLabels.slice(1).map((label, index) => (
          <line
            key={index}
            x1={label.x}
            y1={marginTop}
            x2={label.x}
            y2={chartHeight - marginBottom}
            stroke="#e5e7eb"
            strokeWidth="1"
            strokeDasharray="2,2"
            opacity="0.5"
          />
        ))}

        {/* Status Bars */}
        {statusCounts.map((item, index) => {
          const y = marginTop + index * rowHeight;
          const barWidth = (item.count / maxCount) * maxBarWidth;
          const percentage = ((item.count / total) * 100).toFixed(1);

          return (
            <g key={item.status} className="column-bar">
              {/* Status label (Y-axis) */}
              <text
                x={marginLeft - 10}
                y={y + barHeight / 2 + 1}
                textAnchor="end"
                dominantBaseline="middle"
                className="column-label"
                fill="#374151"
                fontSize="14"
                fontWeight="600"
              >
                {item.status}
              </text>

              {/* Bar */}
              <rect
                x={marginLeft}
                y={y}
                width={barWidth}
                height={barHeight}
                fill={statusColors[item.status]}
                className="column-bar-rect"
                rx="3"
              >
                <title>{item.status}: {item.count} cases ({percentage}%)</title>
              </rect>

              {/* Value label at the end of bar */}
              {item.count > 0 && (
                <text
                  x={marginLeft + barWidth + 10}
                  y={y + barHeight / 2 + 1}
                  textAnchor="start"
                  dominantBaseline="middle"
                  className="column-value"
                  fill="#374151"
                  fontWeight="600"
                  fontSize="14"
                >
                  {item.count}
                </text>
              )}
            </g>
          );
        })}

        {/* X-axis baseline */}
        <line
          x1={marginLeft}
          y1={chartHeight - marginBottom}
          x2={chartWidth - marginRight}
          y2={chartHeight - marginBottom}
          stroke="#d1d5db"
          strokeWidth="1.5"
        />
        
        {/* X-axis tick marks and labels */}
        {xAxisLabels.map((label, index) => (
          <g key={index}>
            {/* Tick mark */}
            <line
              x1={label.x}
              y1={chartHeight - marginBottom}
              x2={label.x}
              y2={chartHeight - marginBottom + 5}
              stroke="#9ca3af"
              strokeWidth="1"
            />
            {/* Label */}
            <text
              x={label.x}
              y={chartHeight - marginBottom + 18}
              textAnchor="middle"
              className="column-axis-label"
              fill="#6b7280"
              fontSize="14"
              fontWeight="400"
            >
              {label.value}
            </text>
          </g>
        ))}
      </svg>

      {/* Statistics */}
      <div className="column-chart-stats">
        {statusCounts.map((item) => {
          const percentage = ((item.count / total) * 100).toFixed(1);
          return (
            <div key={item.status} className="stat-item">
              <div className="stat-color" style={{ backgroundColor: statusColors[item.status] }} />
              <span className="stat-label">{item.status}</span>
              <span className="stat-value">{item.count} ({percentage}%)</span>
            </div>
          );
        })}
      </div>

      {/* Success Rate & Total Cases */}
      <div className="column-chart-total">
        <div className="total-section">
          <span className="total-label">Total Cases:</span>
          <span className="total-value">{total}</span>
        </div>
        <div className="success-rate-section">
          <span className="success-rate-label">Success Rate:</span>
          <span className="success-rate-value">{successRate}%</span>
        </div>
      </div>
    </div>
  );
}

/**
 * DashboardAgentChart
 * Displays the Success Rate column chart for the agent's assigned cases.
 * @param {{ data: Array }} props - data: the agent's cases (with .status field)
 */
function DashboardAgentChart({ data }) {
  return (
    <div className="tl-tiles">
      <section className="tl-tile">
        <div className="tl-tile-header">
          <h2 className="tl-tile-title">Success Rate</h2>
        </div>
        <AgentStatusSuccessRateChart data={data} />
      </section>
    </div>
  );
}

export default DashboardAgentChart;
