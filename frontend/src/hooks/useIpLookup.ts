import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { IpInfo } from "../lib/types";

// Module-level cache shared across every call site — the backend already
// caches for an hour, this just saves a round-trip when the same IP shows
// up again in the same session (e.g. re-opening the same packet).
const cache = new Map<string, IpInfo>();

export function useIpLookup(ip: string | null) {
  const [info, setInfo] = useState<IpInfo | null>(ip ? cache.get(ip) ?? null : null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!ip) {
      setInfo(null);
      return;
    }
    const cached = cache.get(ip);
    if (cached) {
      setInfo(cached);
      return;
    }

    let cancelled = false;
    setLoading(true);
    api
      .get<IpInfo>(`/api/lookup/${encodeURIComponent(ip)}`)
      .then((res) => {
        if (cancelled) return;
        cache.set(ip, res.data);
        setInfo(res.data);
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ip]);

  return { info, loading };
}
