import { formatDateRange } from "../utils/timeUtils";
import LoadingSpinner from "./LoadingSpinner";
import "./CaseFilters.css";

const DATE_RANGE_OPTIONS = [
  { value: "all", label: "All Time" },
  { value: "today", label: "Today" },
  { value: "thisWeek", label: "This Week" },
  { value: "thisMonth", label: "This Month" },
  { value: "last7Days", label: "Last 7 Days" },
  { value: "last30Days", label: "Last 30 Days" },
];

/**
 * Reusable filters bar for case tables.
 * Renders a date-range selector, an optional agent-name dropdown, and an
 * optional export button — all in one aligned row.
 *
 * @param {Object}   props
 * @param {string}   props.dateRange           - Currently-selected date range key.
 * @param {Function} props.onDateRangeChange   - Called with the new range key.
 * @param {Array}    [props.agents]            - Agent users [{ name }]. When provided, renders agent dropdown.
 * @param {string}   [props.agentFilter]       - Currently-selected agent name, or "all".
 * @param {Function} [props.onAgentFilterChange] - Called with the new agent name / "all".
 * @param {Function} [props.onExport]          - When provided, renders an Export button.
 * @param {boolean}  [props.exportDisabled]    - Disables the Export button when true.
 * @param {boolean}  [props.exportLoading]     - Shows loading spinner over the page while exporting.
 */
function CaseFilters({
  dateRange,
  onDateRangeChange,
  agents,
  agentFilter,
  onAgentFilterChange,
  onExport,
  exportDisabled = false,
  exportLoading = false,
}) {
  const dateLabel = formatDateRange(dateRange);
  const showAgentFilter = agents !== undefined && onAgentFilterChange !== undefined;

  return (
    <div className="cf-filters">
      {/* ── Date range ── */}
      <div className="cf-filter-group">
        <label className="cf-filter-label" htmlFor="cf-date-range">
          Date Range:
        </label>
        <select
          id="cf-date-range"
          className="cf-filter-select"
          value={dateRange}
          onChange={(e) => onDateRangeChange(e.target.value)}
        >
          {DATE_RANGE_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {dateLabel && (
          <span className="cf-filter-date-display">{dateLabel}</span>
        )}
      </div>

      {/* ── Agent name (optional) ── */}
      {showAgentFilter && (
        <div className="cf-filter-group">
          <label className="cf-filter-label" htmlFor="cf-agent-filter">
            Agent:
          </label>
          <select
            id="cf-agent-filter"
            className="cf-filter-select"
            value={agentFilter}
            onChange={(e) => onAgentFilterChange(e.target.value)}
          >
            <option value="all">All Agents</option>
            {(agents ?? []).map(({ name }) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* ── Export button (optional) ── */}
      {onExport && (
        <div className="cf-filter-actions">
          <button
            className="tl-export-button"
            type="button"
            onClick={onExport}
            disabled={exportDisabled || exportLoading}
          >
            {exportLoading ? "Exporting..." : "📥 Export Excel"}
          </button>
        </div>
      )}
      {exportLoading && <LoadingSpinner />}
    </div>
  );
}

export default CaseFilters;
