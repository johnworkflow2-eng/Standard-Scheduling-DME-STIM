import React, { useState, useEffect, useRef, useCallback } from "react";
import { canWorkOnCase } from "../constants/caseStatus";
import { saveTimerState as saveTimerToFirestore, clearTimerState as clearTimerFromFirestore, subscribeTimerState } from "../api/timersAPI";
import "./TimeLogger.css";

/**
 * TimeLogger Component
 * Timestamp-based timer that persists across devices using Firestore
 * Timer state is synced in real-time across all logged-in sessions
 * 
 * @param {Array} cases - List of cases from Case Table
 * @param {Function} onLogTime - Callback when time is logged (receives caseId and seconds)
 * @param {string} username - Current username for Firestore key uniqueness
 */
function TimeLogger({ cases, onLogTime, username }) {
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  
  // Timestamp when timer started (for current session)
  const startTimeRef = useRef(null);
  // Accumulated seconds from previous pause/resume cycles
  const accumulatedSecondsRef = useRef(0);
  // Interval for updating display
  const intervalRef = useRef(null);
  // Track if we've restored from Firestore
  const hasRestoredRef = useRef(false);
  // Track if this is a remote update (from another device)
  const isRemoteUpdateRef = useRef(false);

  // Filter cases to only show those that can be worked on
  const workableCases = cases.filter((caseItem) =>
    canWorkOnCase(caseItem.caseStatus)
  );

  // Calculate total elapsed seconds based on timestamp
  const getElapsedSeconds = () => {
    if (!startTimeRef.current) {
      return accumulatedSecondsRef.current;
    }
    const currentElapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
    return accumulatedSecondsRef.current + currentElapsed;
  };

  // Save timer state to Firestore
  const saveTimerState = useCallback(async () => {
    if (!selectedCaseId || !username) return; // Don't save empty state
    
    const state = {
      selectedCaseId,
      startTime: startTimeRef.current,
      accumulatedSeconds: accumulatedSecondsRef.current,
      isRunning
    };
    
    try {
      await saveTimerToFirestore(username, state);
    } catch (error) {
      console.error("Failed to save timer state:", error);
    }
  }, [selectedCaseId, isRunning, username]);

  // Clear timer state from Firestore
  const clearTimerState = useCallback(async () => {
    if (!username) return;
    
    try {
      await clearTimerFromFirestore(username);
    } catch (error) {
      console.error("Failed to clear timer state:", error);
    }
  }, [username]);

  // Subscribe to real-time timer state changes from Firestore
  useEffect(() => {
    if (!username || cases.length === 0) return;

    const unsubscribe = subscribeTimerState(username, (state) => {
      if (!state) {
        // No timer state exists
        if (hasRestoredRef.current) {
          // Only clear if we've already restored (prevents clearing on initial load)
          isRemoteUpdateRef.current = true;
          setSelectedCaseId("");
          setIsRunning(false);
          setDisplayTime(0);
          startTimeRef.current = null;
          accumulatedSecondsRef.current = 0;
        }
        hasRestoredRef.current = true;
        return;
      }

      // Only restore if the case still exists and is workable
      const caseStillExists = cases.some(c => c.firestoreId === state.selectedCaseId);
      
      if (caseStillExists && state.selectedCaseId) {
        isRemoteUpdateRef.current = true;
        setSelectedCaseId(state.selectedCaseId);
        
        if (state.isRunning && state.startTime) {
          // Timer was running - restore it with updated elapsed time
          startTimeRef.current = state.startTime;
          accumulatedSecondsRef.current = state.accumulatedSeconds || 0;
          setIsRunning(true);
        } else {
          // Timer was paused - restore accumulated time
          startTimeRef.current = null;
          accumulatedSecondsRef.current = state.accumulatedSeconds || 0;
          setDisplayTime(state.accumulatedSeconds || 0);
          setIsRunning(false);
        }
      } else if (state.selectedCaseId && hasRestoredRef.current) {
        // Case no longer exists, clear saved state (only if we've already loaded)
        clearTimerState();
      }
      
      hasRestoredRef.current = true;
    });

    return () => {
      unsubscribe();
    };
  }, [cases, username, clearTimerState]);

  // Save state whenever it changes (but not on remote updates)
  useEffect(() => {
    if (hasRestoredRef.current && !isRemoteUpdateRef.current) {
      saveTimerState();
    }
    isRemoteUpdateRef.current = false;
  }, [selectedCaseId, isRunning, saveTimerState]);

  // Format seconds to HH:MM:SS
  const formatTime = (totalSeconds) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = Math.floor(totalSeconds % 60);
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  };

  // Start timer
  const handleStart = () => {
    if (!selectedCaseId) {
      alert("Please select a case first");
      return;
    }
    startTimeRef.current = Date.now();
    setIsRunning(true);
  };

  // Stop/Pause timer
  const handleStop = () => {
    if (startTimeRef.current) {
      // Save accumulated time before stopping
      accumulatedSecondsRef.current = getElapsedSeconds();
      startTimeRef.current = null;
    }
    setIsRunning(false);
  };

  // Finish and log time
  const handleFinish = () => {
    const totalSeconds = getElapsedSeconds();
    
    if (totalSeconds === 0) {
      alert("No time to log");
      return;
    }
    if (!selectedCaseId) {
      alert("Please select a case");
      return;
    }

    // Call the callback with case ID and elapsed time
    onLogTime(selectedCaseId, totalSeconds);

    // Reset the timer
    startTimeRef.current = null;
    accumulatedSecondsRef.current = 0;
    setDisplayTime(0);
    setIsRunning(false);
    setSelectedCaseId("");
    
    // Clear persisted state
    clearTimerState();
  };

  // Update display every second when running
  useEffect(() => {
    if (isRunning) {
      // Update immediately
      setDisplayTime(getElapsedSeconds());
      
      let tickCount = 0;
      
      // Then update every second
      intervalRef.current = setInterval(() => {
        setDisplayTime(getElapsedSeconds());
        
        // Save state every 10 seconds while running
        tickCount++;
        if (tickCount % 10 === 0) {
          saveTimerState();
        }
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      // Update display one last time when stopped
      setDisplayTime(getElapsedSeconds());
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, saveTimerState]);

  // Cleanup: save state on unmount (logout, navigate away, etc.)
  useEffect(() => {
    return () => {
      if ((isRunning || accumulatedSecondsRef.current > 0) && username && selectedCaseId) {
        // Update accumulated time if timer is running
        if (startTimeRef.current) {
          accumulatedSecondsRef.current = Math.floor((Date.now() - startTimeRef.current) / 1000) + accumulatedSecondsRef.current;
        }
        
        const state = {
          selectedCaseId,
          startTime: startTimeRef.current,
          accumulatedSeconds: accumulatedSecondsRef.current,
          isRunning
        };
        
        // Save to Firestore on unmount (fire and forget)
        saveTimerToFirestore(username, state).catch((error) => {
          console.error("Failed to save on unmount:", error);
        });
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset when case selection changes
  const handleCaseChange = (e) => {
    if (isRunning) {
      const confirm = window.confirm(
        "Changing case will reset the timer. Continue?"
      );
      if (!confirm) return;
      setIsRunning(false);
    }
    
    // Reset all timer state
    startTimeRef.current = null;
    accumulatedSecondsRef.current = 0;
    setDisplayTime(0);
    setSelectedCaseId(e.target.value);
    
    // Clear old state, new state will be saved by the effect
    clearTimerState();
  };

  return (
    <div className="time-logger-widget">
      <div className="time-logger-widget-header">
        <span className="time-logger-widget-icon">⏱️</span>
        <h4 className="time-logger-widget-title">Time Logger</h4>
        {isRunning && <span className="widget-status-badge">● Active</span>}
      </div>
      <div className="time-logger-widget-body">
        <select
          className="time-logger-widget-select"
          value={selectedCaseId}
          onChange={handleCaseChange}
          disabled={isRunning}
        >
          <option value="">Choose a case to work on...</option>
          {workableCases.map((caseItem) => (
            <option key={caseItem.firestoreId} value={caseItem.firestoreId}>
              {caseItem._raw?.["Case Number"] || caseItem.id || "Unknown"}
            </option>
          ))}
        </select>

        <div className="time-logger-widget-timer">
          {formatTime(displayTime)}
        </div>

        <div className="time-logger-widget-controls">
          <button
            className="widget-btn widget-btn-start"
            onClick={handleStart}
            disabled={isRunning || !selectedCaseId}
            title="Start Timer"
          >
            ▶
          </button>
          <button
            className="widget-btn widget-btn-stop"
            onClick={handleStop}
            disabled={!isRunning}
            title="Stop Timer"
          >
            ⏸
          </button>
          <button
            className="widget-btn widget-btn-finish"
            onClick={handleFinish}
            disabled={displayTime === 0}
            title="Finish & Log"
          >
            ✓
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Check if a timer is currently active for a given user
 * @param {string} username - Username to check
 * @returns {Promise<boolean>} True if timer is running or has accumulated time
 */
export const hasActiveTimer = async (username) => {
  if (!username) return false;
  
  try {
    const { getTimerState } = await import("../api/timersAPI");
    const state = await getTimerState(username);
    if (!state) return false;
    
    return state.isRunning || (state.accumulatedSeconds > 0);
  } catch (error) {
    console.error("Failed to check active timer:", error);
    return false;
  }
};

export default TimeLogger;
