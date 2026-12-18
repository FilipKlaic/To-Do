import { NODE_RED_URL } from "@/lib/node-red";

export async function reportTodoCompleted(id: string): Promise<void> {
  try {
    await fetch(`${NODE_RED_URL}/todo-completed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(2000),
    });
  } catch (error) {
    console.warn("Couldn't report completed todo to Node-RED:", error);
  }
}
