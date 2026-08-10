import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLiveStats } from "../hooks/useLiveStats";
import { LiveStatsContext } from "../context/LiveStatsContext";
import ThemeToggle from "./ui/ThemeToggle";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: DashboardIcon, accent: "var(--accent-violet)" },
  { to: "/devices", label: "Devices", icon: DevicesIcon, accent: "var(--accent-blue)" },
  { to: "/bandwidth", label: "Bandwidth", icon: BandwidthIcon, accent: "var(--accent-green)" },
  { to: "/settings", label: "Settings", icon: SettingsIcon, accent: "var(--accent-orange)" },
];

export default function Layout() {
  const { logout } = useAuth();
  const liveStats = useLiveStats();

  return (
    <LiveStatsContext.Provider value={liveStats}>
      <div className="min-h-screen flex" style={{ background: "var(--surface-2)" }}>
        <aside
          className="w-64 shrink-0 flex flex-col border-r-4 relative z-10"
          style={{ borderColor: "var(--border)", background: "var(--surface-1)" }}
        >
          <div className="px-5 py-6 flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-lg font-black brutal-border brutal-shadow-sm -rotate-6"
              style={{
                background: "linear-gradient(135deg, var(--accent-pink), var(--accent-violet))",
                color: "#0a0a0a",
              }}
            >
              W
            </div>
            <div className="flex-1">
              <div className="display-heading text-base" style={{ color: "var(--text-primary)" }}>
                FreePortalWF
              </div>
              <div className="eyebrow" style={{ color: "var(--text-muted)" }}>
                WiFi Portal
              </div>
            </div>
            <ThemeToggle />
          </div>

          <nav className="flex-1 px-3 py-2 space-y-2">
            {NAV_ITEMS.map(({ to, label, icon: Icon, accent }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold brutal-border transition-all"
                style={({ isActive }) => ({
                  color: "#0a0a0a",
                  background: isActive ? accent : "var(--surface-1)",
                  boxShadow: isActive ? "3px 3px 0 0 var(--border)" : "none",
                  transform: isActive ? "translate(-1px, -1px)" : "none",
                })}
              >
                <Icon />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="px-3 py-4 border-t-4" style={{ borderColor: "var(--border)" }}>
            <div
              className="flex items-center gap-2 px-3 py-2 mb-2 text-xs font-bold rounded-lg border-2"
              style={{
                borderColor: "var(--border)",
                color: "var(--text-primary)",
                background: liveStats.connected ? "var(--accent-green)" : "var(--surface-2)",
              }}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: liveStats.connected ? "#0a0a0a" : "var(--status-critical)" }}
              />
              {liveStats.connected ? "LIVE" : "DISCONNECTED"}
            </div>
            <button
              onClick={logout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-bold brutal-border brutal-press"
              style={{ color: "var(--text-primary)", background: "var(--surface-1)" }}
            >
              <LogoutIcon />
              Log out
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 relative">
          <Outlet />
        </main>
      </div>
    </LiveStatsContext.Provider>
  );
}

function DashboardIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

function DevicesIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" strokeLinecap="round" />
    </svg>
  );
}

function BandwidthIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M3 17l5-5 4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 00.34 1.87l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.7 1.7 0 00-1.87-.34 1.7 1.7 0 00-1.03 1.55V21a2 2 0 01-4 0v-.09A1.7 1.7 0 008.5 19.4a1.7 1.7 0 00-1.87.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.7 1.7 0 004.6 15a1.7 1.7 0 00-1.55-1.03H3a2 2 0 010-4h.09A1.7 1.7 0 004.6 8.5a1.7 1.7 0 00-.34-1.87l-.06-.06a2 2 0 112.83-2.83l.06.06A1.7 1.7 0 008.5 4.6a1.7 1.7 0 001.03-1.55V3a2 2 0 014 0v.09A1.7 1.7 0 0015.4 4.6a1.7 1.7 0 001.87-.34l.06-.06a2 2 0 112.83 2.83l-.06.06A1.7 1.7 0 0019.4 8.5c.14.36.5 1.03 1.55 1.03H21a2 2 0 010 4h-.09A1.7 1.7 0 0019.4 15z" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
