/**
 * ManualAddCaseRow
 *
 * Renders the last row of the Case Table on the Team Lead dashboard.
 * Three fields require manual input:
 *   - Case Number  (text input)
 *   - Priority     (dropdown: Standard | Urgent)
 *   - Remarks      (dropdown: empty | INTAKE)
 *
 * All other fields are computed automatically when the row is saved:
 *   Date / Month / Week     → current date (EST)
 *   Met/Not Met TAT         → "Not Met"
 *   Everything else         → blank (filled later when assigned to agent)
 *
 * When a case is assigned to an agent:
 *   Assigned Time           → current time (EST) at assignment
 *   Expected Time           → Assigned Time + 4h (Standard) or + 2h (Urgent)
 *   Time Fix EST            → same as Assigned Time
 *
 * Props:
 *   caseHeaders {string[]} - Current column headers from Firestore meta.
 *                            Empty array = no Excel uploaded yet → compact mode.
 *   caseCount   {number}   - Current number of cases (used as rowIndex for new doc).
 */

import { useState } from "react";
import { addManualCase } from "../api/casesAPI";
import { getCurrentDateEST } from "../utils/timeUtils";
import { HEADER_MAP, normalise } from "../utils/excelParser";
import { CASE_STATUSES } from "../constants/caseStatus";
import "./ManualAddCaseRow.css";

// Fallback headers used when no Excel has been uploaded yet.
// Must mirror the columns an Excel file would normally provide.
export const DEFAULT_CASE_HEADERS = [
  "Date",
  "Case Number",
  "Agent",
  "Assigned Time (9AM)EST",
  "Priority",
  "Month",
  "Week",
  "Time Fix EST",
  "EXCPECTED TIME (EST)",
  "TOUCHED (EST)",
  "Touched Time Fix (EST)",
  "Met/Not Met TAT",
  "Remarks",
];

// Fields auto-filled at case creation time — shown with an "Auto" badge in the add row.
const AUTO_FIELDS = new Set([
  "date",
  "month",
  "week",
  "status",
]);

/**
 * Build the _raw map for a manually added case so every header key has a value.
 * Assigned Time is left blank since no agent is assigned yet - it will be set when assigned.
 */
function buildManualCaseRaw(headers, caseNumber, priority, remarks, currentDate) {
  const raw = {};
  headers.forEach((header) => {
    if (!String(header ?? "").trim()) return; // skip blank/empty header keys — Firestore rejects them
    const field = HEADER_MAP[normalise(header)];
    switch (field) {
      case "id":             raw[header] = caseNumber;   break;
      case "priority":       raw[header] = priority;     break;
      case "date":           raw[header] = currentDate;  break;
      case "agent":          raw[header] = "";           break;
      case "assignedTime":   raw[header] = "";           break; // Blank until assigned
      case "timeFixEST":     raw[header] = "";           break; // Blank until assigned
      case "month":          raw[header] = currentDate;  break;
      case "week":           raw[header] = currentDate;  break;
      case "touchedTimeFix": raw[header] = "";           break; // Blank until assigned
      case "expectedTime":   raw[header] = "";           break; // Calculated when assigned
      case "touched":        raw[header] = "";           break;
      case "status":         raw[header] = "Not Met";    break;
      case "remarks":        raw[header] = remarks;      break;
      default:               raw[header] = "";           break; // Unknown cols
    }
  });
  return raw;
}

export default function ManualAddCaseRow({ caseHeaders, caseCount }) {
  const [caseNumber, setCaseNumber] = useState("");
  const [priority, setPriority] = useState("Standard");
  const [remarks, setRemarks] = useState("");
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    const trimmed = caseNumber.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    try {
      const currentDate = getCurrentDateEST();

      const needsHeaders = caseHeaders.length === 0;
      const headersToUse = needsHeaders ? DEFAULT_CASE_HEADERS : caseHeaders;

      const raw = buildManualCaseRaw(
        headersToUse, trimmed, priority, remarks, currentDate,
      );

      const caseObj = {
        id:             trimmed,
        date:           currentDate,
        agent:          "",
        assignedTime:   "",        // Blank until assigned to agent
        timeFixEST:     "",        // Blank until assigned to agent
        priority,
        month:          currentDate,
        week:           currentDate,
        touchedTimeFix: "",        // Blank until assigned to agent
        expectedTime:   "",        // Calculated when assigned to agent
        touched:        "",
        status:         "Not Met",
        caseStatus:     CASE_STATUSES.UNTOUCHED,
        timeSpent:      0,
        contacts:       {},
        providerName:   "",
        reason:         "",
        remarks,
        _raw:           raw,
      };

      await addManualCase(caseObj, headersToUse, caseCount, needsHeaders);

      // Reset form
      setCaseNumber("");
      setPriority("Standard");
      setRemarks("");
    } catch (err) {
      console.error("Failed to add manual case:", err);
      alert("Failed to add case. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleAdd();
  };

  const canSubmit = caseNumber.trim().length > 0 && !loading;

  // ── Compact mode (no headers yet) ──────────────────────────────────────────
  if (caseHeaders.length === 0) {
    return (
      <tr className="mar-row">
        <td colSpan={15}>
          <div className="mar-inline">
            <span className="mar-label">Add Case:</span>
            <input
              type="text"
              className="mar-input"
              value={caseNumber}
              onChange={(e) => setCaseNumber(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Case Number"
              aria-label="Case Number"
            />
            <select
              className="mar-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              aria-label="Priority"
            >
              <option value="Standard">Standard</option>
              <option value="Urgent">Urgent</option>
            </select>
            <select
              className="mar-select"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              aria-label="Remarks"
            >
              <option value="">—</option>
              <option value="INTAKE">INTAKE</option>
            </select>
            <button
              type="button"
              className="mar-btn"
              onClick={handleAdd}
              disabled={!canSubmit}
            >
              {loading ? "Adding…" : "+ Add"}
            </button>
          </div>
        </td>
      </tr>
    );
  }

  // ── Aligned mode (headers loaded — cells match table columns) ──────────────
  return (
    <tr className="mar-row">
      {/* First cell holds the Add button (replaces the checkbox column) */}
      <td className="mar-actions-cell">
        <button
          type="button"
          className="mar-btn"
          onClick={handleAdd}
          disabled={!canSubmit}
          title="Add case"
        >
          {loading ? "…" : "+ Add"}
        </button>
      </td>

      {/* One cell per header — editable for Case Number, Priority, and Remarks, auto for the rest */}
      {caseHeaders.map((header) => {
        const field = HEADER_MAP[normalise(header)];

        if (field === "id") {
          return (
            <td key={header}>
              <input
                type="text"
                className="mar-input"
                value={caseNumber}
                onChange={(e) => setCaseNumber(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Case Number"
                aria-label="Case Number"
              />
            </td>
          );
        }

        if (field === "priority") {
          return (
            <td key={header}>
              <select
                className="mar-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                aria-label="Priority"
              >
                <option value="Standard">Standard</option>
                <option value="Urgent">Urgent</option>
              </select>
            </td>
          );
        }

        if (field === "remarks") {
          return (
            <td key={header}>
              <select
                className="mar-select"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                aria-label="Remarks"
              >
                <option value="">—</option>
                <option value="INTAKE">INTAKE</option>
              </select>
            </td>
          );
        }

        return (
          <td key={header} className="mar-auto-cell">
            {AUTO_FIELDS.has(field)
              ? <span className="mar-auto-tag">Auto</span>
              : <span className="mar-empty">—</span>}
          </td>
        );
      })}

      {/* Extra appended columns: Status | Provider Name | Reason | Time Spent | Contacts */}
      <td className="mar-auto-cell"><span className="mar-auto-tag">Auto</span></td>
      <td className="mar-auto-cell"><span className="mar-empty">—</span></td>
      <td className="mar-auto-cell"><span className="mar-empty">—</span></td>
      <td className="mar-auto-cell"><span className="mar-empty">—</span></td>
      <td className="mar-auto-cell"><span className="mar-empty">—</span></td>
    </tr>
  );
}
