/**
 * Notification Utility Functions
 * Handles logic for determining when to show notifications based on case deadlines
 */

import { CASE_STATUSES } from "../constants/caseStatus";

/**
 * Parse a time string (e.g., "9:00 AM", "10:30 PM") to minutes since midnight
 * @param {string} timeStr - Time string in format "h:MM AM/PM" or "hh:MM AM/PM"
 * @returns {number|null} Minutes since midnight, or null if parsing fails
 */
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || typeof timeStr !== "string") return null;

  const trimmed = timeStr.trim();
  
  // Match various time formats: "9:00 AM", "09:00 AM", "9:00AM", etc.
  const timeMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!timeMatch) return null;

  let hours = parseInt(timeMatch[1], 10);
  const minutes = parseInt(timeMatch[2], 10);
  const period = timeMatch[3].toUpperCase();

  // Convert to 24-hour format
  if (period === "PM" && hours !== 12) {
    hours += 12;
  } else if (period === "AM" && hours === 12) {
    hours = 0;
  }

  // Return total minutes since midnight
  return hours * 60 + minutes;
};

/**
 * Get current EST time in minutes since midnight
 * @returns {number} Minutes since midnight in EST
 */
const getCurrentESTMinutes = () => {
  const now = new Date();
  
  // Get current time in EST as a formatted string
  const estTimeStr = now.toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return parseTimeToMinutes(estTimeStr) || 0;
};

/**
 * Check if a case is within 30 minutes of its expected deadline
 * Returns true only if the case is between 29 and 31 minutes before deadline
 * @param {Object} caseItem - Case object with expectedTime or _raw data
 * @param {Array} caseHeaders - Array of header strings
 * @returns {boolean} True if case is within the 30-minute notification window
 */
export const isCaseWithin30MinutesOfDeadline = (caseItem, caseHeaders = []) => {
  if (!caseItem) return false;

  // Get expected time from case
  let expectedTimeStr = caseItem.expectedTime;

  // If not directly available, try to find it in _raw data
  if (!expectedTimeStr && caseItem._raw && caseHeaders.length > 0) {
    const expectedTimeHeader = caseHeaders.find(
      (h) => h.toLowerCase().includes("expected time") || h.toLowerCase().includes("excpected time")
    );
    if (expectedTimeHeader) {
      expectedTimeStr = caseItem._raw[expectedTimeHeader];
    }
  }

  if (!expectedTimeStr || expectedTimeStr === "—") {
    return false;
  }

  // Parse expected time to minutes
  const expectedMinutes = parseTimeToMinutes(expectedTimeStr);
  if (expectedMinutes === null) {
    return false;
  }

  // Get current time in EST as minutes
  const currentMinutes = getCurrentESTMinutes();

  // Calculate time difference in minutes
  let diffInMinutes = expectedMinutes - currentMinutes;

  // Handle case where expected time is past midnight (next day)
  // For example: current is 11:45 PM (1425 min), expected is 12:30 AM (30 min)
  // Difference would be negative, but should be 45 minutes
  if (diffInMinutes < -720) { // More than 12 hours negative
    diffInMinutes += 1440; // Add 24 hours
  }

  // Check if within 29-31 minutes window (30 minutes before deadline)
  // This ensures we catch the notification even if the check interval isn't perfectly aligned
  return diffInMinutes >= 29 && diffInMinutes <= 31;
};

/**
 * Get cases that are within 30 minutes of their deadline and haven't been notified yet
 * @param {Array} cases - Array of case objects
 * @param {Array} caseHeaders - Array of header strings  
 * @param {Set} notifiedCaseIds - Set of case IDs that have already been notified
 * @returns {Array} Cases that need notification
 */
export const getCasesNeedingNotification = (cases, caseHeaders, notifiedCaseIds) => {
  if (!cases || cases.length === 0) {
    return [];
  }

  return cases.filter((caseItem) => {
    // Skip if already notified
    if (notifiedCaseIds.has(caseItem.firestoreId)) {
      return false;
    }

    // ONLY show notifications for "Untouched" cases
    const status = caseItem.caseStatus?.toLowerCase();
    const isUntouched = !status || status === "" || status === CASE_STATUSES.UNTOUCHED.toLowerCase();
    
    if (!isUntouched) {
      return false;
    }

    // Check if within 30-minute window
    return isCaseWithin30MinutesOfDeadline(caseItem, caseHeaders);
  });
};

/**
 * Format time difference in a human-readable way
 * @param {number} minutes - Number of minutes
 * @returns {string} Formatted string like "30 minutes"
 */
export const formatTimeDifference = (minutes) => {
  if (minutes < 1) return "less than a minute";
  if (minutes === 1) return "1 minute";
  if (minutes < 60) return `${Math.floor(minutes)} minutes`;
  
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  
  if (hours === 1 && mins === 0) return "1 hour";
  if (mins === 0) return `${hours} hours`;
  if (hours === 1) return `1 hour ${mins} minute${mins !== 1 ? "s" : ""}`;
  return `${hours} hours ${mins} minute${mins !== 1 ? "s" : ""}`;
};
