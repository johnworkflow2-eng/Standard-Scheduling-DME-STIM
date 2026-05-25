/**
 * Touched Time Records API — Firestore operations for tracking status change history
 * Records every time an agent changes a case status, creating an audit trail
 */

import {
  collection,
  addDoc,
  query,
  where,
  getDocs,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";


const TOUCHED_TIME_COLLECTION = "agentTouchedTimeRecords";

/**
 * Record a status change with timestamp
 * Creates a history record every time an agent changes the status dropdown
 * 
 * @param {Object} params - Record parameters
 * @param {string} params.caseFirestoreId - The Firestore document ID of the case
 * @param {string} params.caseNumber - The case number for display
 * @param {string} params.previousStatus - Status before the change
 * @param {string} params.newStatus - Status after the change
 * @returns {Promise<string>} - The ID of the created record
 */
export const recordTouchedTime = async ({
  caseFirestoreId,
  caseNumber,
  previousStatus,
  newStatus,
}) => {
  const record = {
    caseFirestoreId,
    caseNumber,
    previousStatus,
    newStatus,
    timestamp: serverTimestamp(),
    createdAt: serverTimestamp(),
  };
  
  try {
    const docRef = await addDoc(collection(db, TOUCHED_TIME_COLLECTION), record);
    return docRef.id;
  } catch (error) {
    console.error("Failed to record touched time:", error);
    throw error;
  }
};

/**
 * Get all touched time records for a specific case
 * Returns records in reverse chronological order (newest first)
 * 
 * @param {string} caseFirestoreId - The Firestore document ID of the case
 * @returns {Promise<Array>} - Array of touched time records
 */
export const getTouchedTimeRecords = async (caseFirestoreId) => {
  const q = query(
    collection(db, TOUCHED_TIME_COLLECTION),
    where("caseFirestoreId", "==", caseFirestoreId),
    orderBy("timestamp", "desc")
  );
  
  try {
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
  } catch (error) {
    console.error("Failed to fetch touched time records:", error);
    throw error;
  }
};

/**
 * Get touched time records for a single case by case number
 * Returns records in reverse chronological order (newest first)
 * 
 * @param {string} caseNumber - The case number
 * @returns {Promise<Array>} - Array of touched time records
 */
export const getTouchedTimeRecordsByCaseNumber = async (caseNumber) => {
  const q = query(
    collection(db, TOUCHED_TIME_COLLECTION),
    where("caseNumber", "==", caseNumber),
    orderBy("timestamp", "desc")
  );
  
  try {
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));
  } catch (error) {
    console.error("Failed to fetch touched time records by case number:", error);
    throw error;
  }
};

/**
 * Get touched time records for multiple cases by case number
 * Useful for batch loading records for exports (case history uses different IDs)
 * 
 * @param {Array<string>} caseNumbers - Array of case numbers
 * @returns {Promise<Object>} - Object mapping caseNumber to array of records
 */
export const getTouchedTimeRecordsByCaseNumbers = async (caseNumbers) => {
  if (!caseNumbers || caseNumbers.length === 0) {
    return {};
  }
  
  // Firestore "in" queries are limited to 10 items, so we need to batch
  const batchSize = 10;
  const recordsMap = {};
  
  for (let i = 0; i < caseNumbers.length; i += batchSize) {
    const batch = caseNumbers.slice(i, i + batchSize);
    
    try {
      const q = query(
        collection(db, TOUCHED_TIME_COLLECTION),
        where("caseNumber", "in", batch),
        orderBy("timestamp", "desc")
      );
      
      const snapshot = await getDocs(q);
      
      snapshot.docs.forEach((doc) => {
        const data = doc.data();
        const caseNum = data.caseNumber;
        
        if (!recordsMap[caseNum]) {
          recordsMap[caseNum] = [];
        }
        
        recordsMap[caseNum].push({
          id: doc.id,
          ...data,
        });
      });
    } catch (error) {
      console.error(`Error fetching batch for case numbers:`, error);
    }
  }
  
  return recordsMap;
};


