// Adressen till Node-RED. NEXT_PUBLIC_ gör att både servern och webbläsaren kan läsa den
export const NODE_RED_URL =
  process.env.NEXT_PUBLIC_NODE_RED_URL ?? "http://127.0.0.1:1880";
