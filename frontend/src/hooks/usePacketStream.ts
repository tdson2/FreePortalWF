import { useEffect, useRef, useState } from "react";
import { WS_BASE_URL, getToken } from "../lib/api";
import type { Packet, PacketBatch } from "../lib/types";

const MAX_PACKETS = 300;

export function usePacketStream(ip: string | null, paused: boolean) {
  const [packets, setPackets] = useState<Packet[]>([]);
  const [connected, setConnected] = useState(false);
  const pausedRef = useRef(paused);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    setPackets([]);
    if (!ip) return;

    let socket: WebSocket | null = null;
    let cancelled = false;

    function connect() {
      const token = getToken();
      if (!token || !ip) return;

      socket = new WebSocket(`${WS_BASE_URL}/ws/packets?token=${encodeURIComponent(token)}&ip=${encodeURIComponent(ip)}`);

      socket.onopen = () => setConnected(true);
      socket.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          reconnectRef.current = setTimeout(connect, 3000);
        }
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = (event) => {
        if (pausedRef.current) return;
        try {
          const data = JSON.parse(event.data) as PacketBatch;
          if (data.type === "packets" && data.packets.length) {
            setPackets((prev) => [...data.packets, ...prev].slice(0, MAX_PACKETS));
          }
        } catch {
          // ignore malformed frames
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      socket?.close();
      setConnected(false);
    };
  }, [ip]);

  function clear() {
    setPackets([]);
  }

  return { packets, connected, clear };
}
