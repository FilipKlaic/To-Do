"use client";

import {
  Alert,
  Badge,
  Box,
  Button,
  Center,
  Code,
  Group,
  Loader,
  Text,
} from "@mantine/core";
import {
  IconArrowLeft,
  IconExternalLink,
  IconRefresh,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTRPC } from "@/trpc/client";
import { NODE_RED_URL } from "@/lib/node-red";

// Visar Node-RED-editorn inne i appen, med en liten meny ovanför
export function NodeRedEditor() {
  const trpc = useTRPC();
  // Hämtas inte om vid fönsterbyte, så editorn laddas inte om i onödan
  const status = useQuery(
    trpc.nodeRed.status.queryOptions(undefined, {
      refetchOnWindowFocus: false,
    }),
  );
  const online = status.data?.online === true;

  return (
    <Box h="100dvh" style={{ display: "flex", flexDirection: "column" }}>
      <Group
        px="md"
        py="xs"
        justify="space-between"
        style={{
          flexShrink: 0,
          borderBottom: "1px solid var(--mantine-color-default-border)",
        }}
      >
        <Group gap="sm">
          <Button
            component={Link}
            href="/"
            variant="subtle"
            color="gray"
            leftSection={<IconArrowLeft size={16} />}
          >
            To-do
          </Button>
          <Text fw={600}>Node-RED</Text>
          {status.data && (
            <Badge color={online ? "green" : "red"} variant="light">
              {online
                ? `Running${status.data.version ? ` · v${status.data.version}` : ""}`
                : "Not running"}
            </Badge>
          )}
        </Group>

        <Button
          component="a"
          href={NODE_RED_URL}
          target="_blank"
          rel="noreferrer"
          variant="default"
          leftSection={<IconExternalLink size={16} />}
        >
          Open in new tab
        </Button>
      </Group>

      <Box style={{ flex: 1, minHeight: 0 }}>
        {status.isPending ? (
          <Center h="100%">
            <Loader />
          </Center>
        ) : online ? (
          <iframe
            src={NODE_RED_URL}
            title="Node-RED editor"
            style={{ display: "block", width: "100%", height: "100%", border: 0 }}
          />
        ) : (
          <Center h="100%" p="md">
            <Alert color="red" title="Node-RED isn't running" maw={480}>
              <Text size="sm">Start the container, then try again:</Text>
              <Code block my="sm">
                docker start nodered
              </Code>
              <Button
                size="xs"
                leftSection={<IconRefresh size={14} />}
                loading={status.isFetching}
                onClick={() => status.refetch()}
              >
                Try again
              </Button>
            </Alert>
          </Center>
        )}
      </Box>
    </Box>
  );
}
