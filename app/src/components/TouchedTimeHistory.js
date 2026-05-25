/**
 * TouchedTimeHistory Component
 * Displays the touched time history for a case in a dropdown format
 * Shows all status change attempts with timestamps and touch order indicators
 */

import React, { useState, useEffect } from "react";
import { getTouchedTimeRecords, getTouchedTimeRecordsByCaseNumber } from "../api/touchedTimeAPI";
import "./TouchedTimeHistory.css";

/**
 * Format Firestore timestamp to readable date and time
 * @param {Object} timestamp - Firestore timestamp object
 * @returns {string} Formatted date and time string
 */
const formatDateTime = (timestamp) => {
  if (!timestamp) return "—";
  
  // Handle Firestore Timestamp object
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  
  return date.toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

/**
 * @param {string} caseFirestoreId - The Firestore document ID of the case (optional if caseNumber provided)
 * @param {string} caseNumber - The case number (optional if caseFirestoreId provided)
 * @param {string} currentTouchedTime - The current touched time to display when collapsed
 * @param {string} caseId - Case identifier for accessibility
 */
const TouchedTimeHistory = ({ caseFirestoreId, caseNumber, currentTouchedTime, caseId }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0 });
  const buttonRef = React.useRef(null);
  const dropdownRef = React.useRef(null);

  // Load records when dropdown is expanded
  useEffect(() => {
    if (isExpanded) {
      setIsLoading(true);
      
      // Prefer case number for case history table, fall back to firestoreId for cases table
      const fetchPromise = caseNumber 
        ? getTouchedTimeRecordsByCaseNumber(caseNumber)
        : caseFirestoreId 
          ? getTouchedTimeRecords(caseFirestoreId)
          : Promise.resolve([]);
      
      fetchPromise
        .then((data) => {
          setRecords(data);
          setIsLoading(false);
        })
        .catch((err) => {
          console.error("Failed to load touched time records:", err);
          setIsLoading(false);
        });
    }
  }, [isExpanded, caseFirestoreId, caseNumber]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        isExpanded &&
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target)
      ) {
        setIsExpanded(false);
      }
    };

    if (isExpanded) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }
  }, [isExpanded]);

  const toggleExpanded = (e) => {
    e.stopPropagation(); // Prevent row click events
    
    if (!isExpanded && buttonRef.current) {
      // Calculate position when opening
      const rect = buttonRef.current.getBoundingClientRect();
      setDropdownPosition({
        top: rect.bottom + 4,
        left: rect.left - 580, // Position dropdown to the left to show more content
      });
    }
    
    setIsExpanded(!isExpanded);
  };

  // Display the current touched time (or dash if empty)
  const displayTime = currentTouchedTime || "—";

  return (
    <div className="touched-time-history">
      <div className="touched-time-header">
        <span className="touched-time-display">{displayTime}</span>
        {records.length > 0 || currentTouchedTime ? (
          <button
            ref={buttonRef}
            type="button"
            className={`touched-time-toggle ${isExpanded ? "expanded" : ""}`}
            onClick={toggleExpanded}
            aria-label={`${isExpanded ? "Hide" : "Show"} touched time history for case ${caseId}`}
            title={isExpanded ? "Hide history" : "Show history"}
          >
            ▼
          </button>
        ) : null}
      </div>

      {isExpanded && (
        <div 
          ref={dropdownRef}
          className="touched-time-dropdown"
          style={{
            top: `${dropdownPosition.top}px`,
            left: `${dropdownPosition.left}px`,
          }}
        >
          {isLoading ? (
            <div className="touched-time-loading">Loading history...</div>
          ) : records.length === 0 ? (
            <div className="touched-time-empty">No history available</div>
          ) : (
            <div className="touched-time-list">
              <div className="touched-time-list-header">
                <span>Date & Time (EST)</span>
                <span>Status Change</span>
                <span>Touch Order</span>
              </div>
              {records.slice().reverse().map((record, index) => (
                <div key={record.id || index} className="touched-time-item">
                  <span className="touched-time-timestamp">
                    {formatDateTime(record.timestamp)}
                  </span>
                  <span className="touched-time-status-change">
                    {record.previousStatus || "—"} → {record.newStatus || "—"}
                  </span>
                  <span className="touched-time-agent">
                    {index === 0 ? "First Touch" : 
                     index === 1 ? "Second Touch" : 
                     index === 2 ? "Third Touch" : 
                     `${index + 1}th Touch`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TouchedTimeHistory;
