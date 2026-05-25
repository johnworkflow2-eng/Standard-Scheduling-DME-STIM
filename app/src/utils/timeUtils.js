/**
 * Time Utility Functions
 * Centralized functions for time formatting and manipulation
 */

/**
 * Get the current time formatted in EST timezone
 * @returns {string} Formatted time string in EST (h:MM AM/PM)
 */
export const getCurrentESTTime = () => {
  const now = new Date();
  const estTime = now.toLocaleString("en-US", {
    timeZone: "America/New_York",
    // month: "2-digit",
    // day: "2-digit",
    // year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return estTime;
};

/**
 * Format a date range key into a human-readable label (MM/DD/YYYY).
 * Returns an empty string for "all".
 * @param {string} range - One of: all, today, thisWeek, thisMonth, last7Days, last30Days
 * @returns {string}
 */
export const formatDateRange = (range) => {
  const today = new Date();
  const fmt = (d) => {
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const dy = String(d.getDate()).padStart(2, "0");
    return `${mo}/${dy}/${d.getFullYear()}`;
  };
  switch (range) {
    case "today":
      return fmt(today);
    case "thisWeek": {
      const s = new Date(today);
      s.setDate(today.getDate() - today.getDay());
      return `${fmt(s)} – ${fmt(today)}`;
    }
    case "thisMonth":
      return `${fmt(new Date(today.getFullYear(), today.getMonth(), 1))} – ${fmt(today)}`;
    case "last7Days": {
      const s = new Date(today);
      s.setDate(today.getDate() - 7);
      return `${fmt(s)} – ${fmt(today)}`;
    }
    case "last30Days": {
      const s = new Date(today);
      s.setDate(today.getDate() - 30);
      return `${fmt(s)} – ${fmt(today)}`;
    }
    default:
      return "";
  }
};

/**
 * Check if a JS Date falls within the given named range (relative to today).
 * @param {Date} date - The date to check
 * @param {string} range - One of: all, today, thisWeek, thisMonth, last7Days, last30Days
 * @returns {boolean}
 */
export const isWithinDateRange = (date, range) => {
  if (range === "all" || !date) return true;

  const now = new Date();
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  switch (range) {
    case "today": {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return date >= start && date <= end;
    }
    case "thisWeek": {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      start.setHours(0, 0, 0, 0);
      return date >= start && date <= end;
    }
    case "thisMonth": {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      start.setHours(0, 0, 0, 0);
      return date >= start && date <= end;
    }
    case "last7Days": {
      const start = new Date(now);
      start.setDate(now.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      return date >= start && date <= end;
    }
    case "last30Days": {
      const start = new Date(now);
      start.setDate(now.getDate() - 30);
      start.setHours(0, 0, 0, 0);
      return date >= start && date <= end;
    }
    default:
      return true;
  }
};

/**
 * Get the current date formatted as MM/DD/YYYY in EST timezone
 * @returns {string} Date string in MM/DD/YYYY format
 */
export const getCurrentDateEST = () => {
  const now = new Date();
  return now.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
};

/**
 * Compute the expected resolution time based on assigned time and priority.
 * Standard = Assigned Time + 4 hours, Urgent = Assigned Time + 2 hours.
 * @param {string} assignedTimeStr - Time string in "h:MM AM/PM" format
 * @param {string} priority - "Standard" or "Urgent"
 * @returns {string} Expected time in "h:MM AM/PM" format, or "" if parse fails
 */
export const computeExpectedTime = (assignedTimeStr, priority) => {
  if (!assignedTimeStr) return "";
  const match = assignedTimeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return "";

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();

  if (period === "PM" && hours !== 12) hours += 12;
  if (period === "AM" && hours === 12) hours = 0;

  const addHours = priority === "Urgent" ? 2 : 4;
  const totalMinutes = hours * 60 + minutes + addHours * 60;
  const resultHours24 = Math.floor(totalMinutes / 60) % 24;
  const resultMinutes = totalMinutes % 60;
  const resultPeriod = resultHours24 < 12 ? "AM" : "PM";
  const resultHours12 = resultHours24 % 12 === 0 ? 12 : resultHours24 % 12;

  return `${resultHours12}:${String(resultMinutes).padStart(2, "0")} ${resultPeriod}`;
};

/**
 * Format seconds into HH:MM:SS format
 * @param {number} totalSeconds - Total seconds to format
 * @returns {string} Formatted time string (HH:MM:SS)
 */
export const formatTimeSpent = (totalSeconds) => {
  if (!totalSeconds) return "00:00:00";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};
