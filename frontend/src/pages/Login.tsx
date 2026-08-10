import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { Input, Label } from "../components/ui/Input";
import ThemeToggle from "../components/ui/ThemeToggle";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username, password);
      navigate("/", { replace: true });
    } catch {
      setError("Invalid username or password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center relative overflow-hidden"
      style={{ background: "var(--surface-2)" }}
    >
      <div className="blob-bg" />

      <div className="absolute top-6 right-6 z-10">
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-sm p-8 relative z-10" tilt="left">
        <div className="flex items-center gap-3 mb-8">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center text-xl font-black brutal-border brutal-shadow-sm rotate-6"
            style={{
              background: "linear-gradient(135deg, var(--accent-pink), var(--accent-violet))",
              color: "#0a0a0a",
            }}
          >
            W
          </div>
          <div>
            <div className="display-heading text-lg" style={{ color: "var(--text-primary)" }}>
              FreePortalWF
            </div>
            <div className="eyebrow" style={{ color: "var(--text-muted)" }}>
              WiFi Sharing Portal
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <Label>Username</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          </div>

          <div className="mb-2">
            <Label>Password</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>

          {error && (
            <p className="text-xs font-bold mt-2" style={{ color: "var(--status-critical)" }}>
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading} accent="var(--accent-yellow)" className="w-full mt-6">
            {loading ? "Signing in…" : "Sign in →"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
