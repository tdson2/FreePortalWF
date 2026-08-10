export interface ApStatus {
  is_running: boolean;
  ssid: string;
  channel: number;
  connected_stations: number;
  ap_interface: string;
  wan_interface: string;
}

export interface ApConfig {
  ssid: string;
  password: string;
  is_open: boolean;
  channel: number;
  band: string;
}

export interface DeviceRates {
  rx_bps?: number;
  tx_bps?: number;
  rx_bytes?: number;
  tx_bytes?: number;
}

export interface Device {
  id: number;
  mac_address: string;
  friendly_name: string | null;
  last_ip: string | null;
  last_hostname: string | null;
  is_blocked: boolean;
  is_online: boolean;
  is_portal_authorized: boolean;
  portal_name: string | null;
  portal_phone: string | null;
  first_seen: string;
  last_seen: string;
  total_rx_bytes: number;
  total_tx_bytes: number;
  rx_bps: number;
  tx_bps: number;
}

export interface LiveDevice {
  id: number;
  mac_address: string;
  friendly_name: string | null;
  last_ip: string | null;
  is_online: boolean;
  is_blocked: boolean;
  rx_bps: number;
  tx_bps: number;
  total_rx_bytes: number;
  total_tx_bytes: number;
}

export interface LiveSnapshot {
  type: "snapshot";
  timestamp: string | null;
  totals: {
    total_rx_bps: number;
    total_tx_bps: number;
    device_count: number;
  };
  devices: LiveDevice[];
}

export interface BandwidthHistoryPoint {
  timestamp: string;
  rx_rate_bps: number;
  tx_rate_bps: number;
}

export interface Packet {
  timestamp: number;
  protocol: "TCP" | "UDP" | "ICMP" | "ARP" | "OTHER";
  direction: "in" | "out" | "local";
  src_ip: string;
  src_port: number | null;
  dst_ip: string;
  dst_port: number | null;
  length: number;
  info: string;
  raw_dump: string;
}

export interface PacketBatch {
  type: "packets";
  packets: Packet[];
}

export interface PacketCaptureStatus {
  available: boolean;
  last_error: string | null;
}

export interface CaptureSettings {
  retention_hours: number;
  capture_udp: boolean;
}

export interface IpInfo {
  ip: string;
  is_private: boolean;
  hostname: string | null;
  org: string | null;
  isp: string | null;
  asn: string | null;
  country: string | null;
  country_code: string | null;
  city: string | null;
  error: string | null;
}

export interface HostStats {
  cpu_percent: number;
  memory_percent: number;
  memory_used_mb: number;
  memory_total_mb: number;
  wan_interface: { name: string; rx_bytes: number; tx_bytes: number };
  ap_interface: { name: string; rx_bytes: number; tx_bytes: number };
}
