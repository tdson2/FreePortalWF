import { createContext, useContext } from "react";
import type { LiveSnapshot } from "../lib/types";

interface LiveStatsValue {
  snapshot: LiveSnapshot | null;
  connected: boolean;
}

export const LiveStatsContext = createContext<LiveStatsValue>({ snapshot: null, connected: false });

export function useLiveStatsContext(): LiveStatsValue {
  return useContext(LiveStatsContext);
}
