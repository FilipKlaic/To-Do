import { z } from "zod";
import { publicProcedure, router } from "../trpc";
import { TRPCError } from "@trpc/server";
import { Prisma } from "@/generated/prisma/client";
import { reportTodoCompleted } from "../node-red-events";

const id = z.string().min(1);
const title = z.string().trim().min(1, "Title can't be empty").max(200);
const notes = z.string().trim().max(800);

// Om uppgiften inte finns (P2025) skickas ett NOT_FOUND
function rethrowNotFound(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  ) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "This task no longer exists",
    });
  }
  throw error;
}

export const todoRouter = router({
  // Hämtar alla uppgifter, ej klara först och nyast överst
  list: publicProcedure.query(({ ctx }) =>
    ctx.prisma.todo.findMany({
      orderBy: [{ completed: "asc" }, { createdAt: "desc" }],
    }),
  ),

  // Skapar en ny uppgift
  create: publicProcedure
    .input(z.object({title, notes: notes.optional() }))
    .mutation(({ ctx, input }) =>
      ctx.prisma.todo.create({ data: { title: input.title, notes: input.notes } }),
    ),

  // Uppdaterar titel och/eller om den är klar
  update: publicProcedure
    .input(
      z.object({
        id,
        title: title.optional(),
        notes: notes.optional(),
        completed: z.boolean().optional(),
      }),
    )
    .mutation(async ({ ctx, input: { id, ...data } }) => {
      const todo = await ctx.prisma.todo
        .update({ where: { id }, data })
        .catch(rethrowNotFound);

      // Node-RED räknar alla uppgifter som någonsin blivit klara
      if (data.completed) await reportTodoCompleted(id);

      return todo;
    }),

  // Tar bort en uppgift
  delete: publicProcedure
    .input(z.object({ id }))
    .mutation(({ ctx, input }) =>
      ctx.prisma.todo
        .delete({ where: { id: input.id } })
        .catch(rethrowNotFound),
    ),

  // Tar bort alla klara uppgifter och returnerar hur många det var
  clearCompleted: publicProcedure.mutation(async ({ ctx }) => {
    const { count } = await ctx.prisma.todo.deleteMany({
      where: { completed: true },
    });
    return { count };
  }),
});
