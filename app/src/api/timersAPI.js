// Timers API — Firestore CRUD for timer state (cross-device sync)
import {
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";

const TIMERS_COLLECTION = "timers";

/**
 * Save or update timer state to Firestore
 * @param {string} username - Current user's username
 * @param {Object} timerState - Timer state object
 * @param {string} timerState.selectedCaseId - Selected case Firestore ID
 * @param {number} timerState.startTime - Timestamp when timer started (milliseconds)
 * @param {number} timerState.accumulatedSeconds - Accumulated seconds from previous sessions
 * @param {boolean} timerState.isRunning - Whether timer is currently running
 */
export const saveTimerState = async (username, timerState) => {
  if (!username) {
    throw new Error("Username is required to save timer state");
  }

  const timerRef = doc(db, TIMERS_COLLECTION, username);
  
  try {
    await setDoc(timerRef, {
      ...timerState,
      username,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Failed to save timer state to Firestore:", error);
    throw error;
  }
};

/**
 * Get timer state from Firestore
 * @param {string} username - Current user's username
 * @returns {Promise<Object|null>} Timer state or null if not found
 */
export const getTimerState = async (username) => {
  if (!username) {
    return null;
  }

  const timerRef = doc(db, TIMERS_COLLECTION, username);
  
  try {
    const snapshot = await getDoc(timerRef);
    if (snapshot.exists()) {
      return snapshot.data();
    }
    return null;
  } catch (error) {
    console.error("Failed to get timer state from Firestore:", error);
    return null;
  }
};

/**
 * Delete timer state from Firestore
 * @param {string} username - Current user's username
 */
export const clearTimerState = async (username) => {
  if (!username) {
    return;
  }

  const timerRef = doc(db, TIMERS_COLLECTION, username);
  
  try {
    await deleteDoc(timerRef);
  } catch (error) {
    console.error("Failed to clear timer state from Firestore:", error);
    throw error;
  }
};

/**
 * Subscribe to real-time timer state changes
 * @param {string} username - Current user's username
 * @param {Function} callback - Callback function that receives timer state updates
 * @returns {Function} Unsubscribe function
 */
export const subscribeTimerState = (username, callback) => {
  if (!username) {
    return () => {}; // Return no-op unsubscribe
  }

  const timerRef = doc(db, TIMERS_COLLECTION, username);
  
  return onSnapshot(
    timerRef,
    (snapshot) => {
      if (snapshot.exists()) {
        callback(snapshot.data());
      } else {
        callback(null);
      }
    },
    (error) => {
      console.error("Error subscribing to timer state:", error);
      callback(null);
    }
  );
};
