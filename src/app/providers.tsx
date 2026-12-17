"use client";

import { createTheme, MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import type { ReactNode } from "react";
import { TRPCReactProvider } from "@/trpc/client";

const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
});

// Lägger in Mantine, notiser och tRPC runt hela appen
export function Providers({ children }: { children: ReactNode }) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <Notifications position="top-right" />
      <TRPCReactProvider>{children}</TRPCReactProvider>
    </MantineProvider>
  );
}
