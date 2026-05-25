import "./ContactSummary.css";

/**
 * ContactSummary - Compact summary of contact status for table cells
 * Shows contact status icons
 * 
 * @param {Object} contacts - Contact data object with provider, member, adjuster
 * @param {boolean} isExpanded - Whether the detail row is expanded
 * @param {Function} onToggle - Callback to toggle expansion
 * @param {string} caseId - Case identifier for accessibility
 */
function ContactSummary({ contacts = {}, isExpanded = false, onToggle, caseId }) {
  // Contact types
  const contactTypes = ["provider", "member", "adjuster"];
  
  // Generate status icons
  const getStatusIcon = (type) => {
    const contact = contacts[type];
    if (!contact || !contact.contacted) return "○"; // Empty circle
    return contact.contacted === "Yes" ? "✓" : "✗";
  };
  
  const statusIcons = contactTypes.map(getStatusIcon).join(" ");

  return (
    <button
      type="button"
      className={`contact-summary ${isExpanded ? "expanded" : ""}`}
      onClick={onToggle}
      aria-label={`Contact status for case ${caseId}. Click to ${isExpanded ? "collapse" : "expand"} details.`}
      aria-expanded={isExpanded}
    >
      <span className="contact-summary-icons">{statusIcons}</span>
      <span className={`contact-summary-arrow ${isExpanded ? "up" : "down"}`}>
        ▼
      </span>
    </button>
  );
}

export default ContactSummary;
