import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import ApricusLogo from "./assets/ApricusLogo.png";
import DashboardAgentNeedHelp from "./components/DashboardAgentNeedHelp";
import MyRequests from "./components/MyRequests";
import Sidebar from "./components/Sidebar";
import DashboardHeader from "./components/DashboardHeader";
import LoadingSpinner from "./components/LoadingSpinner";
import { subscribeCases, submitHelpRequest, updateCaseStatus, updateCaseReason, updateProviderName, updateTimeSpent, updateContacts } from "./api/casesAPI";
import { subscribeAgentCases } from "./api/agentCasesAPI";
import { subscribeAgentHelpRequests } from "./api/helpRequestsAPI";
import { getUserByUsername } from "./api/usersAPI";
import { HEADER_MAP, normalise } from "./utils/excelParser";
import { getCurrentESTTime, isWithinDateRange } from "./utils/timeUtils";
import CaseFilters from "./components/CaseFilters";
import { getCasesNeedingNotification } from "./utils/notificationUtils";
import DashboardAgentChart from "./components/DashboardAgentChart";
import SearchBar from "./components/SearchBar";
import RowsPerPageSelector from "./components/RowsPerPageSelector";
import CaseStatusDropdown from "./components/CaseStatusDropdown";
import ReasonCell from "./components/ReasonCell";
import ReasonModal from "./components/ReasonModal";
import ProviderNameCell from "./components/ProviderNameCell";
import ContactSummary from "./components/ContactSummary";
import ContactDetailsGrid from "./components/ContactDetailsGrid";
import TimeLogger, { hasActiveTimer } from "./components/TimeLogger";
import TouchedTimeHistory from "./components/TouchedTimeHistory";
import useSearch from "./hooks/useSearch";
import { CASE_STATUSES, shouldRowBeGreen, getTATDisplayValue } from "./constants/caseStatus";
import "./DashboardAgent.css";
import "./components/MyRequests.css";

// ─── Module-level constants ────────────────────────────────────────────────────
const NOTIFICATION_SOUND =
  "data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZijcIF2m98OScTgwPUKfj8LZjHAY4ktjyzXksBS";

const paginate = (items, page, itemsPerPage) => {
  const start = (page - 1) * itemsPerPage;
  return items.slice(start, start + itemsPerPage);
};

function DashboardAgent({ username, onLogout }) {
  // ── View & UI State ───────────────────────────────────────────────────────────
  const [activeView, setActiveView] = useState("cases");
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);
  const [summaryCasesPage, setSummaryCasesPage] = useState(1);
  const [caseTablePage, setCaseTablePage] = useState(1);
  const [summaryCasesItemsPerPage, setSummaryCasesItemsPerPage] = useState(10);
  const [caseTableItemsPerPage, setCaseTableItemsPerPage] = useState(10);
  const [dateRange, setDateRange] = useState("today");
  const [isLoading, setIsLoading] = useState(true);
  
  // ── Expandable rows state ─────────────────────────────────────────────────
  const [expandedRows, setExpandedRows] = useState({});

  // ── Live case data from Firestore ─────────────────────────────────────────
  const [allCases, setAllCases] = useState([]);
  const [caseHeaders, setCaseHeaders] = useState([]);
  const [agentName, setAgentName] = useState("");
  // Cumulative history of all cases ever assigned to this agent (agentCaseHistory collection)
  const [agentCases, setAgentCases] = useState([]);

  // ── Notification & modal state ────────────────────────────────────────────
  const [urgentCases, setUrgentCases] = useState([]);  // cases 30 min before deadline
  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);

  // ── Other ─────────────────────────────────────────────────────────────────
  const [isNeedHelpOpen, setIsNeedHelpOpen] = useState(false);
  const [helpPreSelectedCaseId, setHelpPreSelectedCaseId] = useState("");

  // ── Reason Modal ──────────────────────────────────────────────────────────
  const [reasonModalOpen, setReasonModalOpen] = useState(false);
  const [reasonModalCase, setReasonModalCase] = useState(null);


  // ── My Requests ───────────────────────────────────────────────────────────
  const [myRequests, setMyRequests] = useState([]);
  const [replyToast, setReplyToast] = useState(null); // { caseNumber, repliedBy, reply }
  const [unreadReplies, setUnreadReplies] = useState(0);
  // null = not yet initialised; Set<string> = request IDs that already had a reply
  const knownRepliedIdsRef = useRef(null);

  // ── Refs ──────────────────────────────────────────────────────────────────
  const agentNameRef = useRef("");
  // Track which cases have already been notified (30-min deadline warning)
  const notifiedCaseIdsRef = useRef(new Set());
  const audioRef = useRef(null);
  const soundIntervalRef = useRef(null);
  const checkIntervalRef = useRef(null);

  // ── Audio helpers ─────────────────────────────────────────────────────────
  const stopAudio = useCallback(() => {
    if (soundIntervalRef.current) {
      clearInterval(soundIntervalRef.current);
      soundIntervalRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, []);

  const startAudio = useCallback(() => {
    stopAudio();
    const audio = new Audio(NOTIFICATION_SOUND);
    audio.volume = 0.7;
    audio.play().catch(() => {});
    soundIntervalRef.current = setInterval(() => {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }, 2000);
    audioRef.current = audio;
  }, [stopAudio]);

  // ── Cleanup audio on unmount ──────────────────────────────────────────────
  useEffect(() => () => stopAudio(), [stopAudio]);

  // Resolve agent display name first, THEN subscribe so the filter is never
  // run with an empty name on the initial Firestore snapshot.
  useEffect(() => {
    let unsub = () => {};

    const init = async () => {
      try {
        const user = await getUserByUsername(username);
        const name = user?.name ?? username;
        agentNameRef.current = name;
        setAgentName(name);
      } catch {
        agentNameRef.current = username;
        setAgentName(username);
      }

      unsub = subscribeCases(({ cases, headers }) => {
        setAllCases(cases);
        setCaseHeaders(headers);
        setIsLoading(false);
      });
    };

    init();
    return () => unsub();
  }, [username]);

  // ── Subscribe to cumulative agent case history (agentCaseHistory collection) ────
  // Persists across file uploads so My Cases Summary never clears on re-upload.
  useEffect(() => {
    if (!agentName) return;
    const unsub = subscribeAgentCases(agentName, ({ cases }) => {
      setAgentCases(cases);
    });
    return () => unsub();
  }, [agentName]);

  // ── Subscribe to this agent's help requests in real-time ──────────────────
  useEffect(() => {
    if (!username) return;
    const unsub = subscribeAgentHelpRequests(username, (requests) => {
      setMyRequests(requests);

      // Detect brand-new replies (status flipped to "replied" or "reassigned")
      const replied = requests.filter(
        (r) => r.status === "replied" || r.status === "reassigned"
      );

      if (knownRepliedIdsRef.current === null) {
        // First load — baseline, no toast
        knownRepliedIdsRef.current = new Set(replied.map((r) => r.id));
        return;
      }

      const incoming = replied.filter(
        (r) => !knownRepliedIdsRef.current.has(r.id)
      );

      if (incoming.length > 0) {
        knownRepliedIdsRef.current = new Set(replied.map((r) => r.id));
        setReplyToast(incoming[0]);
        setUnreadReplies((prev) => prev + incoming.length);
      }
    });
    return () => unsub();
  }, [username]);

  // Cases assigned to this agent — filter by top-level `agent` field
  // (written by team lead via updateCasesAgent). Also falls back to checking
  // the _raw agent column so the filter always uses the correct name.
  const effectiveName = agentName || agentNameRef.current;
  const myCases = useMemo(() => {
    return effectiveName
      ? allCases.filter((c) => {
          if (c.agent && c.agent === effectiveName) return true;
          // Fallback: check _raw agent column
          const agentHeaderKey = caseHeaders.find(
            (h) => HEADER_MAP[normalise(h)] === "agent"
          );
          return agentHeaderKey
            ? (c._raw?.[agentHeaderKey] ?? "") === effectiveName
            : false;
        })
      : [];
  }, [effectiveName, allCases, caseHeaders]);

  // Shared filter: search across all _raw values
  const rawFilter = (item, search) =>
    Object.values(item._raw ?? {}).some((v) =>
      String(v).toLowerCase().includes(search)
    );

  // Search for Case Table (My Cases view)
  const caseTableSearch = useSearch(myCases, rawFilter);

  // My Cases Summary — filter agentCases by the selected date range first,
  // using the "Date" column value (MM/DD/YYYY string) on each case.
  const filteredAgentCases = useMemo(() => {
    if (dateRange === "today" && agentCases.length === 0) return agentCases;
    return agentCases.filter((caseItem) => {
      if (!caseItem.date) return true; // no date column — include by default
      const parsed = new Date(caseItem.date);
      if (isNaN(parsed.getTime())) return true;
      return isWithinDateRange(parsed, dateRange);
    });
  }, [agentCases, dateRange]);

  // Text search applied on top of the date-filtered summary data.
  const summarySearch = useSearch(filteredAgentCases, rawFilter);

  const totalPages = (items, itemsPerPage) =>
    Math.max(1, Math.ceil(items.length / itemsPerPage));

  const chartData = myCases;

  const headingText =
    activeView === "summary"  ? "Summary"     :
    activeView === "requests" ? "My Requests" :
    "My Cases";

  // ── Check for cases 30 minutes before deadline → show modal + audio + toast ────────────
  const checkForUrgentCases = useCallback(() => {
    if (!effectiveName || myCases.length === 0 || caseHeaders.length === 0) return;

    const casesNeedingNotification = getCasesNeedingNotification(
      myCases,
      caseHeaders,
      notifiedCaseIdsRef.current
    );

    if (casesNeedingNotification.length > 0) {
      // Add these case IDs to the notified set
      casesNeedingNotification.forEach((c) => {
        notifiedCaseIdsRef.current.add(c.firestoreId);
      });

      setUrgentCases(casesNeedingNotification);
      setShowModal(true);
      setShowToast(true);

      startAudio();

      if ("Notification" in window) {
        Notification.requestPermission().then((perm) => {
          if (perm === "granted") {
            new Notification("You Have An Unfinished Case", {
              body: `${casesNeedingNotification.length} case(s) will reach deadline in 30 minutes!`,
              icon: "/EnlyteLogo.png",
              tag: "case-deadline",
            });
          }
        });
      }
    }
  }, [effectiveName, myCases, caseHeaders, startAudio]);

  // ── Periodic check for urgent cases (every 15 seconds) ────────────
  // ONLY notification trigger: checks for cases 30 minutes before expected deadline
  // No initial assignment notifications - only deadline-based warnings
  useEffect(() => {
    if (!effectiveName || myCases.length === 0) return;

    // Initial check when component loads or cases change
    checkForUrgentCases();

    // Set up interval to check every 15 seconds
    checkIntervalRef.current = setInterval(() => {
      checkForUrgentCases();
    }, 15000);

    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
    };
  }, [effectiveName, myCases, checkForUrgentCases]);

  // ── Stop audio when modal closes ──────────────────────────────────────────
  useEffect(() => {
    if (!showModal) stopAudio();
  }, [showModal, stopAudio]);

  // Cleanup check interval on unmount
  useEffect(() => {
    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
      }
    };
  }, []);

  // Only closeable via "In Progress" — no cancel / backdrop dismiss
  const handleModalInProgress = () => {
    setShowModal(false);
    setUrgentCases([]);
  };

  // Helper: resolve a _raw value by HEADER_MAP field type.
  // Returns "—" when the header is missing OR the stored value is empty.
  const getRawValue = (caseItem, fieldType) => {
    const key = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === fieldType);
    if (!key) return "—";
    const val = caseItem._raw?.[key];
    return (val !== undefined && val !== null && val !== "") ? String(val) : "—";
  };

  // Handle case status change
  const handleCaseStatusChange = async (firestoreId, newStatus) => {
    try {
      await updateCaseStatus(firestoreId, newStatus);
      
      // Update local state immediately
      setAllCases((prev) =>
        prev.map((c) => {
          if (c.firestoreId === firestoreId) {
            const currentESTTime = getCurrentESTTime();
            const previousStatus = c.caseStatus || CASE_STATUSES.UNTOUCHED;
            
            // Only update touched times if this is the first time the case is being touched
            const isFirstTouch = previousStatus === CASE_STATUSES.UNTOUCHED && newStatus !== CASE_STATUSES.UNTOUCHED;
            const hasNoTouchedTime = !c.touched || !c.touchedTimeFix;
            
            const updates = { 
              caseStatus: newStatus,
            };
            
            if (isFirstTouch || hasNoTouchedTime) {
              updates.touched = currentESTTime;
              updates.touchedTimeFix = currentESTTime;
              
              // Update the _raw object for real-time display in the table
              const touchedHeader = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "touched");
              const touchedTimeFixHeader = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "touchedTimeFix");
              
              if (touchedHeader || touchedTimeFixHeader) {
                updates._raw = { ...(c._raw || {}) };
                if (touchedHeader) {
                  updates._raw[touchedHeader] = currentESTTime;
                }
                if (touchedTimeFixHeader) {
                  updates._raw[touchedTimeFixHeader] = currentESTTime;
                }
              }
            }
            
            return { ...c, ...updates };
          }
          return c;
        })
      );
    } catch (err) {
      console.error("Failed to update case status:", err);
      alert("Failed to update status. Please try again.");
    }
  };

  // Handle reason modal open
  const handleOpenReasonModal = (caseItem) => {
    setReasonModalCase(caseItem);
    setReasonModalOpen(true);
  };

  // Handle reason save from modal
  const handleSaveReason = async (reason) => {
    if (!reasonModalCase) return;
    
    try {
      await updateCaseReason(reasonModalCase.firestoreId, reason);
      
      // Update local state immediately
      setAllCases((prev) =>
        prev.map((c) => 
          c.firestoreId === reasonModalCase.firestoreId 
            ? { ...c, reason }
            : c
        )
      );
    } catch (err) {
      console.error("Failed to update reason:", err);
      throw err;
    }
  };

  // Handle provider name change
  const handleProviderNameChange = async (firestoreId, providerName) => {
    try {
      await updateProviderName(firestoreId, providerName);
      
      // Update local state immediately
      setAllCases((prev) =>
        prev.map((c) => 
          c.firestoreId === firestoreId 
            ? { ...c, providerName }
            : c
        )
      );
    } catch (err) {
      console.error("Failed to update provider name:", err);
      throw err;
    }
  };

  // Handle contacts change (provider, member, adjuster)
  const handleContactsChange = async (firestoreId, contacts) => {
    try {
      await updateContacts(firestoreId, contacts);
      
      // Update local state immediately
      setAllCases((prev) =>
        prev.map((c) => 
          c.firestoreId === firestoreId 
            ? { ...c, contacts }
            : c
        )
      );
    } catch (err) {
      console.error("Failed to update contacts:", err);
      throw err;
    }
  };

  // Toggle expanded row
  const toggleExpandedRow = (caseId) => {
    setExpandedRows((prev) => ({
      ...prev,
      [caseId]: !prev[caseId]
    }));
  };

  // Handle time logging - saves to Firestore
  const handleLogTime = async (caseFirestoreId, seconds) => {
    try {
      await updateTimeSpent(caseFirestoreId, seconds);
      // Real-time update will reflect automatically via subscribeCases
    } catch (err) {
      console.error("Failed to log time:", err);
      alert("Failed to save time. Please try again.");
    }
  };

  // Format seconds to HH:MM:SS for display
  const formatTimeSpent = (totalSeconds) => {
    if (!totalSeconds) return "00:00:00";
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  };

  // Handle logout with timer check
  const handleLogout = async () => {
    const timerActive = await hasActiveTimer(username);
    if (timerActive) {
      const confirmed = window.confirm(
        "You have an active timer running. Logging out will save your progress, but make sure to finish and log your time when you return.\n\nDo you want to logout?"
      );
      if (!confirmed) return;
    }
    onLogout();
  };

  // Define menu items for sidebar
  const menuItems = [
    { id: "cases", label: "My Cases", icon: "▦", badge: 0 },
    { id: "summary", label: "Summary", icon: "📋", badge: 0 },
    { id: "requests", label: "My Requests", icon: "💬", badge: unreadReplies },
  ];

  // Handle view change from sidebar
  const handleViewChange = (viewId) => {
    setActiveView(viewId);
    if (viewId === "requests") {
      setUnreadReplies(0);
    }
  };

  // Auto-minimize sidebar on smaller screens
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setIsSidebarMinimized(true);
      } else {
        setIsSidebarMinimized(false);
      }
    };

    handleResize(); // Check on mount
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <div className="agent-dashboard">
      {isLoading && <LoadingSpinner />}
      <DashboardHeader
        logo={ApricusLogo}
        onToggleSidebar={() => setIsSidebarMinimized(!isSidebarMinimized)}
        isSidebarMinimized={isSidebarMinimized}
        username={username}
      />
      <div className={`agent-body ${isSidebarMinimized ? "agent-body--sidebar-minimized" : ""}`}>
        <Sidebar
          menuItems={menuItems}
          activeView={activeView}
          onViewChange={handleViewChange}
          onLogout={handleLogout}
          isMinimized={isSidebarMinimized}
        />
        <main className="agent-main">
          <div className="agent-content">
            <h1 className="agent-title">{headingText}</h1>
            {activeView === "requests" ? (
              <section className="tl-tile tl-table-tile">
                <div className="tl-tile-header">
                  <h2 className="tl-tile-title">My Help Requests</h2>
                  <span style={{ fontSize: "13px", color: "#94a3b8" }}>
                    {myRequests.length} request{myRequests.length !== 1 ? "s" : ""}
                  </span>
                </div>
                <MyRequests requests={myRequests} />
              </section>
            ) : activeView === "summary" ? (
              <>
                <DashboardAgentChart data={chartData} />
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">My Cases Summary</h2>
                  </div>
                  <CaseFilters
                    dateRange={dateRange}
                    onDateRangeChange={(range) => {
                      setDateRange(range);
                      setSummaryCasesPage(1);
                    }}
                  />
                  <SearchBar
                    value={summarySearch.searchText}
                    onChange={(val) => { summarySearch.setSearchText(val); setSummaryCasesPage(1); }}
                    placeholder="Search cases..."
                  />
                  <div className="tl-table-wrap">
                    <table className="tl-table">
                      <thead>
                        <tr>
                          {caseHeaders.map((header) => (
                            <th key={header}>{header}</th>
                          ))}
                          <th>Status</th>
                          <th>Provider Name</th>
                          <th>Reason</th>
                          <th>Time Spent</th>
                          <th>Contacts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summarySearch.filteredData.length === 0 ? (
                          <tr>
                            <td
                              colSpan={caseHeaders.length + 5 || 13}
                              style={{ textAlign: "center", padding: "40px", color: "#999", fontStyle: "italic" }}
                            >
                              {agentCases.length === 0 ? "No cases assigned to you yet." : "No matching cases found."}
                            </td>
                          </tr>
                        ) : (
                          paginate(summarySearch.filteredData, summaryCasesPage, summaryCasesItemsPerPage).map((caseItem) => (
                            <>
                              <tr
                                key={caseItem.firestoreId}
                                className={`tl-row ${
                                  shouldRowBeGreen(caseItem.status, caseItem.caseStatus) ? "tl-row--met" : "tl-row--missed"
                                }`}
                              >
                                {caseHeaders.map((header) => {
                                  const fieldType = HEADER_MAP[normalise(header)];
                                  const isStatusCol = fieldType === "status";
                                  const isTouchedCol = fieldType === "touched";
                                  const isTouchedTimeFixCol = fieldType === "touchedTimeFix";
                                  
                                  // For touched columns, show history dropdown
                                  if (isTouchedCol) {
                                    const currentTouchedTime = caseItem._raw?.[header] ?? "";
                                    return (
                                      <td key={header}>
                                        <TouchedTimeHistory
                                          caseFirestoreId={caseItem.firestoreId}
                                          currentTouchedTime={currentTouchedTime}
                                          caseId={caseItem.id}
                                        />
                                      </td>
                                    );
                                  }
                                  
                                  // For touchedTimeFix, display value but no history
                                  if (isTouchedTimeFixCol) {
                                    const displayValue = caseItem._raw?.[header] ?? "";
                                    return (
                                      <td key={header}>
                                        {displayValue || "—"}
                                      </td>
                                    );
                                  }
                                  
                                  // For status column, show Met/Not Met
                                  const displayValue = isStatusCol 
                                    ? getTATDisplayValue(caseItem.status, caseItem.caseStatus)
                                    : (caseItem._raw?.[header] ?? "");
                                  
                                  return (
                                    <td
                                      key={header}
                                      className={isStatusCol ? `tl-status ${displayValue === "Met" ? "tl-status--met" : "tl-status--missed"}` : ""}
                                    >
                                      {displayValue}
                                    </td>
                                  );
                                })}
                                {/* Status, Provider Name, and Reason are read-only in Summary. Edit them in My Cases. */}
                                <td>{caseItem.caseStatus || CASE_STATUSES.UNTOUCHED}</td>
                                <td>{caseItem.providerName || "—"}</td>
                                <td className="agent-reason-format">{caseItem.reason || "—"}</td>
                                <td style={{ fontFamily: "'Courier New', monospace", fontSize: "13px", fontWeight: "500" }}>
                                  {formatTimeSpent(caseItem.timeSpent || 0)}
                                </td>
                                <td>
                                  <ContactSummary
                                    contacts={caseItem.contacts || {}}
                                    isExpanded={expandedRows[caseItem.firestoreId]}
                                    onToggle={() => toggleExpandedRow(caseItem.firestoreId)}
                                    caseId={caseItem.id}
                                  />
                                </td>
                              </tr>
                              {/* Expanded row for contact details */}
                              {expandedRows[caseItem.firestoreId] && (
                                <tr key={`${caseItem.firestoreId}-expanded`} className="tl-expanded-row">
                                  <td colSpan={caseHeaders.length + 5}>
                                    <ContactDetailsGrid
                                      contacts={caseItem.contacts || {}}
                                      onChange={(contacts) => handleContactsChange(caseItem.firestoreId, contacts)}
                                      readOnly={true}
                                      caseId={caseItem.id}
                                    />
                                  </td>
                                </tr>
                              )}
                            </>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="tl-pagination">
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setSummaryCasesPage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={summaryCasesPage === 1}
                    >
                      Previous
                    </button>
                    <span className="tl-pagination-info">
                      Page {summaryCasesPage} of {totalPages(summarySearch.filteredData, summaryCasesItemsPerPage)}
                    </span>
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setSummaryCasesPage((prev) => Math.min(totalPages(summarySearch.filteredData, summaryCasesItemsPerPage), prev + 1))
                      }
                      disabled={summaryCasesPage === totalPages(summarySearch.filteredData, summaryCasesItemsPerPage)}
                    >
                      Next
                    </button>
                    <RowsPerPageSelector
                      value={summaryCasesItemsPerPage}
                      onChange={(newValue) => {
                        setSummaryCasesItemsPerPage(newValue);
                        setSummaryCasesPage(1);
                      }}
                    />
                  </div>
                </section>
              </>
            ) : (
              <>
              <section className="tl-tile tl-table-tile">
                <div className="tl-tile-header">
                  <h2 className="tl-tile-title">Case Table</h2>
                  <button
                    className="tl-assign-button"
                    type="button"
                    style={{ background: "#dc2626" }}
                    onClick={() => setIsNeedHelpOpen(true)}
                  >
                    Need Help?
                  </button>
                </div>
                <SearchBar
                  value={caseTableSearch.searchText}
                  onChange={(val) => { caseTableSearch.setSearchText(val); setCaseTablePage(1); }}
                  placeholder="Search cases..."
                />
                <div className="tl-table-wrap">
                  <table className="tl-table">
                    <thead>
                      <tr>
                        {caseHeaders.map((header) => (
                          <th key={header}>{header}</th>
                        ))}
                        <th>Status</th>
                        <th>Provider Name</th>
                        <th>Reason</th>
                        <th>Time Spent</th>
                        <th>Contacts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {caseTableSearch.filteredData.length === 0 ? (
                        <tr>
                          <td
                            colSpan={caseHeaders.length + 5 || 13}
                            style={{ textAlign: "center", padding: "40px", color: "#999", fontStyle: "italic" }}
                          >
                            {myCases.length === 0 ? "No cases assigned to you yet." : "No matching cases found."}
                          </td>
                        </tr>
                      ) : (
                        paginate(caseTableSearch.filteredData, caseTablePage, caseTableItemsPerPage).map((caseItem) => {
                          return (
                            <>
                              <tr
                                key={caseItem.firestoreId}
                                className={`tl-row ${
                                  shouldRowBeGreen(caseItem.status, caseItem.caseStatus) ? "tl-row--met" : "tl-row--missed"
                                }`}
                              >
                                {caseHeaders.map((header) => {
                                  const fieldType = HEADER_MAP[normalise(header)];
                                  const isStatusCol = fieldType === "status";
                                  const isTouchedCol = fieldType === "touched";
                                  const isTouchedTimeFixCol = fieldType === "touchedTimeFix";
                                  
                                  // For touched columns, show history dropdown
                                  if (isTouchedCol) {
                                    const currentTouchedTime = caseItem._raw?.[header] ?? "";
                                    return (
                                      <td key={header}>
                                        <TouchedTimeHistory
                                          caseFirestoreId={caseItem.firestoreId}
                                          currentTouchedTime={currentTouchedTime}
                                          caseId={caseItem.id}
                                        />
                                      </td>
                                    );
                                  }
                                  
                                  // For touchedTimeFix, display value but no history
                                  if (isTouchedTimeFixCol) {
                                    const displayValue = caseItem._raw?.[header] ?? "";
                                    return (
                                      <td key={header}>
                                        {displayValue || "—"}
                                      </td>
                                    );
                                  }
                                  
                                  // For status column, show Met/Not Met
                                  const displayValue = isStatusCol 
                                    ? getTATDisplayValue(caseItem.status, caseItem.caseStatus)
                                    : (caseItem._raw?.[header] ?? "");
                                  
                                  return (
                                    <td
                                      key={header}
                                      className={isStatusCol ? `tl-status ${displayValue === "Met" ? "tl-status--met" : "tl-status--missed"}` : ""}
                                    >
                                      {displayValue}
                                    </td>
                                  );
                                })}
                                <td>
                                  <CaseStatusDropdown
                                    value={caseItem.caseStatus}
                                    onChange={(newStatus) => 
                                      handleCaseStatusChange(caseItem.firestoreId, newStatus)
                                    }
                                    caseId={caseItem.id}
                                  />
                                </td>
                                <td>
                                  <ProviderNameCell
                                    value={caseItem.providerName || ""}
                                    onChange={(providerName) => 
                                      handleProviderNameChange(caseItem.firestoreId, providerName)
                                    }
                                    caseId={caseItem.id}
                                  />
                                </td>
                                <td>
                                  <ReasonCell
                                    value={caseItem.reason || ""}
                                    onClick={() => handleOpenReasonModal(caseItem)}
                                  />
                                </td>
                                <td style={{ fontFamily: "'Courier New', monospace", fontSize: "13px", fontWeight: "500" }}>
                                  {formatTimeSpent(caseItem.timeSpent || 0)}
                                </td>
                                <td>
                                  <ContactSummary
                                    contacts={caseItem.contacts || {}}
                                    isExpanded={expandedRows[caseItem.firestoreId]}
                                    onToggle={() => toggleExpandedRow(caseItem.firestoreId)}
                                    caseId={caseItem.id}
                                  />
                                </td>
                              </tr>
                              {/* Expanded row for editable contact details */}
                              {expandedRows[caseItem.firestoreId] && (
                                <tr key={`${caseItem.firestoreId}-expanded`} className="tl-expanded-row">
                                  <td colSpan={caseHeaders.length + 5}>
                                    <ContactDetailsGrid
                                      contacts={caseItem.contacts || {}}
                                      onChange={(contacts) => handleContactsChange(caseItem.firestoreId, contacts)}
                                      readOnly={false}
                                      caseId={caseItem.id}
                                    />
                                  </td>
                                </tr>
                              )}
                            </>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="tl-pagination">
                  <button
                    className="tl-pagination-btn"
                    onClick={() =>
                      setCaseTablePage((prev) => Math.max(1, prev - 1))
                    }
                    disabled={caseTablePage === 1}
                  >
                    Previous
                  </button>
                  <span className="tl-pagination-info">
                    Page {caseTablePage} of {totalPages(caseTableSearch.filteredData, caseTableItemsPerPage)}
                  </span>
                  <button
                    className="tl-pagination-btn"
                    onClick={() =>
                      setCaseTablePage((prev) => Math.min(totalPages(caseTableSearch.filteredData, caseTableItemsPerPage), prev + 1))
                    }
                    disabled={caseTablePage === totalPages(caseTableSearch.filteredData, caseTableItemsPerPage)}
                  >
                    Next
                  </button>
                  <RowsPerPageSelector
                    value={caseTableItemsPerPage}
                    onChange={(newValue) => {
                      setCaseTableItemsPerPage(newValue);
                      setCaseTablePage(1);
                    }}
                  />
                </div>
              </section>
              {/* Time Logger Component */}
              <TimeLogger 
                cases={caseTableSearch.filteredData}
                onLogTime={handleLogTime}
                username={username}
              />
              </>
            )}
          </div>
        </main>
      </div>
      {showModal && urgentCases.length > 0 && (
        <div className="agent-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          {/* Backdrop is non-dismissible — only "In Progress" closes the modal */}
          <div className="agent-modal-backdrop" />
          <div className="agent-modal-card">
            <h2 className="agent-modal-title" id="modal-title">You have an unfinished case</h2>
            <p className="agent-modal-text">
              {urgentCases.length === 1 
                ? "You have 1 case that will reach its deadline in 30 minutes!" 
                : `You have ${urgentCases.length} cases that will reach their deadline in 30 minutes!`}
            </p>
            <div className="agent-modal-table">
              <div className="agent-modal-row agent-modal-row--header">
                <span>Case Number</span>
                <span>Expected Time (EST)</span>
                <span>Status</span>
                <span>Priority</span>
              </div>
              {urgentCases.map((caseItem) => {
                const caseNumber = getRawValue(caseItem, "id");
                const expectedTime = getRawValue(caseItem, "expectedTime");
                const priority = getRawValue(caseItem, "priority");
                const displayStatus = getTATDisplayValue(caseItem.status, caseItem.caseStatus);
                return (
                  <div className="agent-modal-row" key={caseItem.firestoreId}>
                    <span style={{ fontWeight: "600" }}>{caseNumber}</span>
                    <span style={{ color: "#dc2626", fontWeight: "600" }}>{expectedTime}</span>
                    <span className={`agent-modal-status ${displayStatus === "Met" ? "agent-modal-status--met" : "agent-modal-status--missed"}`}>
                      {caseItem.caseStatus || CASE_STATUSES.UNTOUCHED}
                    </span>
                    <span>{priority}</span>
                  </div>
                );
              })}
            </div>
            <div className="agent-modal-actions">
              <button
                className="agent-modal-button agent-modal-button--primary"
                type="button"
                onClick={handleModalInProgress}
              >
                Got It, Working On It
              </button>
              <button
                className="agent-modal-button agent-modal-button--secondary"
                type="button"
                onClick={() => {
                  const preId = urgentCases.length > 0 ? getRawValue(urgentCases[0], "id") : "";
                  handleModalInProgress();
                  setHelpPreSelectedCaseId(preId);
                  setIsNeedHelpOpen(true);
                }}
              >
                I Need Help
              </button>
            </div>
          </div>
        </div>
      )}
      <DashboardAgentNeedHelp
        isOpen={isNeedHelpOpen}
        onClose={() => {
          setIsNeedHelpOpen(false);
          setHelpPreSelectedCaseId("");
        }}
        caseData={myCases}
        caseHeaders={caseHeaders}
        preSelectedCaseId={helpPreSelectedCaseId}
        onSubmit={async ({ caseId, firestoreId, reason }) => {
          await submitHelpRequest({ caseId, firestoreId, reason, agentUsername: username });
        }}
      />
      {/* ── Reply toast ── */}
      {replyToast && (
        <div className="mr-reply-toast" role="alert">
          <div className="mr-reply-toast-header">
            <span className="mr-reply-toast-title">
              💬 Team Lead Replied
            </span>
          </div>
          <p className="mr-reply-toast-body">
            Reply received for case <strong>{replyToast.caseNumber || "—"}</strong>
            {replyToast.repliedBy ? ` from ${replyToast.repliedBy}` : ""}.
          </p>
          <button
            className="mr-reply-toast-action"
            type="button"
            onClick={() => {
              setReplyToast(null);
              setUnreadReplies(0);
              setActiveView("requests");
            }}
          >
            View My Requests
          </button>
        </div>
      )}
      {showToast && urgentCases.length > 0 && (
        <div className="agent-toast">
          <div className="agent-toast-content">
            <button
              className="agent-toast-close"
              type="button"
              onClick={() => setShowToast(false)}
              aria-label="Close"
            >
              ×
            </button>
            <h3 className="agent-toast-title">You have an unfinished case</h3>
            <p className="agent-toast-body">
              {urgentCases.length === 1
                ? `Case ${getRawValue(urgentCases[0], "id")} will reach its deadline in 30 minutes!`
                : `${urgentCases.length} cases will reach their deadline in 30 minutes!`}
            </p>
          </div>
        </div>
      )}
      {/* Reason Modal */}
      <ReasonModal
        isOpen={reasonModalOpen}
        onClose={() => setReasonModalOpen(false)}
        onSave={handleSaveReason}
        currentReason={reasonModalCase?.reason || ""}
        caseId={reasonModalCase?.id || ""}
        readOnly={false}
      />
    </div>
  );
}

export default DashboardAgent;
