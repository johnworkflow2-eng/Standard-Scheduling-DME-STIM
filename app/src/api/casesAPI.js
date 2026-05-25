// Cases API — Firestore CRUD for main cases collection
import {
  collection,
  getDocs,
  serverTimestamp,
  writeBatch,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  increment,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import { sanitizeCasesFromFirestore, HEADER_MAP, normalise } from "../utils/excelParser";
import { updateTodayDuration, recordAgentDuration } from "./durationsAPI";
import { saveCasesToHistory, syncLeadHistoryUpdate } from "./caseHistoryAPI";
import { saveAgentCases, syncCaseUpdateToAgentCases } from "./agentCasesAPI";
import { recordTouchedTime } from "./touchedTimeAPI";
import { CASE_STATUSES, getTATDisplayValue } from "../constants/caseStatus";
import { getCurrentESTTime, computeExpectedTime } from "../utils/timeUtils";

const CASES_COLLECTION = "cases";
const META_COLLECTION = "caseMeta";
const META_DOC_ID = "schema";

// The agent-managed fields we want to carry over when a new file is uploaded.
// These represent work agents have done (assignments, progress, notes, time)
// and must not be wiped out just because the team lead uploads a new file.
const AGENT_PRESERVED_FIELDS = [
  "agent",
  "assignedAt",
  "assignedTime",
  "timeFixEST",
  "caseStatus",
  "touched",
  "touchedTimeFix",
  "reason",
  "providerName",
  "timeSpent",
  "contacts",
  "lastWorkedDate",
  "lastWorkedByAgent",
];

/**
 * Build a lookup map of existing cases keyed by case ID.
 * Maps case ID → { firestoreId, preservedFields, fullCaseData }
 * This allows us to identify which cases to update vs. insert during upload.
 * @param {Array} existingDocs - Firestore snapshot docs from the cases collection
 * @returns {Map<string, Object>} Map of caseId → existing case info
 */
const buildExistingCasesMap = (existingDocs) => {
  const map = new Map();
  existingDocs.forEach((docSnap) => {
    const data = docSnap.data();
    if (!data.id) return; // skip cases without an ID
    
    // Extract agent-preserved fields (work that agents have done)
    const preserved = {};
    AGENT_PRESERVED_FIELDS.forEach((field) => {
      if (data[field] !== undefined) preserved[field] = data[field];
    });
    
    map.set(String(data.id), {
      firestoreId: docSnap.id,
      preservedFields: preserved,
      hasAgent: !!data.agent, // track if this case is assigned
    });
  });
  return map;
};

/**
 * Upload cases — merges new cases with existing ones instead of replacing.
 * - New case IDs → added to the collection
 * - Existing case IDs → updated with new file data, preserving agent work
 * - Cases NOT in the new file → retained (especially important for assigned cases)
 * 
 * Agent assignments and progress (status, notes, time, contacts) are preserved
 * so agents never lose their work when team lead uploads a new file.
 * Also saves to case history collection for historical tracking.
 * 
 * @param {Array} cases - Array of case objects from the uploaded Excel file
 * @param {Array} headers - Column headers from the Excel file
 */
export const uploadCases = async (cases, headers = []) => {
  const colRef = collection(db, CASES_COLLECTION);

  // Step 1: Build a map of all existing cases
  const existingSnapshot = await getDocs(colRef);
  const existingCasesMap = buildExistingCasesMap(existingSnapshot.docs);

  // Step 2: Save column headers to meta document
  await setDoc(doc(db, META_COLLECTION, META_DOC_ID), {
    headers,
    updatedAt: serverTimestamp(),
  });

  // Step 3: Process cases from the file — update existing or insert new
  // Generate uploadId for this batch (used to link to history records)
  const uploadId = `upload_${Date.now()}`;
  const uploadedAt = serverTimestamp();
  let batch = writeBatch(db);
  let count = 0;
  
  // Track cases that will be saved to agentCases collection (pre-assigned in Excel)
  const preAssignedCases = [];

  for (let i = 0; i < cases.length; i++) {
    const newCase = cases[i];
    const caseId = String(newCase.id);
    const existing = existingCasesMap.get(caseId);

    if (existing) {
      // ── Update existing case ──
      // Preserve agent work fields, but update file data
      const docRef = doc(db, CASES_COLLECTION, existing.firestoreId);
      
      // Merge logic: agent fields from existing case take precedence
      // unless the new file explicitly sets an agent value
      const preservedFields = !newCase.agent && existing.hasAgent
        ? existing.preservedFields
        : {};
      
      const finalCase = {
        ...newCase,
        ...preservedFields, // agent work wins over Excel data
        rowIndex: i, // use file position for consistent ordering
        uploadId,
        uploadedAt,
      };
      
      batch.set(docRef, finalCase, { merge: true });
      
      // If case has an agent (from file or preserved), track for agentCases
      if (finalCase.agent) {
        preAssignedCases.push({ ...finalCase, firestoreId: existing.firestoreId });
      }
    } else {
      // ── Insert new case ──
      const docRef = doc(colRef);
      const finalCase = {
        ...newCase,
        rowIndex: i, // use file position for consistent ordering
        uploadId,
        uploadedAt,
      };
      
      batch.set(docRef, finalCase);
      
      // If new case has an agent pre-assigned in Excel, track for agentCases
      if (newCase.agent) {
        preAssignedCases.push({ ...finalCase, firestoreId: docRef.id });
      }
    }
    
    count++;
    
    // Firestore batch limit is 500 operations
    if (count === 500) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }

  if (count > 0) await batch.commit();

  // Step 4: Save pre-assigned cases to agentCases collection
  // This ensures agents see cases that were already assigned in the Excel file
  if (preAssignedCases.length > 0) {
    await saveAgentCases(preAssignedCases);
  }

  // Step 5: Append to leadCaseHistory collection (accumulates across uploads)
  await saveCasesToHistory(cases, headers, uploadId);
};

/**
 * Real-time subscription to all cases + headers.
 * Subscribes to both the cases collection and the meta document so that
 * header changes (e.g. after a manual case or Excel upload) are always
 * reflected without a page refresh.
 * @param {Function} callback - Called with { cases, headers } on every change
 * @returns {Function} Unsubscribe function to call on component unmount
 */
export const subscribeCases = (callback) => {
  const casesQ = query(collection(db, CASES_COLLECTION), orderBy("rowIndex", "asc"));
  const metaRef = doc(db, META_COLLECTION, META_DOC_ID);

  let latestHeaders = [];
  let latestCases = [];
  let initialized = false;

  const fireCallback = () => {
    if (!initialized) return; // wait until both listeners have fired at least once
    // Strip blank/whitespace-only headers that may have been stored by older uploads
    const cleanHeaders = latestHeaders.filter((h) => String(h ?? "").trim() !== "");
    callback({
      cases: sanitizeCasesFromFirestore(latestCases, cleanHeaders),
      headers: cleanHeaders,
    });
  };

  // Subscribe to meta changes so headers stay fresh
  const unsubMeta = onSnapshot(metaRef, (snap) => {
    latestHeaders = snap.exists() ? (snap.data().headers ?? []) : [];
    if (initialized) fireCallback();
  });

  // Subscribe to cases collection
  const unsubCases = onSnapshot(casesQ, (snapshot) => {
    latestCases = snapshot.docs.map((docSnap) => ({
      firestoreId: docSnap.id,
      ...docSnap.data(),
    }));
    initialized = true;
    fireCallback();
  });

  return () => {
    unsubMeta();
    unsubCases();
  };
};

/**
 * Add a single manually-created case to the main cases collection.
 * If saveHeaders is true, the provided headers are also persisted to the
 * meta document (used when the first manual case is added without any prior
 * Excel upload so that subsequent page loads pick up the correct schema).
 * @param {Object} caseObj - The case object to save (with _raw, id, etc.)
 * @param {Array}  headers - Column header strings to use for this case
 * @param {number} rowIndex - Row position in the table (append at end)
 * @param {boolean} saveHeaders - Whether to persist headers to meta
 */
export const addManualCase = async (caseObj, headers, rowIndex, saveHeaders = false) => {
  const colRef = collection(db, CASES_COLLECTION);
  const uploadId = `manual_${Date.now()}`;
  const docRef = doc(colRef);

  if (saveHeaders && headers && headers.length > 0) {
    await setDoc(doc(db, META_COLLECTION, META_DOC_ID), {
      headers,
      updatedAt: serverTimestamp(),
    });
  }

  await setDoc(docRef, {
    ...caseObj,
    rowIndex,
    uploadId,
    uploadedAt: serverTimestamp(),
    isManual: true,
  });

  // Record in history so the history view stays complete
  await saveCasesToHistory([caseObj], headers ?? [], uploadId);
};

/**
 * Delete all cases from the main cases collection
 * Used for resetting/clearing data
 */
export const clearAllCases = async () => {
  const snapshot = await getDocs(collection(db, CASES_COLLECTION));
  const batch = writeBatch(db);
  snapshot.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
};

/**
 * Submit a help request from an agent
 * @param {Object} params - Request parameters
 * @param {string} params.caseId - The case ID
 * @param {string} params.firestoreId - The Firestore document ID
 * @param {string} params.reason - Reason for help request
 * @param {string} params.agentUsername - Username of requesting agent
 */
export const submitHelpRequest = async ({ caseId, firestoreId, reason, agentUsername }) => {
  const ref = doc(collection(db, "helpRequests"));
  await setDoc(ref, {
    caseId,
    caseFirestoreId: firestoreId,
    reason,
    agentUsername,
    status: "pending",
    read: false,
    createdAt: serverTimestamp(),
  });
};

/**
 * Batch-update the agent field for a set of cases
 * When assigning cases, sets the assignedTime to current EST time and recalculates expectedTime
 * Also stamps assignedAt timestamp and saves to agentCases collection for tracking
 * @param {Array} updates - Array of update objects: [{ firestoreId, agentValue, updatedRaw, caseData }]
 */
export const updateCasesAgent = async (updates) => {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const currentESTTime = getCurrentESTTime();
  
  const casesToSave = [];
  const historyPayloads = [];

  updates.forEach(({ firestoreId, agentValue, updatedRaw, caseData }) => {
    const ref = doc(db, CASES_COLLECTION, firestoreId);
    
    const priority = caseData?.priority || "Standard";
    const newExpectedTime = computeExpectedTime(currentESTTime, priority);

    // Stamp assignedTime, timeFixEST, and expectedTime on the corresponding _raw headers.
    // touchedTimeFix is intentionally excluded — it is only set when an agent changes status.
    const finalRaw = { ...updatedRaw };
    Object.keys(finalRaw).forEach((header) => {
      const field = HEADER_MAP[normalise(header)];
      if (field === "assignedTime" || field === "timeFixEST") {
        finalRaw[header] = currentESTTime;
      } else if (field === "expectedTime") {
        finalRaw[header] = newExpectedTime;
      }
    });

    const updateData = {
      agent: agentValue,
      assignedTime: currentESTTime,
      timeFixEST: currentESTTime,
      expectedTime: newExpectedTime,
      _raw: finalRaw,
      assignedAt: now,
    };

    batch.update(ref, updateData);

    if (caseData && agentValue) {
      casesToSave.push({ ...caseData, agent: agentValue, assignedTime: currentESTTime, timeFixEST: currentESTTime, expectedTime: newExpectedTime, _raw: finalRaw });
    }

    // Collect history sync payload now so we don't re-derive it later
    historyPayloads.push({
      firestoreId,
      payload: { agent: agentValue, assignedTime: currentESTTime, timeFixEST: currentESTTime, expectedTime: newExpectedTime, _raw: finalRaw },
    });
  });

  await batch.commit();

  if (casesToSave.length > 0) {
    await saveAgentCases(casesToSave);
  }

  await Promise.all(
    historyPayloads.map(({ firestoreId, payload }) =>
      syncLeadHistoryUpdate(firestoreId, payload)
    )
  );
};

/**
 * Update the caseStatus field for a single case.
 * Records touched time history for every status change and updates touched fields.
 * @param {string} firestoreId - The Firestore document ID
 * @param {string} newStatus - The new status value
 */
export const updateCaseStatus = async (firestoreId, newStatus) => {
  const ref = doc(db, CASES_COLLECTION, firestoreId);
  
  // First, get the current document to access _raw and current status
  const docSnap = await getDoc(ref);
  if (!docSnap.exists()) {
    throw new Error("Case not found");
  }
  
  const currentData = docSnap.data();
  const existingRaw = currentData._raw || {};
  const currentTATStatus = currentData.status || "Not Met";
  const previousStatus = currentData.caseStatus || CASE_STATUSES.UNTOUCHED;
  
  // Calculate the new TAT status based on the new caseStatus
  const newTATStatus = getTATDisplayValue(currentTATStatus, newStatus);
  
  // Get current EST time for touched fields
  const currentESTTime = getCurrentESTTime();
  
  const updateData = { 
    caseStatus: newStatus,
    status: newTATStatus,
  };
  
  // Only set touched and touchedTimeFix if this is the FIRST time the case is being touched
  // (i.e., changing from Untouched to any other status)
  const isFirstTouch = previousStatus === CASE_STATUSES.UNTOUCHED && newStatus !== CASE_STATUSES.UNTOUCHED;
  const hasNoTouchedTime = !currentData.touched || !currentData.touchedTimeFix;
  
  if (isFirstTouch || hasNoTouchedTime) {
    updateData.touched = currentESTTime;
    updateData.touchedTimeFix = currentESTTime;
  }
  
  // Update the _raw object to ensure the values appear in the table
  const updatedRaw = { ...existingRaw };
  
  // Update all header variations for touched fields (only on first touch)
  if (isFirstTouch || hasNoTouchedTime) {
    Object.keys(updatedRaw).forEach((header) => {
      const normalized = header.toLowerCase().trim().replace(/\s+/g, " ");
      if (
        normalized.includes("touched") && 
        !normalized.includes("fix") &&
        normalized !== "touchedtimefix"
      ) {
        updatedRaw[header] = currentESTTime;
      } else if (
        normalized.includes("touched") && 
        normalized.includes("fix")
      ) {
        updatedRaw[header] = currentESTTime;
      }
    });
  }
  
  // Update the status field in _raw for all headers that map to "status"
  Object.keys(updatedRaw).forEach((header) => {
    const field = HEADER_MAP[normalise(header)];
    if (field === "status") {
      updatedRaw[header] = newTATStatus;
    }
  });
  updateData._raw = updatedRaw;
  
  await setDoc(ref, updateData, { merge: true });
  
  // Record touched time history for this status change
  // Extract case number from _raw data
  const caseNumberHeader = Object.keys(updatedRaw).find(
    (header) => HEADER_MAP[normalise(header)] === "id"
  );
  const caseNumber = caseNumberHeader ? updatedRaw[caseNumberHeader] : "Unknown";
  
  // Record touched time history if status changed
  if (previousStatus !== newStatus) {
    try {
      await recordTouchedTime({
        caseFirestoreId: firestoreId,
        caseNumber,
        previousStatus,
        newStatus,
      });
    } catch (error) {
      console.error("Error recording touched time:", error);
      // Don't throw - continue with the status update even if history recording fails
    }
  }
  
  // Sync to agentCases collection
  await syncCaseUpdateToAgentCases(firestoreId, updateData);
  // Sync to leadCaseHistory collection
  await syncLeadHistoryUpdate(firestoreId, updateData);
};

/**
 * Update the reason field for a single case
 * @param {string} firestoreId - The Firestore document ID
 * @param {string} reason - The reason text
 */
export const updateCaseReason = async (firestoreId, reason) => {
  const ref = doc(db, CASES_COLLECTION, firestoreId);
  const updateData = { reason: reason || "" };
  await setDoc(ref, updateData, { merge: true });
  
  // Sync to agentCases collection
  await syncCaseUpdateToAgentCases(firestoreId, updateData);
  // Sync to leadCaseHistory collection
  await syncLeadHistoryUpdate(firestoreId, updateData);
};

/**
 * Update the provider name field for a single case
 * @param {string} firestoreId - The Firestore document ID
 * @param {string} providerName - The provider name
 */
export const updateProviderName = async (firestoreId, providerName) => {
  const ref = doc(db, CASES_COLLECTION, firestoreId);
  const updateData = { providerName: providerName || "" };
  await setDoc(ref, updateData, { merge: true });
  
  // Sync to agentCases collection
  await syncCaseUpdateToAgentCases(firestoreId, updateData);
  // Sync to leadCaseHistory collection
  await syncLeadHistoryUpdate(firestoreId, updateData);
};

/**
 * Increment the time spent on a case (in seconds)
 * Uses Firestore increment for atomic updates.
 * Also updates the durations collection for today and agent-specific duration.
 * When a case is worked on for the first time today, it increments the case count.
 * When an agent works on a case for the first time today, it increments their case count.
 * @param {string} firestoreId - The Firestore document ID
 * @param {number} seconds - Number of seconds to add
 */
export const updateTimeSpent = async (firestoreId, seconds) => {
  const ref = doc(db, CASES_COLLECTION, firestoreId);
  
  // First, get the case to find the agent and check if worked on today
  const caseSnap = await getDoc(ref);
  const caseData = caseSnap.data();
  
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  // Check if this case was already worked on today
  const isFirstTimeToday = !caseData.lastWorkedDate || caseData.lastWorkedDate !== todayStr;
  
  // Check if this agent worked on this case today
  const agentWorkKey = `${todayStr}_${caseData.agent}`;
  const isFirstTimeForAgentToday = !caseData.lastWorkedByAgent || caseData.lastWorkedByAgent !== agentWorkKey;
  
  // Update the case with new time spent and tracking fields
  await updateDoc(ref, {
    timeSpent: increment(seconds),
    lastWorkedDate: todayStr,
    lastWorkedByAgent: agentWorkKey,
  });
  
  // Update today's duration in the durations collection
  // If this is the first time working on this case today, increment case count
  await updateTodayDuration(seconds, isFirstTimeToday ? 1 : 0);

  // Update agent-specific duration if agent is assigned
  if (caseData && caseData.agent) {
    // If this is the first time this agent worked on this case today, increment their case count
    await recordAgentDuration(caseData.agent, todayStr, seconds, isFirstTimeForAgentToday ? 1 : 0);
  }
  
  // Get the updated timeSpent value to sync to agentCases
  const updatedCase = await getDoc(ref);
  const updatedTimeSpent = updatedCase.data()?.timeSpent || 0;
  
  // Sync timeSpent to agentCases collection
  await syncCaseUpdateToAgentCases(firestoreId, { 
    timeSpent: updatedTimeSpent,
    lastWorkedDate: todayStr,
    lastWorkedByAgent: agentWorkKey,
  });
  // Sync timeSpent to leadCaseHistory collection
  await syncLeadHistoryUpdate(firestoreId, {
    timeSpent: updatedTimeSpent,
    lastWorkedDate: todayStr,
    lastWorkedByAgent: agentWorkKey,
  });
};

/**
 * Update the contacts object for a single case
 * Contains provider, member, and adjuster contact tracking
 * @param {string} firestoreId - The Firestore document ID
 * @param {Object} contacts - Object with provider, member, adjuster properties
 *   Each contact has: { contacted: "Yes"|"No"|"", dateTime: ISO string }
 */
export const updateContacts = async (firestoreId, contacts) => {
  const ref = doc(db, CASES_COLLECTION, firestoreId);
  const updateData = { contacts: contacts || {} };
  await setDoc(ref, updateData, { merge: true });
  
  // Sync to agentCases collection
  await syncCaseUpdateToAgentCases(firestoreId, updateData);
  // Sync to leadCaseHistory collection
  await syncLeadHistoryUpdate(firestoreId, updateData);
};
