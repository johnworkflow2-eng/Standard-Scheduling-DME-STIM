// helpRequestsAPI.js — Firestore CRUD for agent help requests
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  getDoc,
  serverTimestamp,
  query,
  orderBy,
  where,
  arrayUnion,
} from "firebase/firestore";
import { db } from "../firebase";

const COLLECTION = "helpRequests";

// ─────────────────────────────────────────────
// Helper: convert a Firestore doc snapshot to a
// plain object the UI can consume directly.
// currentUsername: (optional) If provided, the 'read' field will be true if
//                   this username is in the readBy array; otherwise always false
// ─────────────────────────────────────────────
export const mapDoc = (docSnap, currentUsername = null) => {
  const d = docSnap.data();
  const readBy = d.readBy ?? [];
  const isReadByCurrentUser = currentUsername ? readBy.includes(currentUsername) : false;
  
  return {
    id: docSnap.id,
    agent: d.agentUsername ?? "Unknown",
    caseNumber: d.caseId ?? "",
    caseFirestoreId: d.caseFirestoreId ?? "",
    reason: d.reason ?? "",
    status: d.status ?? "pending",
    read: isReadByCurrentUser,
    readBy: readBy,
    reply: d.reply ?? "",
    repliedBy: d.repliedBy ?? "",
    repliedAt: d.repliedAt?.toDate ? formatRelativeTime(d.repliedAt.toDate()) : "",
    reassignedTo: d.reassignedTo ?? "",
    reassignedAt: d.reassignedAt?.toDate ? formatRelativeTime(d.reassignedAt.toDate()) : "",
    time: d.createdAt?.toDate
      ? formatRelativeTime(d.createdAt.toDate())
      : "Just now",
    createdAt: d.createdAt,
  };
};

// Human-readable relative time ("5 mins ago", "2 hrs ago", etc.)
const formatRelativeTime = (date) => {
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min${mins > 1 ? "s" : ""} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs > 1 ? "s" : ""} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
};

// ─────────────────────────────────────────────
// Subscribe to help requests in real time.
// currentUsername: the team lead's username to determine read status
// Returns an unsubscribe function — call it on
// component unmount to avoid memory leaks.
//
// Usage:
//   const unsub = subscribeHelpRequests(username, (requests) => setHelpRequests(requests));
//   useEffect(() => () => unsub(), []);
// ─────────────────────────────────────────────
export const subscribeHelpRequests = (currentUsername, callback) => {
  const q = query(
    collection(db, COLLECTION),
    orderBy("createdAt", "desc"),
  );

  return onSnapshot(q, (snapshot) => {
    callback(snapshot.docs.map((doc) => mapDoc(doc, currentUsername)));
  });
};

// ─────────────────────────────────────────────
// Mark a help request as read by a specific team lead
// Adds the username to the readBy array (no-op if already present)
// ─────────────────────────────────────────────
export const markHelpRequestRead = async (helpRequestId, username) => {
  await updateDoc(doc(db, COLLECTION, helpRequestId), { 
    readBy: arrayUnion(username) 
  });
};

// ─────────────────────────────────────────────
// Send a reply from a team lead to an agent
// Marks as read by the replying team lead
// ─────────────────────────────────────────────
export const sendReply = async (helpRequestId, replyText, teamLeadUsername) => {
  await updateDoc(doc(db, COLLECTION, helpRequestId), {
    reply: replyText,
    repliedBy: teamLeadUsername ?? "Team Lead",
    repliedAt: serverTimestamp(),
    status: "replied",
    readBy: arrayUnion(teamLeadUsername ?? "Team Lead"),
  });
};

// ─────────────────────────────────────────────
// Reassign the case linked to a help request
// Updates both the help request and the actual case document
// Marks as read by the reassigning team lead
// ─────────────────────────────────────────────
export const reassignHelpRequestCase = async (helpRequestId, newAgent, teamLeadUsername) => {
  // First, get the help request to find the case Firestore ID
  const helpRequestRef = doc(db, COLLECTION, helpRequestId);
  const helpRequestSnap = await getDoc(helpRequestRef);
  
  if (!helpRequestSnap.exists()) {
    throw new Error("Help request not found");
  }
  
  const helpRequestData = helpRequestSnap.data();
  const caseFirestoreId = helpRequestData.caseFirestoreId;
  
  // Update the help request document
  await updateDoc(helpRequestRef, {
    reassignedTo: newAgent,
    reassignedAt: serverTimestamp(),
    status: "reassigned",
    readBy: arrayUnion(teamLeadUsername ?? "Team Lead"),
  });
  
  // If we have the case Firestore ID, update the case document as well
  if (caseFirestoreId) {
    const caseRef = doc(db, "cases", caseFirestoreId);
    const caseSnap = await getDoc(caseRef);
    
    if (caseSnap.exists()) {
      const caseData = caseSnap.data();
      
      // Get the meta document to find the actual agent header key
      const metaSnap = await getDoc(doc(db, "caseMeta", "schema"));
      const headers = metaSnap.exists() ? (metaSnap.data().headers ?? []) : [];
      
      // Find the agent header key from the Excel file
      const agentHeaderKey = headers.find((h) => {
        const normalized = h.toLowerCase().replace(/[^a-z0-9]/g, "");
        return normalized === "agent";
      }) || "Agent";
      
      const updatedRaw = { ...(caseData._raw || {}), [agentHeaderKey]: newAgent };
      
      await updateDoc(caseRef, {
        agent: newAgent,
        _raw: updatedRaw,
        assignedAt: serverTimestamp(),
      });
    }
  }
};

// ─────────────────────────────────────────────
// Subscribe to an AGENT's own help requests in
// real time, filtered by agentUsername.
// Detects new replies by tracking previous state.
// callback(requests: array) — called on every change.
// ─────────────────────────────────────────────
export const subscribeAgentHelpRequests = (agentUsername, callback) => {
  // Only filter by agentUsername — no orderBy on a different field, so no
  // composite index is needed. We sort client-side instead.
  const q = query(
    collection(db, COLLECTION),
    where("agentUsername", "==", agentUsername)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const docs = snapshot.docs
        .map((doc) => mapDoc(doc, null)) // Agents don't need per-user read status
        .sort((a, b) => {
          // newest first; fall back gracefully when createdAt is null (pending write)
          const tA = a.createdAt?.toDate?.()?.getTime() ?? 0;
          const tB = b.createdAt?.toDate?.()?.getTime() ?? 0;
          return tB - tA;
        });
      callback(docs);
    },
    (err) => {
      console.error("[subscribeAgentHelpRequests] Firestore error:", err.message);
    }
  );
};
