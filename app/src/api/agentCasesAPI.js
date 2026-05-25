// Agent Cases API — Firestore operations for agent-specific case assignments
import {
  collection,
  serverTimestamp,
  writeBatch,
  doc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  setDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import { sanitizeCasesFromFirestore } from "../utils/excelParser";

const AGENT_CASES_COLLECTION = "agentCaseHistory";
const META_COLLECTION = "caseMeta";
const META_DOC_ID = "schema";

/**
 * Save assigned cases to agent-specific collection
 * Each case assignment creates/updates a record for that agent
 * @param {Array} cases - Array of case objects assigned to agents
 */
export const saveAgentCases = async (cases) => {
  if (!cases || cases.length === 0) return;

  const colRef = collection(db, AGENT_CASES_COLLECTION);
  const assignedAt = serverTimestamp();

  let batch = writeBatch(db);
  let count = 0;

  for (let i = 0; i < cases.length; i++) {
    const caseItem = cases[i];
    
    // Create a document ID based on agent and case ID to avoid duplicates
    const docId = `${caseItem.agent}_${caseItem.id}`;
    const docRef = doc(colRef, docId);
    
    batch.set(
      docRef,
      {
        ...caseItem,
        assignedAt,
      },
      { merge: true } // Use merge to update if exists
    );
    
    count++;

    // Firestore batch limit is 500 operations
    if (count === 500) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }

  if (count > 0) await batch.commit();
};

/**
 * Sync case updates from main cases collection to agent cases collection
 * @param {string} firestoreId - The Firestore document ID from cases collection
 * @param {Object} updateData - Fields to update
 */
export const syncCaseUpdateToAgentCases = async (firestoreId, updateData) => {
  if (!firestoreId) return;
  
  try {
    // First get the case from main collection to find the case ID and agent
    const caseRef = doc(db, "cases", firestoreId);
    const caseSnap = await getDoc(caseRef);
    
    if (!caseSnap.exists()) return;
    
    const caseData = caseSnap.data();
    const caseId = caseData.id;
    const agent = caseData.agent;
    
    if (!caseId || !agent) return;
    
    // Update in agentCases collection
    const docId = `${agent}_${caseId}`;
    const agentCaseRef = doc(db, AGENT_CASES_COLLECTION, docId);
    
    // Check if the document exists
    const agentCaseSnap = await getDoc(agentCaseRef);
    if (agentCaseSnap.exists()) {
      await setDoc(agentCaseRef, updateData, { merge: true });
    }
  } catch (error) {
    console.error("Error syncing to agentCases:", error);
  }
};

/**
 * Subscribe to agent-specific cases in real-time
 * @param {string} agentName - The agent's name to filter cases
 * @param {Function} callback - Called with { cases, headers } on updates
 * @returns {Function} Unsubscribe function
 */
export const subscribeAgentCases = (agentName, callback) => {
  if (!agentName) {
    callback({ cases: [], headers: [] });
    return () => {};
  }

  const colRef = collection(db, AGENT_CASES_COLLECTION);
  const q = query(colRef, orderBy("assignedAt", "desc"));

  let latestHeaders = [];
  let unsubSnapshot = null;

  // Get headers from meta collection first
  getDoc(doc(db, META_COLLECTION, META_DOC_ID))
    .then((snap) => {
      latestHeaders = snap.exists() ? snap.data().headers ?? [] : [];
    })
    .catch(() => {})
    .finally(() => {
      unsubSnapshot = onSnapshot(q, (snapshot) => {
        // Filter cases for the specific agent
        const allCases = snapshot.docs.map((docSnap) => ({
          firestoreId: docSnap.id,
          ...docSnap.data(),
        }));
        
        const agentCases = allCases.filter(
          (c) => c.agent && c.agent.toLowerCase() === agentName.toLowerCase()
        );

        callback({
          cases: sanitizeCasesFromFirestore(agentCases, latestHeaders),
          headers: latestHeaders,
        });
      });
    });

  // Return an unsubscribe function that works whether the snapshot started yet or not
  return () => {
    if (unsubSnapshot) unsubSnapshot();
  };
};
