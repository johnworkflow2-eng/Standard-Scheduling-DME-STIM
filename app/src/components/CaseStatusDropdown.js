import React from "react";
import { CASE_STATUSES } from "../constants/caseStatus";
import "./CaseStatusDropdown.css";

/**
 * CaseStatusDropdown - A dropdown component for case status selection
 * Supports real-time updates via onChange callback
 * 
 * @param {string} value - Current status value
 * @param {function} onChange - Callback when status changes (receives new status string)
 * @param {string} caseId - Case identifier for accessibility
 */
const CaseStatusDropdown = ({ value, onChange, caseId }) => {
  // Define status options in logical order
  const statusOptions = [
    CASE_STATUSES.UNTOUCHED,
    CASE_STATUSES.PENDING,
    CASE_STATUSES.IN_PROGRESS,
    CASE_STATUSES.SCHEDULED,
    CASE_STATUSES.CLOSED,
    CASE_STATUSES.ESCALATED,
    CASE_STATUSES.SEND_BACK,
  ];

  const handleChange = (e) => {
    onChange(e.target.value);
  };

  return (
    <select
      className="case-status-dropdown"
      value={value || CASE_STATUSES.UNTOUCHED}
      onChange={handleChange}
      aria-label={`Status for case ${caseId}`}
    >
      {statusOptions.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
};

export default CaseStatusDropdown;
