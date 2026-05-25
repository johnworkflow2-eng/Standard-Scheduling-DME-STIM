import { useState, useEffect, useMemo } from "react";
import ApricusLogo from "./assets/ApricusLogo.png";
import SearchBar from "./components/SearchBar";
import HelpRequestDetail from "./components/HelpRequestDetail";
import Sidebar from "./components/Sidebar";
import DashboardHeader from "./components/DashboardHeader";
import LoadingSpinner from "./components/LoadingSpinner";
import { PieChart, StatusSuccessRateChart, DurationPerDayChart, DurationPerAgentChart } from "./components/DashboardTeamLeadCharts";
import NotificationCarousel from "./components/NotificationCarousel";
import useSearch from "./hooks/useSearch";
import {
  getAllUsers,
  createUser,
  updateUser,
  deleteUser,
} from "./api/usersAPI";
import { uploadCases, subscribeCases, updateCasesAgent, clearAllCases } from "./api/casesAPI";
import { subscribeCaseHistory } from "./api/caseHistoryAPI";
import {
  subscribeHelpRequests,
  markHelpRequestRead,
  sendReply,
  reassignHelpRequestCase,
} from "./api/helpRequestsAPI";
import { subscribeLastNDaysDurations } from "./api/durationsAPI";
import { parseExcelFile, deriveAgentSummary, HEADER_MAP, normalise } from "./utils/excelParser";
import { exportCaseHistoryToCSV } from "./utils/csvExporter";
import { formatTimeSpent, isWithinDateRange } from "./utils/timeUtils";
import CaseFilters from "./components/CaseFilters";
import ClearDataButton from "./components/ClearDataButton";
import RowsPerPageSelector from "./components/RowsPerPageSelector";
import ManualAddCaseRow from "./components/ManualAddCaseRow";
import ContactSummary from "./components/ContactSummary";
import ContactDetailsGrid from "./components/ContactDetailsGrid";
import TouchedTimeHistory from "./components/TouchedTimeHistory";
import Alert from "./components/Alert";
import { CASE_STATUSES, shouldRowBeGreen, getTATDisplayValue } from "./constants/caseStatus";
import "./DashboardTeamLead.css";

function DashboardTeamLead({ username, onLogout }) {
  // View selection: controls Case Summary vs Case History panels.
  const [activeView, setActiveView] = useState("summary");
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);
  // Upload modal visibility state.
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  // Upload validation error message.
  const [uploadError, setUploadError] = useState("");
  // Store uploaded file.
  const [uploadedFile, setUploadedFile] = useState(null);
  // Track drag state for visual feedback.
  const [isDragging, setIsDragging] = useState(false);
  // Excel upload processing state.
  const [uploadLoading, setUploadLoading] = useState(false);
  const [casesLoading, setCasesLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [casesError, setCasesError] = useState("");
  // Manage User data list.
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  // Manage User form state.
  const [userForm, setUserForm] = useState({
    name: "",
    username: "",
    password: "",
    employeeNumber: "",
    role: "Agent",
  });
  // Manage User edit state.
  const [editingUserId, setEditingUserId] = useState(null);
  // Case selection state for Assign Case button.
  const [selectedCases, setSelectedCases] = useState({});
  // Assign Case modal state.
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState("");
  const [assignSuccessAlert, setAssignSuccessAlert] = useState(false);
  // Selected notification row for detail panel.
  const [selectedNotification, setSelectedNotification] = useState(null);
  // Live help requests from Firestore (replaces STATIC_NOTIFICATIONS)
  const [helpRequests, setHelpRequests] = useState([]);
  // Pagination states (case table shows all rows — no pagination needed)
  const [agentSummaryPage, setAgentSummaryPage] = useState(1);
  const [historyAgentPage, setHistoryAgentPage] = useState(1);
  const [historyCasePage, setHistoryCasePage] = useState(1);
  const [agentSummaryItemsPerPage, setAgentSummaryItemsPerPage] = useState(10);
  const [historyAgentItemsPerPage, setHistoryAgentItemsPerPage] = useState(10);
  const [historyCaseItemsPerPage, setHistoryCaseItemsPerPage] = useState(10);

  // Expandable rows state
  const [expandedRows, setExpandedRows] = useState({});
  
  // Case data state - starts empty until file is uploaded
  const [caseData, setCaseData] = useState([]);
  // Column headers derived from the uploaded Excel file
  const [caseHeaders, setCaseHeaders] = useState([]);
  // Duration data for the last 7 days from durations collection
  // Each entry contains: totalSeconds, totalCases, and averageSecondsPerCase
  const [durationData, setDurationData] = useState([]);

  // Subscribe to live help requests from Firestore on mount
  useEffect(() => {
    const unsub = subscribeHelpRequests(username, (requests) => setHelpRequests(requests));
    return () => unsub();
  }, [username]);

  // Subscribe to duration data for the last 7 days
  // Data includes totalSeconds, totalCases, and calculated averageSecondsPerCase
  useEffect(() => {
    const unsub = subscribeLastNDaysDurations(7, (durations) => {
      setDurationData(durations);
    });
    return () => unsub();
  }, []);

  // Load users from Firestore on mount
  useEffect(() => {
    const loadUsers = async () => {
      setUsersLoading(true);
      setUsersError("");
      try {
        const data = await getAllUsers();
        setUsers(data);
      } catch (err) {
        setUsersError("Failed to load users.");
        console.error(err);
      } finally {
        setUsersLoading(false);
      }
    };
    loadUsers();
  }, []);

  // Load cases from Firestore with real-time updates
  useEffect(() => {
    setCasesLoading(true);
    setCasesError("");
    
    const unsub = subscribeCases(({ cases, headers }) => {
      if (cases.length > 0) {
        setCaseData(cases);
        setCaseHeaders(headers);
        
        // Note: Duration tracking happens automatically in real-time
        // through updateTimeSpent -> recordAgentDuration in casesAPI
      }
      setCasesLoading(false);
    });

    return () => unsub();
  }, []);

  // Load case history from Firestore with real-time updates
  useEffect(() => {
    const unsub = subscribeCaseHistory(({ cases, headers }) => {
      setCaseHistoryData(cases);
      setCaseHistoryHeaders(headers);
    });

    return () => unsub();
  }, []);

  // Sidebar navigation handler.
  const handleSelectView = (view) => {
    setActiveView(view);
  };

  // Toggle expanded row
  const toggleExpandedRow = (caseId) => {
    setExpandedRows((prev) => ({
      ...prev,
      [caseId]: !prev[caseId]
    }));
  };

  // Page heading derived from current view.
  const headingText =
    activeView === "summary"
      ? "Case Summary"
      : activeView === "history"
        ? "Case History"
        : activeView === "notification"
          ? "Notifications"
          : "Manage User";

  // Excel file validation for upload modal.
  const validateAndSetFile = (file) => {
    if (!file) {
      setUploadError("");
      setUploadedFile(null);
      return;
    }

    const isExcel =
      file.type === "application/vnd.ms-excel" ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      /\.(xls|xlsx)$/i.test(file.name);

    if (!isExcel) {
      setUploadError("Only Excel files (.xls, .xlsx) are allowed.");
      setUploadedFile(null);
      return;
    }

    setUploadError("");
    setUploadedFile(file);
  };

  // Clear the selected file and reset the file input
  const handleRemoveFile = () => {
    setUploadedFile(null);
    setUploadError("");
    const input = document.querySelector(".tl-upload-input");
    if (input) input.value = "";
  };

  // Handle Upload File button click
  const handleOpenUploadModal = () => {
    setIsUploadOpen(true);
  };

  // Handle Excel file upload and save to Firestore
  const handleUploadSubmit = async () => {
    if (!uploadedFile) return;

    setUploadLoading(true);
    setUploadError("");
    
    try {
      const { cases, headers } = await parseExcelFile(uploadedFile);
      await uploadCases(cases, headers);
      
      // Real-time subscription will update automatically
      alert(
        `"${uploadedFile.name}" uploaded successfully!\n\n` +
        `${cases.length} case(s) processed:\n` +
        `- New cases have been added\n` +
        `- Existing cases updated while preserving agent assignments`
      );
      
      // Reset upload state and close modal
      handleRemoveFile();
      setIsUploadOpen(false);
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploadLoading(false);
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    validateAndSetFile(file);
    if (!file || uploadError) {
      event.target.value = "";
    }
  };

  // Drag and drop handlers
  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];
    validateAndSetFile(file);
  };

  // Manage User form field handler.
  const handleUserFieldChange = (event) => {
    const { name, value } = event.target;
    setUserForm((prev) => ({ ...prev, [name]: value }));
  };

  // Create or update a user.
  const handleSaveUser = async (event) => {
    event.preventDefault();
    const trimmedName = userForm.name.trim();
    const trimmedUsername = userForm.username.trim();
    const trimmedEmployeeNumber = userForm.employeeNumber.trim();
    if (!trimmedName || !trimmedUsername || !trimmedEmployeeNumber) return;
    if (!editingUserId && !userForm.password.trim()) return;

    setUsersError("");
    try {
      if (editingUserId) {
        const updateData = {
          name: trimmedName,
          username: trimmedUsername,
          employeeNumber: trimmedEmployeeNumber,
          role: userForm.role,
        };
        if (userForm.password.trim()) {
          updateData.password = userForm.password.trim();
        }
        await updateUser(editingUserId, updateData);
      } else {
        await createUser({
          name: trimmedName,
          username: trimmedUsername,
          password: userForm.password.trim(),
          employeeNumber: trimmedEmployeeNumber,
          role: userForm.role,
        });
      }
      const refreshed = await getAllUsers();
      setUsers(refreshed);
      setUserForm({ name: "", username: "", password: "", employeeNumber: "", role: "Agent" });
      setEditingUserId(null);
    } catch (err) {
      setUsersError(err.message || "Failed to save user.");
    }
  };

  // Populate form for editing.
  const handleEditUser = (user) => {
    setUserForm({
      name: user.name,
      username: user.username,
      password: "",
      employeeNumber: user.employeeNumber || "",
      role: user.role,
    });
    setEditingUserId(user.id);
  };

  // Remove a user row.
  const handleDeleteUser = async (userId) => {
    setUsersError("");
    try {
      await deleteUser(userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      if (editingUserId === userId) {
        setEditingUserId(null);
        setUserForm({ name: "", username: "", password: "", employeeNumber: "", role: "Agent" });
      }
    } catch (err) {
      setUsersError("Failed to delete user.");
    }
  };

  const handleCancelEdit = () => {
    setEditingUserId(null);
    setUserForm({ name: "", username: "", password: "", employeeNumber: "", role: "Agent" });
  };

  // Clear all case data from Firestore
  const handleClearData = async () => {
    try {
      await clearAllCases();
      setCaseData([]);
      setCaseHeaders([]);
      setSelectedCases({});
    } catch (err) {
      console.error("Failed to clear data:", err);
      throw err;
    }
  };

  const handleCaseToggle = (caseId) => {
    setSelectedCases((prev) => ({
      ...prev,
      [caseId]: !prev[caseId],
    }));
  };

  const hasSelectedCases = Object.values(selectedCases).some(Boolean);
  const availableAgents = users.filter((user) => user.role === "Agent");

  // Pagination helper functions
  const paginate = (items, page, itemsPerPage) => {
    const startIndex = (page - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return items.slice(startIndex, endIndex);
  };

  const totalPages = (items, itemsPerPage) => Math.ceil(items.length / itemsPerPage);

  // Agent summary: auto-derived from current case data
  const agentSummaryData = useMemo(() => deriveAgentSummary(caseData), [caseData]);

  // Case history data - all historical cases from Firestore
  const [caseHistoryData, setCaseHistoryData] = useState([]);
  // Column headers derived from the leadCaseHistory collection
  const [caseHistoryHeaders, setCaseHistoryHeaders] = useState([]);
  // Case History Table filter state
  const [historyDateRange, setHistoryDateRange] = useState("thisMonth");
  const [historyAgentFilter, setHistoryAgentFilter] = useState("all");

  // Search hooks for filtering data
  const caseSearch = useSearch(
    caseData,
    (caseItem, search) =>
      caseItem.id.toLowerCase().includes(search) ||
      caseItem.agent.toLowerCase().includes(search),
  );

  const agentSummarySearch = useSearch(agentSummaryData, (agent, search) =>
    agent.name.toLowerCase().includes(search),
  );

  // Agent History Table — aggregate of history cases so past uploads are represented
  const historyAgentSummaryData = useMemo(
    () => deriveAgentSummary(caseHistoryData),
    [caseHistoryData]
  );

  const historyAgentSearch = useSearch(historyAgentSummaryData, (agent, search) =>
    agent.name.toLowerCase().includes(search),
  );

  // Apply date-range and agent filters to the full case history dataset before text search.
  const filteredCaseHistoryData = useMemo(() => {
    return caseHistoryData.filter((caseItem) => {
      // Date filter — based on the "Date" column value from the Excel file.
      // After sanitization caseItem.date is a "MM/DD/YYYY" string.
      let caseDate = null;
      if (caseItem.date) {
        const parsed = new Date(caseItem.date);
        if (!isNaN(parsed.getTime())) caseDate = parsed;
      }
      if (!isWithinDateRange(caseDate, historyDateRange)) return false;

      // Agent filter
      if (historyAgentFilter !== "all" && caseItem.agent !== historyAgentFilter) return false;

      return true;
    });
  }, [caseHistoryData, historyDateRange, historyAgentFilter]);

  // Case History Table — text search is applied on top of the date/agent-filtered data.
  const caseHistorySearch = useSearch(
    filteredCaseHistoryData,
    (caseItem, search) =>
      caseItem.id.toLowerCase().includes(search),
  );

  const handleOpenAssign = () => {
    setIsAssignOpen(true);
  };

  const handleCloseAssign = () => {
    setIsAssignOpen(false);
    setSelectedAgent("");
    setAssignSuccessAlert(false);
  };

  const handleNotificationClick = async (notif) => {
    // Mark as read in Firestore for this team lead (fire-and-forget)
    if (!notif.read) {
      markHelpRequestRead(notif.id, username).catch(console.error);
    }
    // Toggle detail panel
    setSelectedNotification(
      selectedNotification?.id === notif.id ? null : notif
    );
  };

  const handleAssignConfirm = async () => {
    if (!selectedAgent) return;

    // Find the original Excel header string that maps to the "agent" field
    const agentHeaderKey =
      caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "agent") || "Agent";

    // Collect selected case objects
    const selectedCaseItems = caseData.filter((c) => selectedCases[c.id]);

    if (selectedCaseItems.length === 0) {
      handleCloseAssign();
      return;
    }

    // Build Firestore batch update payload
    const updates = selectedCaseItems.map((c) => ({
      firestoreId: c.firestoreId,
      agentValue: selectedAgent,
      updatedRaw: { ...(c._raw || {}), [agentHeaderKey]: selectedAgent },
      caseData: c, // Include full case data for agentCases collection
    }));

    try {
      await updateCasesAgent(updates);
    } catch (err) {
      console.error("Failed to assign cases:", err);
      alert("Failed to assign cases. Please try again.");
      return;
    }

    // Mirror the change in local state so the table updates immediately
    const applyUpdate = (list) =>
      list.map((c) => {
        if (!selectedCases[c.id]) return c;
        return {
          ...c,
          agent: selectedAgent,
          _raw: { ...(c._raw || {}), [agentHeaderKey]: selectedAgent },
        };
      });

    setCaseData((prev) => applyUpdate(prev));

    setAssignSuccessAlert(true);
    setSelectedCases({});
    setTimeout(() => {
      setAssignSuccessAlert(false);
      handleCloseAssign();
    }, 2000);
  };

  // Calculate unread notification count
  const unreadCount = useMemo(() => {
    return helpRequests.filter(req => !req.read).length;
  }, [helpRequests]);

  // Define menu items for sidebar
  const menuItems = [
    { id: "summary", label: "Case Summary", icon: "▦", badge: 0 },
    { id: "history", label: "Case History", icon: "🕘", badge: 0 },
    { id: "notification", label: "Notification", icon: "🔔", badge: unreadCount },
    { id: "manage", label: "Manage User", icon: "👥", badge: 0 },
  ];

  // Handle view change from sidebar
  const handleViewChange = (viewId) => {
    handleSelectView(viewId);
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
    <div className="tl-dashboard">
      {(casesLoading || usersLoading) && <LoadingSpinner />}
      {/* <LoadingSpinner /> */}
      {/* Fixed header bar */}
      <DashboardHeader
        logo={ApricusLogo}
        onToggleSidebar={() => setIsSidebarMinimized(!isSidebarMinimized)}
        isSidebarMinimized={isSidebarMinimized}
        username={username}
      />
      <div className={`tl-body ${isSidebarMinimized ? "tl-body--sidebar-minimized" : ""}`}>
        {/* Sidebar navigation + logout */}
        <Sidebar
          menuItems={menuItems}
          activeView={activeView}
          onViewChange={handleViewChange}
          onLogout={onLogout}
          isMinimized={isSidebarMinimized}
        />
        <main className="tl-main">
          <NotificationCarousel
            notifications={helpRequests}
            isVisible={activeView !== "notification"}
            onNotificationClick={() => handleSelectView("notification")}
          />
          <div className="tl-content">
            <h1 className="tl-title">{headingText}</h1>
            {/* Case Summary view */}
            {activeView === "summary" ? (
              <>
                {casesError ? (
                  <p style={{ color: "#ef4444", marginBottom: "12px" }}>{casesError}</p>
                ) : null}
                
                {/* Upload Excel tile */}
                <div className="tl-tiles">
                  <section className="tl-tile">
                    <div className="tl-tile-header">
                      <h2 className="tl-tile-title">Upload Excel</h2>
                    </div>
                    <button
                      className="tl-upload-button"
                      type="button"
                      onClick={handleOpenUploadModal}
                    >
                      📤Upload File
                    </button>
                    <ClearDataButton
                      onClear={handleClearData}
                      disabled={caseData.length === 0}
                    />
                  </section>
                </div>

                {/* Case Table - moved to top priority position */}
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Case Table</h2>
                    <span className="tl-tile-subtitle">{caseSearch.filteredData.length} case(s)</span>
                  </div>
                  <div className="tl-search-container">
                    <SearchBar
                      bare={true}
                      value={caseSearch.searchText}
                      onChange={caseSearch.setSearchText}
                      placeholder="Search by Case Number or Agent..."
                    />
                    <button
                      className="tl-assign-button"
                      type="button"
                      disabled={!hasSelectedCases}
                      onClick={handleOpenAssign}
                    >
                      Assign Case
                    </button>
                  </div>
                  <div className="tl-table-wrap">
                    <table className="tl-table">
                      <thead>
                        <tr>
                          <th aria-label="Select" />
                          {caseHeaders.map((header) => (
                            <th key={header}>{header}</th>
                          ))}
                          {caseHeaders.length > 0 && <th>Status</th>}
                          {caseHeaders.length > 0 && <th>Provider Name</th>}
                          {caseHeaders.length > 0 && <th className="tl-reason-cell">Reason</th>}
                          {caseHeaders.length > 0 && <th>Time Spent</th>}
                          {caseHeaders.length > 0 && <th>Contacts</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {caseSearch.filteredData.length === 0 && (
                          <tr>
                            <td
                              colSpan={caseHeaders.length + 6 || 15}
                              style={{
                                textAlign: "center",
                                padding: "40px",
                                color: "#999",
                                fontStyle: "italic",
                              }}
                            >
                              No Available Data
                            </td>
                          </tr>
                        )}
                        {caseSearch.filteredData.map((caseItem) => (
                          <>
                            <tr
                              key={caseItem.firestoreId || caseItem.id}
                              className={`tl-row ${
                                shouldRowBeGreen(caseItem.status, caseItem.caseStatus)
                                  ? "tl-row--met"
                                  : "tl-row--missed"
                              }`}
                            >
                            <td>
                              {caseItem.status === "Not Met" ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Select case ${caseItem.id}`}
                                  checked={!!selectedCases[caseItem.id]}
                                  onChange={() => handleCaseToggle(caseItem.id)}
                                />
                              ) : null}
                            </td>
                            {caseHeaders.map((header) => {
                              const fieldType = HEADER_MAP[normalise(header)];
                              const isStatusCol = fieldType === "status";
                              const isTouchedCol = fieldType === "touched";
                              const isTouchedTimeFixCol = fieldType === "touchedTimeFix";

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

                              if (isTouchedTimeFixCol) {
                                const displayValue = caseItem._raw?.[header] ?? "";
                                return (
                                  <td key={header}>{displayValue || "—"}</td>
                                );
                              }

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
                            {caseHeaders.length > 0 && (
                              <>
                                <td>{caseItem.caseStatus || CASE_STATUSES.UNTOUCHED}</td>
                                <td>{caseItem.providerName || "\u2014"}</td>
                                <td className="tl-reason-cell">{caseItem.reason || "\u2014"}</td>
                                <td style={{ fontFamily: "'Courier New', monospace", fontSize: "13px", fontWeight: "500" }}>
                                  {formatTimeSpent(caseItem.timeSpent || 0)}
                                </td>
                                <td>
                                  <ContactSummary
                                    contacts={caseItem.contacts || {}}
                                    isExpanded={expandedRows[caseItem.firestoreId || caseItem.id]}
                                    onToggle={() => toggleExpandedRow(caseItem.firestoreId || caseItem.id)}
                                    caseId={caseItem.id}
                                  />
                                </td>
                              </>
                            )}
                            </tr>
                            {expandedRows[caseItem.firestoreId || caseItem.id] && caseHeaders.length > 0 && (
                              <tr key={`${caseItem.firestoreId || caseItem.id}-expanded`} className="tl-expanded-row">
                                <td colSpan={caseHeaders.length + 6}>
                                  <ContactDetailsGrid
                                    contacts={caseItem.contacts || {}}
                                    readOnly={true}
                                    caseId={caseItem.id}
                                  />
                                </td>
                              </tr>
                            )}
                          </>
                        ))}

                        {/* ── Manual Add Row ─────────────────────────────── */}
                        <ManualAddCaseRow
                          caseHeaders={caseHeaders}
                          caseCount={caseData.length}
                        />
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Agent Summary Table */}
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Agent Summary Table</h2>
                  </div>
                  <SearchBar
                    value={agentSummarySearch.searchText}
                    onChange={agentSummarySearch.setSearchText}
                    placeholder="Search by Agent Name..."
                  />
                  <div className="tl-table-wrap">
                    <table className="tl-table tl-table--summary">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Urgent</th>
                          <th>Standard</th>
                          <th>Total Assigned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agentSummarySearch.filteredData.length === 0 ? (
                          <tr>
                            <td
                              colSpan="4"
                              style={{
                                textAlign: "center",
                                padding: "40px",
                                color: "#999",
                                fontStyle: "italic",
                              }}
                            >
                              No Available Data
                            </td>
                          </tr>
                        ) : (
                          paginate(
                            agentSummarySearch.filteredData,
                            agentSummaryPage,
                            agentSummaryItemsPerPage,
                          ).map((agent, index) => (
                            <tr key={index}>
                              <td>{agent.name}</td>
                              <td>{agent.urgent}</td>
                              <td>{agent.standard}</td>
                              <td>{agent.totalAssigned}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>Total</td>
                          <td>
                            {agentSummarySearch.filteredData.reduce(
                              (sum, a) => sum + a.urgent,
                              0,
                            )}
                          </td>
                          <td>
                            {agentSummarySearch.filteredData.reduce(
                              (sum, a) => sum + a.standard,
                              0,
                            )}
                          </td>
                          <td>
                            {agentSummarySearch.filteredData.reduce(
                              (sum, a) => sum + a.totalAssigned,
                              0,
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div className="tl-pagination">
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setAgentSummaryPage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={agentSummaryPage === 1}
                    >
                      Previous
                    </button>
                    <span className="tl-pagination-info">
                      Page {agentSummaryPage} of{" "}
                      {totalPages(agentSummarySearch.filteredData, agentSummaryItemsPerPage)}
                    </span>
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setAgentSummaryPage((prev) =>
                          Math.min(
                            totalPages(agentSummarySearch.filteredData, agentSummaryItemsPerPage),
                            prev + 1,
                          ),
                        )
                      }
                      disabled={
                        agentSummaryPage ===
                        totalPages(agentSummarySearch.filteredData, agentSummaryItemsPerPage)
                      }
                    >
                      Next
                    </button>
                    <RowsPerPageSelector
                      value={agentSummaryItemsPerPage}
                      onChange={(newValue) => {
                        setAgentSummaryItemsPerPage(newValue);
                        setAgentSummaryPage(1);
                      }}
                    />
                  </div>
                </section>

                {/* Charts: Success Rate and Agent Workload Distribution side by side */}
                <div className="tl-tiles">
                  <section className="tl-tile">
                    <div className="tl-tile-header">
                      <h2 className="tl-tile-title">Success Rate</h2>
                    </div>
                    <StatusSuccessRateChart data={caseData} />
                  </section>
                  <section className="tl-tile">
                    <div className="tl-tile-header">
                      <h2 className="tl-tile-title">Agent Workload Distribution</h2>
                    </div>
                    <PieChart data={agentSummaryData} />
                  </section>
                </div>

                {/* Duration charts side by side */}
                <div className="tl-tiles">
                  <section className="tl-tile">
                    <div className="tl-tile-header">
                      <h2 className="tl-tile-title">Duration Per Day</h2>
                    </div>
                    <DurationPerDayChart durationData={durationData} />
                  </section>
                  <section className="tl-tile">
                    <div className="tl-tile-header">
                      <h2 className="tl-tile-title">Duration Per Agent</h2>
                    </div>
                    <DurationPerAgentChart users={users} />
                  </section>
                </div>
              </>
            ) : activeView === "history" ? (
              <>
                {/* Case History view tiles */}
                {/* Agent history table for history view */}
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Agent History Table</h2>
                  </div>
                  <SearchBar
                    value={historyAgentSearch.searchText}
                    onChange={historyAgentSearch.setSearchText}
                    placeholder="Search by Agent Name..."
                  />
                  <div className="tl-table-wrap">
                    <table className="tl-table tl-table--summary">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Urgent</th>
                          <th>Standard</th>
                          <th>Total Assigned</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyAgentSearch.filteredData.length === 0 ? (
                          <tr>
                            <td
                              colSpan="4"
                              style={{
                                textAlign: "center",
                                padding: "40px",
                                color: "#999",
                                fontStyle: "italic",
                              }}
                            >
                              No Available Data
                            </td>
                          </tr>
                        ) : (
                          paginate(
                            historyAgentSearch.filteredData,
                            historyAgentPage,
                            historyAgentItemsPerPage
                          ).map((agent, index) => (
                            <tr key={index}>
                              <td>{agent.name}</td>
                              <td>{agent.urgent}</td>
                              <td>{agent.standard}</td>
                              <td>{agent.totalAssigned}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td>Total</td>
                          <td>
                            {historyAgentSearch.filteredData.reduce(
                              (sum, a) => sum + a.urgent,
                              0,
                            )}
                          </td>
                          <td>
                            {historyAgentSearch.filteredData.reduce(
                              (sum, a) => sum + a.standard,
                              0,
                            )}
                          </td>
                          <td>
                            {historyAgentSearch.filteredData.reduce(
                              (sum, a) => sum + a.totalAssigned,
                              0,
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <div className="tl-pagination">
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setHistoryAgentPage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={historyAgentPage === 1}
                    >
                      Previous
                    </button>
                    <span className="tl-pagination-info">
                      Page {historyAgentPage} of{" "}
                      {totalPages(historyAgentSearch.filteredData, historyAgentItemsPerPage)}
                    </span>
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setHistoryAgentPage((prev) =>
                          Math.min(
                            totalPages(historyAgentSearch.filteredData, historyAgentItemsPerPage),
                            prev + 1,
                          ),
                        )
                      }
                      disabled={
                        historyAgentPage ===
                        totalPages(historyAgentSearch.filteredData, historyAgentItemsPerPage)
                      }
                    >
                      Next
                    </button>
                    <RowsPerPageSelector
                      value={historyAgentItemsPerPage}
                      onChange={(newValue) => {
                        setHistoryAgentItemsPerPage(newValue);
                        setHistoryAgentPage(1);
                      }}
                    />
                  </div>
                </section>
                {/* Case History table */}
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Case History Table</h2>
                  </div>
                  {/* Date-range, agent filters and export button in one aligned row */}
                  <CaseFilters
                    agents={availableAgents}
                    dateRange={historyDateRange}
                    onDateRangeChange={(range) => {
                      setHistoryDateRange(range);
                      setHistoryCasePage(1);
                    }}
                    agentFilter={historyAgentFilter}
                    onAgentFilterChange={(agent) => {
                      setHistoryAgentFilter(agent);
                      setHistoryCasePage(1);
                    }}
                    onExport={async () => {
                      setIsExporting(true);
                      try {
                        const timestamp = new Date().toISOString().split('T')[0];
                        await exportCaseHistoryToCSV(
                          caseHistorySearch.filteredData,
                          caseHistoryHeaders,
                          `case-history-${timestamp}.xlsx`
                        );
                      } finally {
                        setIsExporting(false);
                      }
                    }}
                    exportDisabled={caseHistorySearch.filteredData.length === 0}
                    exportLoading={isExporting}
                  />
                  <div className="tl-search-container">
                    <SearchBar
                      bare={true}
                      value={caseHistorySearch.searchText}
                      onChange={(val) => {
                        caseHistorySearch.setSearchText(val);
                        setHistoryCasePage(1);
                      }}
                      placeholder="Search by Case Number"
                    />
                  </div>
                  <div className="tl-table-wrap">
                    <table className="tl-table">
                      <thead>
                        <tr>
                          {caseHistoryHeaders.filter((h) => String(h ?? "").trim() !== "").map((header) => (
                            <th key={header}>{header}</th>
                          ))}
                          {caseHistoryHeaders.length > 0 && <th>Status</th>}
                          {caseHistoryHeaders.length > 0 && <th>Provider Name</th>}
                          {caseHistoryHeaders.length > 0 && <th className="tl-reason-cell">Reason</th>}
                          {caseHistoryHeaders.length > 0 && <th>Time Spent</th>}
                          {caseHistoryHeaders.length > 0 && <th>Contacts</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {caseHistorySearch.filteredData.length === 0 ? (
                          <tr>
                            <td
                              colSpan={caseHistoryHeaders.length + 5 || 14}
                              style={{
                                textAlign: "center",
                                padding: "40px",
                                color: "#999",
                                fontStyle: "italic",
                              }}
                            >
                              No Available Data
                            </td>
                          </tr>
                        ) : (
                          paginate(
                            caseHistorySearch.filteredData,
                            historyCasePage,
                            historyCaseItemsPerPage
                          ).map((caseItem) => (
                            <>
                              <tr
                                key={caseItem.firestoreId || caseItem.id}
                                className={`tl-row ${
                                  shouldRowBeGreen(caseItem.status, caseItem.caseStatus)
                                    ? "tl-row--met"
                                    : "tl-row--missed"
                                }`}
                              >
                              {caseHistoryHeaders.filter((h) => String(h ?? "").trim() !== "").map((header) => {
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
                                        caseNumber={caseItem.id}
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
                              {caseHistoryHeaders.length > 0 && (
                                <>
                                  {/* Status, Provider Name, and Reason are read-only in Case History. */}
                                  <td>{caseItem.caseStatus || CASE_STATUSES.UNTOUCHED}</td>
                                  <td>{caseItem.providerName || "\u2014"}</td>
                                  <td className="tl-reason-cell">{caseItem.reason || "\u2014"}</td>
                                  <td style={{ fontFamily: "'Courier New', monospace", fontSize: "13px", fontWeight: "500" }}>
                                    {formatTimeSpent(caseItem.timeSpent || 0)}
                                  </td>
                                  <td>
                                    <ContactSummary
                                      contacts={caseItem.contacts || {}}
                                      isExpanded={expandedRows[caseItem.firestoreId || caseItem.id]}
                                      onToggle={() => toggleExpandedRow(caseItem.firestoreId || caseItem.id)}
                                      caseId={caseItem.id}
                                    />
                                  </td>
                                </>
                              )}
                              </tr>
                              {/* Expanded row for contact details (read-only for Team Lead) */}
                              {expandedRows[caseItem.firestoreId || caseItem.id] && caseHistoryHeaders.length > 0 && (
                                <tr key={`${caseItem.firestoreId || caseItem.id}-expanded`} className="tl-expanded-row">
                                  <td colSpan={caseHistoryHeaders.length + 5}>
                                    <ContactDetailsGrid
                                      contacts={caseItem.contacts || {}}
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
                        setHistoryCasePage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={historyCasePage === 1}
                    >
                      Previous
                    </button>
                    <span className="tl-pagination-info">
                      Page {historyCasePage} of{" "}
                      {totalPages(caseHistorySearch.filteredData, historyCaseItemsPerPage)}
                    </span>
                    <button
                      className="tl-pagination-btn"
                      onClick={() =>
                        setHistoryCasePage((prev) =>
                          Math.min(
                            totalPages(caseHistorySearch.filteredData, historyCaseItemsPerPage),
                            prev + 1,
                          ),
                        )
                      }
                      disabled={
                        historyCasePage ===
                        totalPages(caseHistorySearch.filteredData, historyCaseItemsPerPage)
                      }
                    >
                      Next
                    </button>
                    <RowsPerPageSelector
                      value={historyCaseItemsPerPage}
                      onChange={(newValue) => {
                        setHistoryCaseItemsPerPage(newValue);
                        setHistoryCasePage(1);
                      }}
                    />
                  </div>
                </section>
              </>
            ) : activeView === "notification" ? (
              <>
                {/* Notification view - Help Request Table */}
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Help Requests from Agents</h2>
                  </div>
                  <div className="tl-table-wrap">
                    <table className="tl-table tl-table--notification">
                      <thead>
                        <tr>
                          <th>Agent Name</th>
                          <th>Case Number</th>
                          <th className="tl-reason-cell">Reason</th>
                          <th>Time Requested</th>
                        </tr>
                      </thead>
                      <tbody>
                        {helpRequests.length === 0 ? (
                          <tr>
                            <td colSpan="4" style={{ textAlign: "center", padding: "40px", color: "#999", fontStyle: "italic" }}>
                              No help requests yet.
                            </td>
                          </tr>
                        ) : (
                          helpRequests.map((notif) => {
                            const isActive = selectedNotification?.id === notif.id;
                            return (
                              <tr
                                key={notif.id}
                                className={`tl-notif-row${isActive ? " tl-notif-row--active" : ""}${!notif.read ? " tl-notif-row--unread" : ""}`}
                                onClick={() => handleNotificationClick(notif)}
                                style={{ cursor: "pointer" }}
                              >
                                <td className="tl-notification-agent">
                                  {!notif.read && <span className="tl-unread-indicator" aria-label="Unread">●</span>}
                                  {notif.agent}
                                </td>
                                <td className="tl-notification-case">{notif.caseNumber}</td>
                                <td className="tl-notification-reason">{notif.reason}</td>
                                <td className="tl-notification-time">{notif.time}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
                {/* Help Request Detail Panel */}
                {selectedNotification && (
                  <HelpRequestDetail
                    request={selectedNotification}
                    agents={availableAgents}
                    onReply={(id, replyText) => sendReply(id, replyText, username)}
                    onReassign={(id, agentName) => reassignHelpRequestCase(id, agentName, username)}
                    onClose={() => setSelectedNotification(null)}
                  />
                )}
              </>
            ) : (
              <>
                {/* Manage User view */}
                <section className="tl-tile tl-manage-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">Manage User</h2>
                  </div>
                  <form className="tl-user-form" onSubmit={handleSaveUser}>
                    {usersError && (
                      <p style={{ color: "#dc2626", fontSize: "13px", margin: "0 0 8px" }}>{usersError}</p>
                    )}
                    <div className="tl-form-grid">
                      <label className="tl-form-field">
                        <span className="tl-form-label">Employee Number</span>
                        <input
                          className="tl-form-input"
                          type="text"
                          name="employeeNumber"
                          value={userForm.employeeNumber}
                          onChange={handleUserFieldChange}
                          placeholder="e.g. EMP-003"
                          required
                        />
                      </label>
                      <label className="tl-form-field">
                        <span className="tl-form-label">Name</span>
                        <input
                          className="tl-form-input"
                          type="text"
                          name="name"
                          value={userForm.name}
                          onChange={handleUserFieldChange}
                          placeholder="Enter full name"
                          required
                        />
                      </label>
                      <label className="tl-form-field">
                        <span className="tl-form-label">Username</span>
                        <input
                          className="tl-form-input"
                          type="text"
                          name="username"
                          value={userForm.username}
                          onChange={handleUserFieldChange}
                          placeholder="Enter username"
                          required
                        />
                      </label>
                      <label className="tl-form-field">
                        <span className="tl-form-label">
                          {editingUserId ? "New Password (leave blank to keep)" : "Password"}
                        </span>
                        <input
                          className="tl-form-input"
                          type="password"
                          name="password"
                          value={userForm.password}
                          onChange={handleUserFieldChange}
                          placeholder={editingUserId ? "Leave blank to keep current" : "Enter password"}
                          required={!editingUserId}
                        />
                      </label>
                      <label className="tl-form-field">
                        <span className="tl-form-label">Role</span>
                        <select
                          className="tl-form-input"
                          name="role"
                          value={userForm.role}
                          onChange={handleUserFieldChange}
                        >
                          <option value="Agent">Agent</option>
                          <option value="Team Lead">Team Lead</option>
                        </select>
                      </label>
                    </div>
                    <div className="tl-form-actions">
                      <button className="tl-primary" type="submit">
                        {editingUserId ? "Update User" : "Add User"}
                      </button>
                      {editingUserId ? (
                        <button
                          className="tl-secondary"
                          type="button"
                          onClick={handleCancelEdit}
                        >
                          Cancel
                        </button>
                      ) : null}
                    </div>
                  </form>
                </section>
                <section className="tl-tile tl-table-tile">
                  <div className="tl-tile-header">
                    <h2 className="tl-tile-title">User List</h2>
                  </div>
                  <div className="tl-table-wrap">
                    <table className="tl-table tl-table--manage">
                      <thead>
                        <tr>
                          <th>Emp. No.</th>
                          <th>Name</th>
                          <th>Username</th>
                          <th>Role</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usersLoading ? (
                          <tr>
                            <td colSpan="5" style={{ textAlign: "center", padding: "30px", color: "#999" }}>
                              Loading users...
                            </td>
                          </tr>
                        ) : users.length === 0 ? (
                          <tr>
                            <td colSpan="5" style={{ textAlign: "center", padding: "30px", color: "#999", fontStyle: "italic" }}>
                              No users found
                            </td>
                          </tr>
                        ) : (
                          [...users].sort((a, b) => {
                            // Sort by role first (Team Lead first)
                            if (a.role === "Team Lead" && b.role !== "Team Lead") return -1;
                            if (a.role !== "Team Lead" && b.role === "Team Lead") return 1;
                            // Then sort by name alphabetically
                            return a.name.localeCompare(b.name);
                          }).map((user) => (
                            <tr key={user.id}>
                              <td>{user.employeeNumber}</td>
                              <td>{user.name}</td>
                              <td>{user.username}</td>
                              <td>{user.role}</td>
                              <td>
                                <div className="tl-action-buttons">
                                  <button
                                    className="tl-link"
                                    type="button"
                                    onClick={() => handleEditUser(user)}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    className="tl-link tl-link--danger"
                                    type="button"
                                    onClick={() => handleDeleteUser(user.id)}
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        </main>
      </div>
      {/* Upload modal */}
      {isUploadOpen ? (
        <div className="tl-modal" role="dialog" aria-modal="true">
          <div
            className="tl-modal-backdrop"
            // Click backdrop to close modal.
            onClick={() => setIsUploadOpen(false)}
          />
          <div className="tl-modal-card">
            <button
              className="tl-modal-close"
              type="button"
              // Close modal button.
              onClick={() => setIsUploadOpen(false)}
              aria-label="Close"
            >
              ×
            </button>
            <div
              className={`tl-upload-box${isDragging ? " tl-upload-box--dragging" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="tl-upload-icon" aria-hidden="true">
                ⬆️
              </div>
              <p className="tl-upload-text">
                Drag Excel file here to upload or
              </p>
              <p className="tl-upload-hint">
                New cases will be added. Existing cases will be updated while preserving agent work.
              </p>
              <label className="tl-upload-choose">
                Choose file
                <input
                  className="tl-upload-input"
                  type="file"
                  accept=".xls,.xlsx"
                  onChange={handleFileChange}
                />
              </label>
              {uploadError ? (
                <p className="tl-upload-error">{uploadError}</p>
              ) : null}
              {uploadedFile ? (
                <div className="tl-upload-file-info">
                  <div className="tl-upload-file-details">
                    <div>
                      <p className="tl-upload-file-name">
                        ✓ {uploadedFile.name}
                      </p>
                      <p className="tl-upload-file-size">
                        {(uploadedFile.size / 1024).toFixed(2)} KB
                      </p>
                    </div>
                    <button
                      className="tl-upload-remove"
                      type="button"
                      onClick={handleRemoveFile}
                      aria-label="Remove file"
                    >
                      Remove
                    </button>
                    <button
                      className="tl-upload-save"
                      type="button"
                      disabled={uploadLoading}
                      onClick={handleUploadSubmit}
                      aria-label="Save file"
                    >
                      {uploadLoading ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      {isAssignOpen ? (
        <div className="tl-modal" role="dialog" aria-modal="true">
          <div className="tl-modal-backdrop" onClick={handleCloseAssign} />
          <div className="tl-modal-card">
            <button
              className="tl-modal-close"
              type="button"
              onClick={handleCloseAssign}
              aria-label="Close"
            >
              ×
            </button>
            <div className="tl-assign-box">
              <h3 className="tl-assign-title">Assign Selected Cases</h3>
              <p className="tl-assign-text">Select one agent to assign.</p>
              <Alert
                type="success"
                message="Case/s successfully assigned!"
                visible={assignSuccessAlert}
              />
              <label className="tl-assign-field">
                <span className="tl-assign-label">Agent</span>
                <select
                  className="tl-assign-select"
                  value={selectedAgent}
                  onChange={(event) => setSelectedAgent(event.target.value)}
                >
                  <option value="" disabled>
                    Select an agent
                  </option>
                  {availableAgents.map((agent) => (
                    <option key={agent.id} value={agent.name}>
                      {agent.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="tl-assign-actions">
                <button
                  className="tl-primary"
                  type="button"
                  disabled={!selectedAgent}
                  onClick={handleAssignConfirm}
                >
                  Okay
                </button>
                <button
                  className="tl-secondary"
                  type="button"
                  onClick={handleCloseAssign}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default DashboardTeamLead;
