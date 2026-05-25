import "./ContactDetailsGrid.css";

/**
 * ContactDetailsGrid - Expandable contact tracking for Provider, Member, and Adjuster
 * 
 * @param {Object} contacts - Contact data object with provider, member, adjuster properties
 * @param {Function} onChange - Callback when any contact changes: (updatedContacts) => void
 * @param {boolean} readOnly - If true, display only (for Team Lead view)
 * @param {string} caseId - Case identifier for accessibility
 */
function ContactDetailsGrid({ contacts = {}, onChange, readOnly = false, caseId }) {
  const contactTypes = [
    { key: "provider", label: "Provider" },
    { key: "member", label: "Member" },
    { key: "adjuster", label: "Adjuster" }
  ];

  // Initialize contacts with default structure
  const normalizedContacts = {
    provider: contacts.provider || { contacted: "", dateTime: "" },
    member: contacts.member || { contacted: "", dateTime: "" },
    adjuster: contacts.adjuster || { contacted: "", dateTime: "" }
  };

  const handleContactedChange = (contactType, value) => {
    if (readOnly || !onChange) return;
    
    const updatedContacts = {
      ...normalizedContacts,
      [contactType]: {
        ...normalizedContacts[contactType],
        contacted: value,
        // Clear dateTime if "No" is selected
        dateTime: value === "No" ? "" : normalizedContacts[contactType].dateTime
      }
    };
    
    onChange(updatedContacts);
  };

  const handleLogCurrentTime = (contactType) => {
    if (readOnly || !onChange) return;

    const updatedContacts = {
      ...normalizedContacts,
      [contactType]: {
        ...normalizedContacts[contactType],
        dateTime: new Date().toISOString()
      }
    };

    onChange(updatedContacts);
  };

  // Format datetime for display (converts ISO to readable format)
  const formatDateTime = (dateTime) => {
    if (!dateTime) return "—";
    
    try {
      const date = new Date(dateTime);
      if (isNaN(date.getTime())) return "—";
      
      // Format: Apr 13, 2:30 PM
      const options = { 
        month: "short", 
        day: "numeric", 
        hour: "numeric", 
        minute: "2-digit",
        hour12: true 
      };
      
      return date.toLocaleString("en-US", options);
    } catch (e) {
      return "—";
    }
  };

  return (
    <div className="contact-details-grid">
      <div className="contact-details-header">
        <h4>Contact Tracking</h4>
      </div>
      
      <div className="contact-details-table">
        <div className="contact-row contact-row-header">
          <div className="contact-col contact-type">Contact Type</div>
          <div className="contact-col contact-status">Successful Contact</div>
          <div className="contact-col contact-datetime">Date & Time</div>
        </div>
        
        {contactTypes.map(({ key, label }) => {
          const contact = normalizedContacts[key];

          return (
            <div key={key} className="contact-row">
              <div className="contact-col contact-type">
                <span className="contact-label">{label}</span>
              </div>
              
              <div className="contact-col contact-status">
                {readOnly ? (
                  <span className={`contact-status-badge ${contact.contacted.toLowerCase()}`}>
                    {contact.contacted || "—"}
                  </span>
                ) : (
                  <select
                    className="contact-select"
                    value={contact.contacted}
                    onChange={(e) => handleContactedChange(key, e.target.value)}
                    aria-label={`${label} contact status for case ${caseId}`}
                  >
                    <option value="">—</option>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                )}
              </div>
              
              <div className="contact-col contact-datetime">
                {readOnly ? (
                  <span className="contact-datetime-display">{formatDateTime(contact.dateTime)}</span>
                ) : contact.contacted === "Yes" ? (
                  contact.dateTime ? (
                    <span className="contact-datetime-display">{formatDateTime(contact.dateTime)}</span>
                  ) : (
                    <button
                      className="contact-log-btn"
                      onClick={() => handleLogCurrentTime(key)}
                      aria-label={`Stamp contact time for ${label} on case ${caseId}`}
                    >
                      Stamp
                    </button>
                  )
                ) : (
                  <span className="contact-datetime-disabled">—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default ContactDetailsGrid;
