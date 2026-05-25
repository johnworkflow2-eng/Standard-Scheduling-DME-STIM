/**
 * Case Status Constants
 * Centralized definitions for case statuses used throughout the application
 */

// All available case statuses
export const CASE_STATUSES = {
  UNTOUCHED: "Untouched",
  PENDING: "Pending",
  SCHEDULED: "Scheduled",
  CLOSED: "Closed",
  ESCALATED: "Escalated",
  SEND_BACK: "Send Back",
  IN_PROGRESS: "In Progress",
};

// Statuses that are considered "completed" (cases should not be actively worked on)
export const COMPLETED_STATUSES = [
  CASE_STATUSES.SCHEDULED,
  CASE_STATUSES.CLOSED,
  CASE_STATUSES.ESCALATED,
  CASE_STATUSES.SEND_BACK,
];

// Helper function to check if a status is completed
export const isCompletedStatus = (status) => {
  return COMPLETED_STATUSES.includes(status);
};

// Helper function to check if a case can be worked on (for time logger)
export const canWorkOnCase = (caseStatus) => {
  return !isCompletedStatus(caseStatus);
};

/**
 * Helper function to determine if a table row should have green styling
 * Returns true if:
 * - The case TAT status is "Met" OR
 * - The case status is one of the completed statuses (Scheduled, Closed, Escalated, Send Back) OR
 * - The case status is "In Progress" OR
 * - The case status is "Pending"
 * @param {string} tatStatus - The TAT status (Met/Not Met)
 * @param {string} caseStatus - The current case status
 * @returns {boolean} - Whether the row should be styled as green
 */
export const shouldRowBeGreen = (tatStatus, caseStatus) => {
  return tatStatus === "Met" || isCompletedStatus(caseStatus) || caseStatus === CASE_STATUSES.IN_PROGRESS || caseStatus === CASE_STATUSES.PENDING;
};

/**
 * Helper function to determine the display value for the TAT status column
 * Returns "Met" if the case status is one of the completed statuses (Scheduled, Closed, Escalated, Send Back)
 * or if the case status is "In Progress" or "Pending"
 * Otherwise returns the original TAT status value from the Excel file
 * @param {string} tatStatus - The TAT status from Excel (Met/Not Met)
 * @param {string} caseStatus - The current case status
 * @returns {string} - The display value for the TAT status column
 */
export const getTATDisplayValue = (tatStatus, caseStatus) => {
  return isCompletedStatus(caseStatus) || caseStatus === CASE_STATUSES.IN_PROGRESS || caseStatus === CASE_STATUSES.PENDING ? "Met" : tatStatus;
};
