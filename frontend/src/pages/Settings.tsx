import { useEffect, useState, type FormEvent } from "react";
import PageHeader from "../components/PageHeader";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import { Input, Label, Select } from "../components/ui/Input";
import { api } from "../lib/api";
import type { ApConfig, CaptureSettings } from "../lib/types";

export default function Settings() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Access point configuration and account security" />
      <div className="px-8 pb-10 space-y-6 max-w-xl">
        <ApConfigCard />
        <PacketCaptureCard />
        <PasswordCard />
      </div>
    </>
  );
}

function PacketCaptureCard() {
  const [config, setConfig] = useState<CaptureSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.get<CaptureSettings>("/api/devices/capture/settings").then((res) => setConfig(res.data));
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.put<CaptureSettings>("/api/devices/capture/settings", config);
      setConfig(res.data);
      setMessage("Saved. Applies immediately, no restart needed.");
    } catch (err: any) {
      setMessage(err?.response?.data?.detail ?? "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  if (!config) return null;

  return (
    <Card className="p-6" accent="var(--accent-green)">
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
          Packet capture
        </h2>

        <div>
          <Label>Retention window (hours)</Label>
          <Input
            type="number"
            min={0.1}
            max={168}
            step={0.1}
            value={config.retention_hours}
            onChange={(e) => setConfig({ ...config, retention_hours: Number(e.target.value) })}
          />
          <p className="text-xs mt-1 font-mono-data" style={{ color: "var(--text-muted)" }}>
            Packets older than this are dropped from memory. Live packets/Packet detail pages only
            ever show what's inside this window.
          </p>
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={config.capture_udp}
            onChange={(e) => setConfig({ ...config, capture_udp: e.target.checked })}
            className="w-5 h-5 accent-[var(--accent-pink)]"
          />
          <span className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
            Capture UDP packets
          </span>
        </label>
        <p className="text-xs -mt-2 font-mono-data" style={{ color: "var(--text-muted)" }}>
          When off, UDP is dropped at capture time — not recorded, not streamed live, not counted
          in the protocol breakdown. Off is a good default if UDP broadcast/multicast noise (mDNS,
          SSDP...) is drowning out the traffic you actually care about.
        </p>

        {message && (
          <p className="text-xs font-mono-data font-bold" style={{ color: "var(--text-secondary)" }}>
            {message}
          </p>
        )}

        <Button type="submit" disabled={saving} accent="var(--accent-green)">
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </form>
    </Card>
  );
}

function ApConfigCard() {
  const [config, setConfig] = useState<ApConfig | null>(null);
  const [openNetwork, setOpenNetwork] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api.get<ApConfig>("/api/ap/config").then((res) => {
      setConfig(res.data);
      setOpenNetwork(res.data.is_open);
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    if (!openNetwork && config.password.length < 8) {
      setMessage("Password must be at least 8 characters, or check \"Open network\" to remove it.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.put<ApConfig>("/api/ap/config", {
        ssid: config.ssid,
        password: openNetwork ? "" : config.password,
        channel: config.channel,
        band: config.band,
      });
      setConfig(res.data);
      setOpenNetwork(res.data.is_open);
      setMessage("Saved. Changes apply immediately if the AP is running.");
    } catch (err: any) {
      setMessage(err?.response?.data?.detail ?? "Failed to save configuration");
    } finally {
      setSaving(false);
    }
  }

  if (!config) return null;

  return (
    <Card className="p-6" accent="var(--accent-orange)">
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
          Access point
        </h2>

        <div>
          <Label>Network name (SSID)</Label>
          <Input value={config.ssid} maxLength={32} onChange={(e) => setConfig({ ...config, ssid: e.target.value })} />
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={openNetwork}
            onChange={(e) => setOpenNetwork(e.target.checked)}
            className="w-5 h-5 accent-[var(--accent-pink)]"
          />
          <span className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
            Open network (no password)
          </span>
        </label>

        {openNetwork && (
          <p className="text-xs font-mono-data font-bold" style={{ color: "var(--status-critical)" }}>
            ⚠ Anyone in range can connect without entering anything — there's no WiFi-level
            authentication. Combine with the captive portal (name/phone) if you still want to know
            who's using it.
          </p>
        )}

        {!openNetwork && (
          <div>
            <Label>Password (WPA2, min 8 characters)</Label>
            <Input
              value={config.password}
              minLength={8}
              maxLength={63}
              onChange={(e) => setConfig({ ...config, password: e.target.value })}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Channel (0 = auto)</Label>
            <Input
              type="number"
              min={0}
              max={165}
              value={config.channel}
              onChange={(e) => setConfig({ ...config, channel: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label>Band</Label>
            <Select value={config.band} onChange={(e) => setConfig({ ...config, band: e.target.value })}>
              <option value="bg">2.4GHz</option>
              <option value="a">5GHz</option>
            </Select>
          </div>
        </div>

        {message && (
          <p className="text-xs font-mono-data font-bold" style={{ color: "var(--text-secondary)" }}>
            {message}
          </p>
        )}

        <Button type="submit" disabled={saving} accent="var(--accent-orange)">
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.post("/api/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setMessage("Password updated.");
      setIsError(false);
      setCurrentPassword("");
      setNewPassword("");
    } catch (err: any) {
      setMessage(err?.response?.data?.detail ?? "Failed to update password");
      setIsError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6" accent="var(--accent-pink)">
      <form onSubmit={handleSubmit} className="space-y-4">
        <h2 className="display-heading text-xl" style={{ color: "var(--text-primary)" }}>
          Dashboard account
        </h2>

        <div>
          <Label>Current password</Label>
          <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        </div>
        <div>
          <Label>New password (min 8 characters)</Label>
          <Input type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        </div>

        {message && (
          <p className="text-xs font-mono-data font-bold" style={{ color: isError ? "var(--status-critical)" : "var(--text-secondary)" }}>
            {message}
          </p>
        )}

        <Button type="submit" disabled={saving} accent="var(--accent-pink)">
          {saving ? "Updating…" : "Update password"}
        </Button>
      </form>
    </Card>
  );
}
