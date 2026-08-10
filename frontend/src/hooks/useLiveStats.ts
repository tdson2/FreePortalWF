import { useEffect, useRef, useState } from "react";
import { WS_BASE_URL, getToken } from "../lib/api";
import type { LiveSnapshot } from "../lib/types";

export function useLiveStats() {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let cancelled = false;

    function connect() {
      const token = getToken();
      if (!token) return;

      socket = new WebSocket(`${WS_BASE_URL}/ws/live?token=${encodeURIComponent(token)}`);

      socket.onopen = () => setConnected(true);
      socket.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          reconnectRef.current = setTimeout(connect, 3000);
        }
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as LiveSnapshot;
          if (data.type === "snapshot") setSnapshot(data);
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
    };
  }, []);

  return { snapshot, connected };
}
