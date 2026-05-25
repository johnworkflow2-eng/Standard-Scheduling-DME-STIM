// Durations API — Firestore CRUD for duration tracking
import {
  collection,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  where,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "../firebase";

const DURATIONS_COLLECTION = "durations";

/**
 * Record duration for a specific date with case count tracking
 * Automatically calculates average seconds per case
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @param {number} durationSeconds - Duration in seconds to add
 * @param {number} caseCount - Number of cases to add (default: 0)
 */
export const recordDuration = async (dateStr, durationSeconds, caseCount = 0) => {
  const docRef = doc(db, DURATIONS_COLLECTION, dateStr);
  
  // Get existing data
  const docSnap = await getDoc(docRef);
  
  if (docSnap.exists()) {
    // Update existing record
    const currentData = docSnap.data();
    const newTotalSeconds = (currentData.totalSeconds || 0) + durationSeconds;
    const newTotalCases = (currentData.totalCases || 0) + caseCount;
    
    await setDoc(docRef, {
      ...currentData,
      totalSeconds: newTotalSeconds,
      totalCases: newTotalCases,
      averageSecondsPerCase: newTotalCases > 0 ? newTotalSeconds / newTotalCases : 0,
      updatedAt: serverTimestamp(),
    });
  } else {
    // Create new record
    await setDoc(docRef, {
      date: dateStr,
      dateTimestamp: Timestamp.fromDate(new Date(dateStr)),
      totalSeconds: durationSeconds,
      totalCases: caseCount,
      averageSecondsPerCase: caseCount > 0 ? durationSeconds / caseCount : 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
};

/**
 * Subscribe to duration data for the last N days
 * Returns live updates with totalSeconds, totalCases, and calculated averageSecondsPerCase
 * @param {number} days - Number of days to track (default: 7)
 * @param {Function} callback - Callback function that receives duration array
 * @returns {Function} Unsubscribe function
 */
export const subscribeLastNDaysDurations = (days = 7, callback) => {
  const today = new Date();
  const unsubscribers = [];
  const durationData = new Array(days).fill(null);
  
  // Subscribe to each day individually
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    const dateStr = formatDateToYYYYMMDD(date);
    const index = days - 1 - i; // Reverse index for oldest to newest
    
    const docRef = doc(db, DURATIONS_COLLECTION, dateStr);
    
    const unsub = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        durationData[index] = {
          id: docSnap.id,
          ...docSnap.data(),
        };
      } else {
        // No data for this day
        durationData[index] = {
          id: dateStr,
          date: dateStr,
          totalSeconds: 0,
          totalCases: 0,
          averageSecondsPerCase: 0,
          dateTimestamp: Timestamp.fromDate(date),
        };
      }
      
      // If all days have been initialized, call the callback
      if (durationData.every(d => d !== null)) {
        callback([...durationData]);
      }
    });
    
    unsubscribers.push(unsub);
  }
  
  // Return a function that unsubscribes from all listeners
  return () => {
    unsubscribers.forEach(unsub => unsub());
  };
};

/**
 * Update duration for today based on time spent on cases
 * This should be called whenever a case's timeSpent is updated
 * @param {number} additionalSeconds - Seconds to add to today's duration
 * @param {number} caseCount - Number of cases to add (default: 1 if first time working on case today, 0 otherwise)
 */
export const updateTodayDuration = async (additionalSeconds, caseCount = 1) => {
  const today = new Date();
  const dateStr = formatDateToYYYYMMDD(today);
  await recordDuration(dateStr, additionalSeconds, caseCount);
};

/**
 * Manually set duration for a specific date (for bulk updates)
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @param {number} totalSeconds - Total duration in seconds for that day
 * @param {number} totalCases - Total number of cases for that day
 */
export const setDurationForDate = async (dateStr, totalSeconds, totalCases = 0) => {
  const docRef = doc(db, DURATIONS_COLLECTION, dateStr);
  
  await setDoc(docRef, {
    date: dateStr,
    dateTimestamp: Timestamp.fromDate(new Date(dateStr)),
    totalSeconds: totalSeconds,
    totalCases: totalCases,
    averageSecondsPerCase: totalCases > 0 ? totalSeconds / totalCases : 0,
    updatedAt: serverTimestamp(),
  }, { merge: true });
};

/**
 * Record duration for a specific agent on a specific date with case count tracking
 * Automatically calculates average seconds per case
 * @param {string} agent - Agent name
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @param {number} durationSeconds - Duration in seconds to add
 * @param {number} caseCount - Number of cases to add (default: 0)
 */
export const recordAgentDuration = async (agent, dateStr, durationSeconds, caseCount = 0) => {
  if (!agent || agent === "Unassigned") return;
  
  const docRef = doc(db, "agentDurations", `${dateStr}_${agent}`);
  
  // Get existing data
  const docSnap = await getDoc(docRef);
  
  if (docSnap.exists()) {
    // Update existing record
    const currentData = docSnap.data();
    const newTotalSeconds = (currentData.totalSeconds || 0) + durationSeconds;
    const newTotalCases = (currentData.totalCases || 0) + caseCount;
    
    await setDoc(docRef, {
      ...currentData,
      totalSeconds: newTotalSeconds,
      totalCases: newTotalCases,
      averageSecondsPerCase: newTotalCases > 0 ? newTotalSeconds / newTotalCases : 0,
      updatedAt: serverTimestamp(),
    });
  } else {
    // Create new record
    await setDoc(docRef, {
      agent: agent,
      date: dateStr,
      dateTimestamp: Timestamp.fromDate(new Date(dateStr)),
      totalSeconds: durationSeconds,
      totalCases: caseCount,
      averageSecondsPerCase: caseCount > 0 ? durationSeconds / caseCount : 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
};

/**
 * Subscribe to agent durations for a specific date range
 * Aggregates duration and case count per agent across the time period
 * Calculates average seconds per case
 * Uses Firestore where clauses for efficient filtering at the database level
 * 
 * Note: Firestore may require you to create an index for range queries.
 * If you see an error about a missing index, click the provided URL in the console
 * to automatically create the required index in your Firestore database.
 * 
 * @param {string} startDateStr - Start date in YYYY-MM-DD format
 * @param {string} endDateStr - End date in YYYY-MM-DD format
 * @param {Function} callback - Callback function that receives aggregated agent durations
 * @returns {Function} Unsubscribe function
 */
export const subscribeAgentDurationsByDateRange = (startDateStr, endDateStr, callback) => {
  // Query with where clause for efficient filtering
  // Use equality check if start and end dates are the same (more efficient)
  const q = startDateStr === endDateStr
    ? query(
        collection(db, "agentDurations"),
        where("date", "==", startDateStr)
      )
    : query(
        collection(db, "agentDurations"),
        where("date", ">=", startDateStr),
        where("date", "<=", endDateStr),
        orderBy("date", "asc")
      );
  
  const unsub = onSnapshot(
    q, 
    (snapshot) => {
      const agentTotals = {};
      
      snapshot.forEach((doc) => {
        const data = doc.data();
        const agent = data.agent;
        const seconds = data.totalSeconds || 0;
        const cases = data.totalCases || 0;
        
        if (!agentTotals[agent]) {
          agentTotals[agent] = { totalSeconds: 0, totalCases: 0 };
        }
        agentTotals[agent].totalSeconds += seconds;
        agentTotals[agent].totalCases += cases;
      });
      
      // Convert to array format with calculated averages
      const agentData = Object.entries(agentTotals).map(([agent, data]) => ({
        agent,
        totalSeconds: data.totalSeconds,
        totalCases: data.totalCases,
        averageSecondsPerCase: data.totalCases > 0 ? data.totalSeconds / data.totalCases : 0,
        totalMinutes: Math.round(data.totalSeconds / 60),
      }));
      
      callback(agentData);
    },
    (error) => {
      console.error("Error subscribing to agent durations:", error);
      console.error("Query range:", startDateStr, "to", endDateStr);
      console.error("If you see 'index' in the error, click the URL to create the required Firestore index");
      // Call callback with empty array on error
      callback([]);
    }
  );
  
  return unsub;
};

/**
 * Helper function to format date to YYYY-MM-DD
 * @param {Date} date 
 * @returns {string}
 */
function formatDateToYYYYMMDD(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
