import "./DashboardHeader.css";

/**
 * Reusable Dashboard Header Component
 * Includes hamburger menu toggle for sidebar control and welcome message
 * 
 * @param {string} logo - Logo image source
 * @param {function} onToggleSidebar - Callback to toggle sidebar visibility
 * @param {boolean} isSidebarMinimized - Current sidebar state
 * @param {string} username - Username to display in welcome message
 */
function DashboardHeader({ logo, onToggleSidebar, isSidebarMinimized, username }) {
  return (
    <header className="dashboard-header">
      <button
        className="dashboard-header__hamburger"
        type="button"
        onClick={onToggleSidebar}
        aria-label="Toggle sidebar"
        title={isSidebarMinimized ? "Expand menu" : "Minimize menu"}
      >
        <span className={`dashboard-header__hamburger-icon ${isSidebarMinimized ? "dashboard-header__hamburger-icon--minimized" : ""}`}>
          <span className="dashboard-header__hamburger-line"></span>
          <span className="dashboard-header__hamburger-line"></span>
          <span className="dashboard-header__hamburger-line"></span>
        </span>
      </button>
      {username && (
        <span className="dashboard-header__welcome">
          Welcome, {username}.
        </span>
      )}
      <img className="dashboard-header__logo" src={logo} alt="Apricus" />
    </header>
  );
}

export default DashboardHeader;
