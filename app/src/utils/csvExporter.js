/**
 * Excel Export Utility
 * Provides functions to export data to Excel (.xlsx) format and trigger download
 */

import * as XLSX from "xlsx";
import { formatTimeSpent } from "./timeUtils";
import { CASE_STATUSES } from "../constants/caseStatus";
import { getTouchedTimeRecordsByCaseNumbers } from "../api/touchedTimeAPI";

/**
 * Converts an array of objects to Excel worksheet format
 * @param {Array} data - Array of objects to convert
 * @param {Array} headers - Array of header strings (in desired order)
 * @param {Object} options - Optional configuration
 * @param {boolean} options.includeStatusColumns - Whether to include Status, Provider Name, Reason, Time Spent columns
 * @param {Object} options.touchedTimeRecords - Map of caseFirestoreId to touched time records (optional)
 * @returns {Array} Array of arrays suitable for Excel worksheet
 */
export function convertToExcelData(data, headers, options = {}) {
  if (!data || data.length === 0) {
    return [];
  }

  const { includeStatusColumns = true, touchedTimeRecords = {} } = options;

  // Build header row
  const excelHeaders = [];
  
  // Add the original Excel headers first, filtering out blank/empty ones
  const filteredHeaders = headers.filter((h) => String(h ?? "").trim() !== "");
  excelHeaders.push(...filteredHeaders);

  if (includeStatusColumns) {
    excelHeaders.push(
      "Status", 
      "Provider Name", 
      "Reason", 
      "Time Spent",
      "Provider Successful Contact (Y/N)",
      "Time and date of contact for provider",
      "Member Successful Contact (Y/N)",
      "Time and date of contact for member",
      "Adjuster Successful Contact (Y/N)",
      "Time and date of contact for Adjuster",
      "Touched Time History"
    );
  }

  // Convert 24-hour format (HH:MM) to 12-hour format (h:MM AM/PM)
  const formatDateTime = (dateTime) => {
    if (!dateTime || dateTime === "-") return "-";
    
    try {
      const date = new Date(dateTime);
      if (isNaN(date.getTime())) return "-";
      
      // Format: Apr 13, 2026 2:30 PM
      const options = { 
        month: "short", 
        day: "numeric",
        year: "numeric",
        hour: "numeric", 
        minute: "2-digit",
        hour12: true 
      };
      
      return date.toLocaleString("en-US", options);
    } catch (e) {
      return "-";
    }
  };

  // Build data rows
  const excelRows = [excelHeaders];

  data.forEach((row) => {
    const rowData = [];

    // Add the original Excel column values first
    filteredHeaders.forEach((header) => {
      const value = row._raw?.[header] ?? "";
      rowData.push(value);
    });

    if (includeStatusColumns) {
      // Extract contacts data with fallback to empty object
      const contacts = row.contacts || {};
      const providerContact = contacts.provider || { contacted: "", dateTime: "" };
      const memberContact = contacts.member || { contacted: "", dateTime: "" };
      const adjusterContact = contacts.adjuster || { contacted: "", dateTime: "" };

      // Format touched time history for export
      const records = touchedTimeRecords[row.id] || [];
      let touchedHistory = "";
      if (records.length > 0) {
        // Format as: "Date Time: Status Change (Touch Order) | Date Time: Status Change (Touch Order) | ..."
        // Reverse records to show chronological order (oldest = First Touch)
        touchedHistory = records
          .slice()
          .reverse()
          .map((r, index) => {
            // Handle Firestore Timestamp object
            let dateTimeStr = "-";
            if (r.timestamp) {
              const date = r.timestamp.toDate ? r.timestamp.toDate() : new Date(r.timestamp);
              dateTimeStr = date.toLocaleString("en-US", {
                timeZone: "America/New_York",
                month: "2-digit",
                day: "2-digit",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              });
            }
            // Determine touch order label
            const touchOrder = index === 0 ? "First Touch" : 
                              index === 1 ? "Second Touch" : 
                              index === 2 ? "Third Touch" : 
                              `${index + 1}th Touch`;
            return `${dateTimeStr}: ${r.previousStatus} → ${r.newStatus} (${touchOrder})`;
          })
          .join(" | ");
      }

      rowData.push(
        row.caseStatus || CASE_STATUSES.UNTOUCHED,
        row.providerName || "-",
        row.reason || "-",
        formatTimeSpent(row.timeSpent || 0),
        providerContact.contacted || "-",
        formatDateTime(providerContact.dateTime),
        memberContact.contacted || "-",
        formatDateTime(memberContact.dateTime),
        adjusterContact.contacted || "-",
        formatDateTime(adjusterContact.dateTime),
        touchedHistory || "-"
      );
    }

    excelRows.push(rowData);
  });

  return excelRows;
}

/**
 * Calculate optimal column widths based on content
 * @param {Array} excelData - Array of arrays containing the data
 * @returns {Array} Array of column width objects
 */
function calculateColumnWidths(excelData) {
  if (!excelData || excelData.length === 0) {
    return [];
  }

  const columnWidths = [];
  const numColumns = excelData[0].length;

  for (let col = 0; col < numColumns; col++) {
    let maxWidth = 8; // Minimum width (Excel default)

    for (let row = 0; row < excelData.length; row++) {
      const cellValue = excelData[row][col];
      if (cellValue !== null && cellValue !== undefined) {
        const cellLength = String(cellValue).length;
        maxWidth = Math.max(maxWidth, cellLength);
      }
    }

    // Add minimal padding (1 char) and cap at reasonable maximum
    // This makes columns fit content tightly like in Excel's auto-fit
    const width = Math.min(maxWidth, 60);
    columnWidths.push({ wch: width });
  }

  return columnWidths;
}

/**
 * Triggers an Excel file download in the browser with auto-sized columns
 * @param {Array} excelData - Array of arrays containing the data
 * @param {string} filename - Name of the file to download (default: "export.xlsx")
 */
export function downloadExcel(excelData, filename = "export.xlsx") {
  // Create a new workbook and worksheet
  const worksheet = XLSX.utils.aoa_to_sheet(excelData);
  
  // Auto-size columns based on content
  worksheet['!cols'] = calculateColumnWidths(excelData);
  
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
  
  // Generate Excel file and trigger download
  XLSX.writeFile(workbook, filename);
}

/**
 * Exports case history data to Excel and triggers download
 * Fetches touched time records and includes them in the export
 * @param {Array} data - Array of case objects
 * @param {Array} headers - Array of header strings
 * @param {string} filename - Optional filename (default: "case-history-export.xlsx")
 */
export async function exportCaseHistoryToCSV(data, headers, filename = "case-history-export.xlsx") {
  // Fetch touched time records for all cases by case number
  const caseNumbers = data.map((row) => row.id).filter(Boolean);
  
  const touchedTimeRecords = caseNumbers.length > 0 
    ? await getTouchedTimeRecordsByCaseNumbers(caseNumbers)
    : {};
  
  const excelData = convertToExcelData(data, headers, { 
    includeStatusColumns: true,
    touchedTimeRecords
  });
  
  if (!excelData || excelData.length === 0) {
    console.warn("No data to export");
    return;
  }
  
  downloadExcel(excelData, filename);
}
