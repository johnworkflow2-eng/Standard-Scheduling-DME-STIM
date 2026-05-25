import { useState, useEffect } from "react";
import { HEADER_MAP, normalise } from "../utils/excelParser";
import Alert from "./Alert";

function DashboardAgentNeedHelp({ isOpen, onClose, caseData, caseHeaders = [], preSelectedCaseId = "", onSubmit }) {
  const [selectedHelpCase, setSelectedHelpCase] = useState("");

  // Auto-select the pre-selected case whenever the modal opens with one
  useEffect(() => {
    if (isOpen && preSelectedCaseId && caseData.length > 0) {
      const idKey = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "id");
      const matchingCase = caseData.find((caseItem) => {
        const caseNumber = idKey ? (caseItem._raw?.[idKey] ?? caseItem.firestoreId) : caseItem.firestoreId;
        return caseNumber === preSelectedCaseId || caseItem.firestoreId === preSelectedCaseId;
      });
      
      if (matchingCase) {
        const caseNumber = idKey ? (matchingCase._raw?.[idKey] ?? matchingCase.firestoreId) : matchingCase.firestoreId;
        setSelectedHelpCase(JSON.stringify({ caseId: caseNumber, firestoreId: matchingCase.firestoreId }));
      }
    }
  }, [isOpen, preSelectedCaseId, caseData, caseHeaders]);
  const [helpReason, setHelpReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successAlert, setSuccessAlert] = useState(false);

  const handleSubmit = async () => {
    if (!selectedHelpCase || !helpReason.trim()) {
      setError("Please select a case and provide a reason.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const caseData = JSON.parse(selectedHelpCase);
      await onSubmit({ caseId: caseData.caseId, firestoreId: caseData.firestoreId, reason: helpReason.trim() });
      setSuccessAlert(true);
      setTimeout(() => {
        setSuccessAlert(false);
        handleClose();
      }, 2000);
    } catch (err) {
      setError("Failed to submit. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setSelectedHelpCase("");
    setHelpReason("");
    setError("");
    setSuccessAlert(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="tl-modal" role="dialog" aria-modal="true">
      <div className="tl-modal-backdrop" onClick={handleClose} />
      <div className="tl-modal-card">
        <button
          className="tl-modal-close"
          type="button"
          onClick={handleClose}
          aria-label="Close"
        >
          ×
        </button>
        <div className="tl-assign-box">
          <h3 className="tl-assign-title">Need Help?</h3>
          <p className="tl-assign-text">
            Select a case and provide a reason for assistance.
          </p>
          <Alert
            type="success"
            message="Help request submitted successfully!"
            visible={successAlert}
          />
          {error ? (
            <p style={{ color: "#dc2626", fontSize: "13px", margin: "0 0 8px" }}>{error}</p>
          ) : null}
          <label className="tl-assign-field">
            <span className="tl-assign-label">Select case:</span>
            <select
              className="tl-assign-select"
              value={selectedHelpCase}
              onChange={(event) => setSelectedHelpCase(event.target.value)}
            >
              <option value="" disabled>
                Select a case
              </option>
              {caseData.length === 0 ? (
                <option value="" disabled>No cases available</option>
              ) : (
                caseData.map((caseItem) => {
                  const idKey = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "id");
                  const caseNumber = idKey ? (caseItem._raw?.[idKey] ?? caseItem.firestoreId) : caseItem.firestoreId;
                  const priorityKey = caseHeaders.find((h) => HEADER_MAP[normalise(h)] === "priority");
                  const priority = priorityKey ? caseItem._raw?.[priorityKey] : null;
                  const valueData = JSON.stringify({ caseId: caseNumber, firestoreId: caseItem.firestoreId });
                  return (
                    <option key={caseItem.firestoreId} value={valueData}>
                      {caseNumber}{priority ? ` - ${priority}` : ""}
                    </option>
                  );
                })
              )}
            </select>
          </label>
          <label className="tl-assign-field">
            <span className="tl-assign-label">Reason:</span>
            <textarea
              className="tl-assign-select"
              value={helpReason}
              onChange={(event) => setHelpReason(event.target.value)}
              placeholder="Describe why you need help..."
              rows="4"
              maxLength={3000}
              style={{
                resize: "vertical",
                fontFamily: "inherit",
                padding: "8px 12px",
              }}
            />
            <span style={{ fontSize: "12px", color: "#64748b", marginTop: "4px", display: "block" }}>
              {helpReason.length} / 3000 characters
            </span>
          </label>
          <div className="tl-assign-actions">
            <button className="tl-primary" type="button" onClick={handleSubmit} disabled={loading || successAlert}>
              {loading ? "Submitting..." : "Submit"}
            </button>
            <button
              className="tl-secondary"
              type="button"
              onClick={handleClose}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DashboardAgentNeedHelp;
