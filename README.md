# FreePortalWF

A self-hosted WiFi sharing portal for Linux. It controls an existing
NetworkManager WiFi hotspot on the host and ships a React dashboard to
monitor who's connected, live bandwidth, and historical usage.

## Architecture

```
backend/   FastAPI service — starts/stops/configures the AP via nmcli,
           tracks devices via NetworkManager's own DHCP leases, accounts
           per-client bandwidth via iptables byte counters, exposes REST
           + a /ws/live websocket.
frontend/  React + TypeScript + Vite dashboard (Tailwind, Recharts).
```

**Why nmcli instead of hostapd:** on a desktop/laptop Linux install the WiFi
card is normally already managed by NetworkManager, often with an existing
hotspot connection profile (created via `nmcli device wifi hotspot`,
GNOME/KDE settings, or nm-connection-editor). Taking the interface away from
NetworkManager to run hostapd directly would drop anyone currently
connected. Instead, the backend drives that same NM connection profile —
`nmcli connection up/down/modify <name>` — so it can start, stop, and
reconfigure the AP without disrupting it. NetworkManager also owns
DHCP/DNS for the AP (its own bundled dnsmasq instance) and NAT/IP-forwarding
(`ipv4.method=shared` auto-masquerades via whichever interface holds the
default route), so the backend doesn't duplicate either.

What NetworkManager does *not* do is per-client bandwidth accounting or
listing associated stations the way `hostapd_cli` would. For that:

- **Bandwidth**: two iptables `mangle` rules per client IP (source-match and
  destination-match, target `RETURN`) get added to a dedicated `WFP_ACCT`
  chain hooked into `FORWARD`. The backend polls the rule counters every
  `WFP_POLL_INTERVAL_SECONDS` (default 2s), diffs them into instantaneous
  bit rates, stores samples in SQLite for history charts, and pushes a
  snapshot to every connected dashboard over WebSocket.
- **Devices online/offline**: read from `ip neigh show dev <ap_interface>`
  (the ARP/NDP cache) cross-referenced with NetworkManager's DHCP lease
  file, since `iw`/`hostapd_cli` station listing isn't available.
- **Per-device packet inspection** (the Device Detail page): a single
  `tcpdump -q -n -X -l` process reads the whole AP interface. Each packet's
  summary line (protocol, src/dst IP:port, length, timestamp) is fanned out
  into per-IP ring buffers plus any live WebSocket subscribers, same as
  before — but `-X` also captures the full hex+ASCII dump of every frame
  (headers *and* payload), shown on the Packet Detail page. This is a
  deliberate scope choice for an operator inspecting their own network (the
  same thing `tcpdump -X` at the command line shows); HTTPS/TLS traffic
  (most of what a modern network carries) only ever appears as ciphertext
  here, since nothing is being decrypted. The Live packets table also
  supports filtering by protocol, source, destination, and a payload text
  search (client-side, over whatever's currently buffered).
- **"Who is this IP?"** (the Packet Detail page, `app/services/ip_lookup.py`):
  reverse DNS via the system resolver for any IP, plus — for public IPs only —
  org/ISP/ASN/country/city from `https://ipwho.is` (free, keyless, HTTPS).
  Private/loopback/link-local/multicast addresses are never sent to that API;
  results are cached in memory for an hour either way.
- **Captive portal** (`app/api/routes/portal.py`, unauthenticated by design):
  a brand-new device (`Device.is_portal_authorized = False` by default) gets
  two things every poll cycle until it registers: a `nat` PREROUTING DNAT
  rule sending its plain HTTP (port 80) traffic to this app's own `/portal`
  page instead of wherever it was headed, and a `FORWARD` DROP rule
  blocking everything else — the same combination public WiFi hotspots use
  to pop up "Sign in to Wi-Fi network" automatically. Submitting the
  name/phone form looks the requester up by source IP, marks that `Device`
  row authorized, and lifts both rules immediately (no waiting for the next
  poll). Turn the whole thing off with `WFP_PORTAL_ENABLED=false` in `.env`
  if you just want an open/WPA2 network with no gate.

iptables and tcpdump both need root; nmcli does not (it's authorized over
D-Bus via polkit — see **Security notes** below for how that's scoped).

## Requirements

- A Linux host with a WiFi adapter, already reachable via NetworkManager,
  ideally with an existing hotspot connection profile to point the backend
  at (`nmcli connection show` — the `TYPE` column says `wifi` and
  `802-11-wireless.mode` is `ap`). If none exists yet, create one first:
  `nmcli device wifi hotspot ifname <wifi-iface> ssid <name> password <pass>`.
- A second interface (or the same box's existing uplink) with internet
  access — NetworkManager NATs through whichever interface currently holds
  the default route, so nothing needs to be configured for this explicitly.
- `iptables`, `tcpdump`, and `dnsmasq` (the latter is what NetworkManager
  itself uses for the hotspot's DHCP server — it needs to be installed, but
  the backend never manages it directly).

## Running it (this machine)

1. **One-time, requires your sudo password** — three things need root and
   aren't polkit-mediated the way nmcli is: iptables (bandwidth accounting +
   the "block device" button), tcpdump (the Device Detail page's live packet
   view), and reading NetworkManager's DHCP lease file (root-only,
   `chmod 600`) to enrich device hostnames. Grant your user narrowly-scoped
   NOPASSWD rules for exactly those, nothing else:

   ```bash
   cat <<EOF | sudo tee /etc/sudoers.d/freeportalwf
   $USER ALL=(root) NOPASSWD: /usr/sbin/iptables
   $USER ALL=(root) NOPASSWD: /usr/bin/tcpdump
   $USER ALL=(root) NOPASSWD: /bin/cat /var/lib/NetworkManager/dnsmasq-*.leases
   EOF
   sudo chmod 440 /etc/sudoers.d/freeportalwf
   ```

   Everything else (nmcli, the backend process itself) runs as your normal
   user — confirmed via `nmcli general permissions`, which shows
   `network-control: yes` (not `auth`) for accounts in the usual admin
   groups, so no further privilege escalation is needed. Without the rule
   above, bandwidth and the packet view stay empty and device hostnames stay
   blank, but the app still runs — everything else (SSID/status,
   connected-device IPs and MACs via the ARP table) works either way.

2. **Point the backend at your real hotspot connection** — edit
   `backend/.env` (copy from `.env.example` if it doesn't exist yet):
   `WFP_AP_INTERFACE` (your WiFi interface name, e.g. `wlo1`) and
   `WFP_NM_CONNECTION_NAME` (the exact name from `nmcli connection show` —
   e.g. `Hotspot`).

3. **Run both servers:**

   ```bash
   # Backend
   cd backend
   source .venv/bin/activate   # or: python3 -m venv .venv && pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8000

   # Frontend (separate shell)
   cd frontend
   npm install    # first time only
   npm run dev
   ```

4. Open the dashboard (Vite prints the local URL, typically
   `http://localhost:5173`) and log in with `WFP_ADMIN_USERNAME` /
   `WFP_ADMIN_PASSWORD` from `.env` (defaults `admin` / `admin123` — change
   this from **Settings** immediately, it's only a bootstrap value).

To run it as a persistent systemd service instead of a foreground process,
use `sudo backend/scripts/install.sh` (installs to `/opt/freeportalwf`,
writes the sudoers rule above automatically, and enables the service under
your own user — see the script for what it changes before running it).

**A note on testing this build**: if your host already has a hotspot with
real devices connected to it (check `nmcli connection show --active` before
touching anything), pressing **Stop AP** or changing the SSID/password from
**Settings** will disconnect them. Read-only pieces (Dashboard numbers,
Devices list, Bandwidth history) are safe to try immediately; treat the
AP start/stop toggle and config form as an action with real consequences for
whoever's currently on that network, not a test button.

## Local development (no real WiFi hardware required)

The backend runs fine without NetworkManager/iptables installed —
network-control calls degrade to a harmless "command not found" result
instead of crashing, so you can develop the dashboard and API against an
empty device list. Same two commands as step 3 above.

## Security notes

- `WFP_SECRET_KEY` **must** be changed from its default before exposing the
  dashboard beyond localhost — it signs the JWTs that gate every API route.
- The sudoers rule above is scoped to exactly one binary (`/usr/sbin/iptables`)
  for exactly one user — not a blanket NOPASSWD:ALL. Still, anyone who can
  reach the backend process can run arbitrary iptables commands as root
  through it (the app validates its own arguments, but the sudo rule itself
  doesn't distinguish which arguments); don't expose the backend's port
  beyond a trusted network without additional auth/network controls in front
  of it.
- The AP password is visible to `nmcli --show-secrets` for any user with
  NetworkManager admin permissions on the host — same exposure as using
  `nmcli`/GNOME Settings directly, not something this app adds.
- The packet capture view shows full frame content, including unencrypted
  payload — anything sent over plain HTTP, DNS, or other cleartext protocols
  on the shared network is readable from the Packet Detail page (HTTPS/TLS
  stays ciphertext, since nothing is decrypted). Anyone with dashboard
  access can see that for any connected device; there's no per-device access
  control on top of the single admin login, and no per-packet retention
  limit beyond the in-memory ring buffer (last ~300 packets per device, lost
  on backend restart — nothing is written to disk).
- The Packet Detail page's "who is this?" lookup sends **public** destination
  IPs (never private/local ones) to ipwho.is over HTTPS to resolve org/ASN/
  country/city — this is the same information a public WHOIS/geo-IP lookup
  would reveal about any internet address, but it does mean that third-party
  service sees which public IPs your network's devices have talked to,
  looked up one at a time as you open packet details (not automatically,
  and not for every packet).
- The captive portal takes name/phone at face value — there's no SMS/call
  verification, so treat it as "who claims to be using this," not a verified
  identity. It's also unauthenticated by nature (any device must be able to
  reach it before proving anything), so `/portal/register` will authorize
  whichever device's IP made the request; on a network where clients could
  spoof another device's IP this isn't a strong guarantee. Submitted
  name/phone are stored in plaintext in the same SQLite file as everything
  else — back it up/handle it accordingly if that's personal data in your
  jurisdiction.
- Setting the AP to an **open network** (Settings → uncheck nothing, or
  submit an empty password) removes WiFi-level authentication entirely —
  anyone in range can associate. The captive portal (if enabled) still gates
  actual internet access behind the name/phone form either way.
- The dashboard has no HTTPS termination built in — put it behind nginx/Caddy
  with TLS if it's reachable outside your LAN.

## Repo layout

```
backend/
  app/
    api/routes/   auth, ap, devices, bandwidth, system, ws
    core/         settings (env-driven), JWT + password hashing
    db/           SQLAlchemy models (User, Device, TrafficSample)
    services/     wifi_ap (nmcli control), dnsmasq (lease-file reader),
                  network (iptables accounting/blocking), packet_capture
                  (tcpdump-based header inspection), device sync,
                  bandwidth polling, host system stats
    ws/           websocket connection manager
  scripts/install.sh          Debian/Ubuntu systemd install (writes the
                               sudoers rule, enables the service as your user)
  systemd/                    freeportalwf-backend.service
frontend/
  src/
    pages/        Dashboard, Devices, DeviceDetail, Bandwidth, Settings, Login
    components/    Layout, charts, stat cards, tables
    context/       auth state, shared live-websocket state
    hooks/         useLiveStats (/ws/live), usePacketStream (/ws/packets)
    lib/           API client, shared types, formatters
```
