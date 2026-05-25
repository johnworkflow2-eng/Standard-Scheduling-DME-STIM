import { useState, useEffect } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import "./App.css";
import LoginPage from "./LoginPage";
import DashboardAgent from "./DashboardAgent";
import DashboardTeamLead from "./DashboardTeamLead";
import { authAPI } from "./api/apiClient";

function App() {
  // Initialize user from localStorage if available
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('user');
    return savedUser ? JSON.parse(savedUser) : null;
  });

  // Update localStorage whenever user changes
  useEffect(() => {
    if (user) {
      localStorage.setItem('user', JSON.stringify(user));
    } else {
      localStorage.removeItem('user');
    }
  }, [user]);

  return (
    <BrowserRouter>
      <AppRoutes user={user} setUser={setUser} />
      <Analytics />
    </BrowserRouter>
  );
}

function AppRoutes({ user, setUser }) {
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await authAPI.logout();
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      setUser(null);
      navigate("/");
    }
  };

  const requireRole = (role, element) =>
    user && user.role === role ? element : <Navigate to="/" replace />;

  return (
    <div className="App">
      <Routes>
        <Route path="/" element={<LoginPage onLoginSuccess={setUser} />} />
        <Route
          path="/team-lead"
          element={requireRole(
            "teamLead",
            <DashboardTeamLead
              username={user?.username}
              onLogout={handleLogout}
            />,
          )}
        />
        <Route
          path="/agent"
          element={requireRole(
            "agent",
            <DashboardAgent
              username={user?.username}
              onLogout={handleLogout}
            />,
          )}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default App;