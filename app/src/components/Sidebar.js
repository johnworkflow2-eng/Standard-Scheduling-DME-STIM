import "./Sidebar.css";

/**
 * Reusable Sidebar Component for Agent and Team Lead dashboards
 * Supports minimized/expanded states with smooth transitions
 * 
 * @param {Array} menuItems - Array of menu items with { id, label, icon, badge }
 * @param {string} activeView - Currently active view ID
 * @param {function} onViewChange - Callback when view changes
 * @param {function} onLogout - Callback for logout action
 * @param {boolean} isMinimized - Controlled minimized state from parent
 */
function Sidebar({ menuItems, activeView, onViewChange, onLogout, isMinimized = false }) {

  return (
    <aside className={`sidebar ${isMinimized ? "sidebar--minimized" : ""}`}>
      <nav className="sidebar__nav">
        {menuItems.map((item) => (
          <button
            key={item.id}
            className={`sidebar__nav-item ${activeView === item.id ? "sidebar__nav-item--active" : ""}`}
            type="button"
            onClick={() => onViewChange(item.id)}
            title={isMinimized ? item.label : ""}
          >
            <span className="sidebar__nav-icon" aria-hidden="true">
              {item.icon}
            </span>
            {!isMinimized && (
              <>
                <span className="sidebar__nav-text">{item.label}</span>
                {item.badge > 0 && (
                  <span className="sidebar__nav-badge">{item.badge}</span>
                )}
              </>
            )}
            {isMinimized && item.badge > 0 && (
              <span className="sidebar__nav-badge sidebar__nav-badge--minimized">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="sidebar__spacer" />
      <button
        className="sidebar__logout"
        type="button"
        onClick={onLogout}
        title={isMinimized ? "Logout" : ""}
      >
        <span className="sidebar__logout-icon" aria-hidden="true">
          ⏻
        </span>
        {!isMinimized && <span className="sidebar__logout-text">Logout</span>}
      </button>
    </aside>
  );
}

export default Sidebar;
