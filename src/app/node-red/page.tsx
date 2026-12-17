import type { Metadata } from "next";
import { NodeRedEditor } from "@/components/NodeRedEditor";

export const metadata: Metadata = {
  title: "Node-RED · To-do",
};

// Sidan där man bygger flöden i Node-RED, inne i appen
export default function NodeRedPage() {
  return <NodeRedEditor />;
}
