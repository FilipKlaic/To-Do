import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import { prisma } from "./db";
import { ZodError } from "zod";

// Det här får varje procedure tillgång till via ctx
export async function createContext() {
  return { prisma };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  // Gör om Zod-fel till ett läsbart meddelande som vi kan visa i UI:t
  errorFormatter({ shape, error }) {
    if (error.cause instanceof ZodError) {
      return {
        ...shape,
        message: error.cause.issues.map((issue) => issue.message).join(", "),
      };
    }
    return shape;
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;
