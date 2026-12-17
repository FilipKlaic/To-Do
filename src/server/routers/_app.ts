import { router } from "../trpc";
import { todoRouter } from "./todo";
import { nodeRedRouter } from "./nodeRed";

// Huvudroutern, samlar alla routers på ett ställe
export const appRouter = router({
  todo: todoRouter,
  nodeRed: nodeRedRouter,
});

// Typen som klienten använder, så får vi typer hela vägen till frontend
export type AppRouter = typeof appRouter;
