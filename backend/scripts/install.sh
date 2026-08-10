#!/usr/bin/env bash
# Installs the FreePortalWF backend as a systemd service on a Debian/Ubuntu
# host, controlling an *existing* NetworkManager WiFi hotspot connection
# (rather than taking the interface over with hostapd) so it doesn't
# disrupt anyone already connected to it.
#
# Run as root (sudo ./install.sh); the service itself ends up running as
# whichever user invoked sudo, not root — see the comment in
# systemd/freeportalwf-backend.service for why.
set -euo pipefail

INSTALL_DIR="/opt/freeportalwf/backend"
TARGET_USER="${SUDO_USER:-$(logname)}"

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root: sudo ./install.sh" >&2
  exit 1
fi

if ! id "$TARGET_USER" &>/dev/null; then
  echo "Could not determine a non-root target user (got '$TARGET_USER')." >&2
  echo "Run this via 'sudo ./install.sh' from that user's own shell." >&2
  exit 1
fi

echo "==> Installing system packages (dnsmasq, iptables, tcpdump, python3-venv)"
apt-get update
apt-get install -y dnsmasq iptables tcpdump python3-venv python3-pip

echo "==> Copying application to ${INSTALL_DIR}"
mkdir -p "$INSTALL_DIR"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
rsync -a --exclude=".venv" --exclude="__pycache__" --exclude="*.db" "$SCRIPT_DIR"/ "$INSTALL_DIR"/
chown -R "$TARGET_USER" "$INSTALL_DIR"

if [[ ! -f "$INSTALL_DIR/.env" ]]; then
  cp "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env"
  chown "$TARGET_USER" "$INSTALL_DIR/.env"
  echo "    Created ${INSTALL_DIR}/.env from example — EDIT THIS before starting the service."
  echo "    In particular: WFP_AP_INTERFACE, WFP_NM_CONNECTION_NAME (must match an existing"
  echo "    'nmcli connection show' entry), and WFP_SECRET_KEY."
fi

echo "==> Creating Python virtualenv and installing dependencies"
sudo -u "$TARGET_USER" python3 -m venv "$INSTALL_DIR/.venv"
sudo -u "$TARGET_USER" "$INSTALL_DIR/.venv/bin/pip" install --upgrade pip
sudo -u "$TARGET_USER" "$INSTALL_DIR/.venv/bin/pip" install -r "$INSTALL_DIR/requirements.txt"

echo "==> Granting ${TARGET_USER} passwordless sudo for iptables, tcpdump, and the DHCP lease file"
echo "    (nmcli needs no elevation; these do since they aren't polkit-mediated)"
SUDOERS_FILE="/etc/sudoers.d/freeportalwf"
cat > "$SUDOERS_FILE" <<EOF
${TARGET_USER} ALL=(root) NOPASSWD: /usr/sbin/iptables
${TARGET_USER} ALL=(root) NOPASSWD: /usr/bin/tcpdump
${TARGET_USER} ALL=(root) NOPASSWD: /bin/cat /var/lib/NetworkManager/dnsmasq-*.leases
EOF
chmod 440 "$SUDOERS_FILE"
visudo -c -f "$SUDOERS_FILE"

echo "==> Installing systemd unit"
sed "s/__TARGET_USER__/${TARGET_USER}/" "$INSTALL_DIR/systemd/freeportalwf-backend.service" \
  > /etc/systemd/system/freeportalwf-backend.service
systemctl daemon-reload
systemctl enable freeportalwf-backend.service

cat <<EOF

Done. Next steps:
  1. Edit ${INSTALL_DIR}/.env — set WFP_AP_INTERFACE to your WiFi interface,
     WFP_NM_CONNECTION_NAME to the existing hotspot connection's name
     (check with: nmcli connection show), and a real WFP_SECRET_KEY.
  2. sudo systemctl start freeportalwf-backend
  3. Build/serve the frontend (see repo README) pointed at this host's
     port 8000, log in, and use the dashboard to manage that hotspot.
EOF
