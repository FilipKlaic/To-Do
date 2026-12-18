import { publicProcedure, router } from "../trpc";
import { NODE_RED_URL } from "@/lib/node-red";

export const nodeRedRouter = router({
  // Kollar om Node-RED är igång (och vilken version), ger upp efter 3 sek
  status: publicProcedure.query(
    async (): Promise<{ online: boolean; version: string | null }> => {
      try {
        const res = await fetch(`${NODE_RED_URL}/settings`, {
          signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) return { online: false, version: null };
        const settings: { version?: string } = await res.json();
        return { online: true, version: settings.version ?? null };
      } catch {
        return { online: false, version: null };
      }
    },
  ),

  // Hämtar hur många uppgifter som någonsin blivit klara, räknat av Node-RED-flödet.
  // null betyder att Node-RED inte svarar eller att flödet inte är deployat
  completedCount: publicProcedure.query(async (): Promise<number | null> => {
    try {
      const res = await fetch(`${NODE_RED_URL}/todo-completed/count`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const body: { count?: unknown } = await res.json();
      return typeof body.count === "number" ? body.count : null;
    } catch {
      return null;
    }
  }),
});
