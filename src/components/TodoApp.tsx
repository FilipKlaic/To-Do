"use client";

import {
  ActionIcon,
  Box,
  SegmentedControl,
  useComputedColorScheme,
  useMantineColorScheme,
  Button,
  Container,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import {
  IconMoon,
  IconSitemap,
  IconSun,
  IconTrophy,
} from "@tabler/icons-react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTRPC } from "@/trpc/client";
import { ToDoItem } from "./TodoItem";
import { notifications } from "@mantine/notifications";

type Filter = "all" | "active" | "completed";

// Huvudkomponenten, här finns listan, formuläret och filtren
export function ToDoApp() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState("");
  const [newNote, setNewNote] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const todosQuery = useQuery(trpc.todo.list.queryOptions());
  const listKey = trpc.todo.list.queryKey();
  // Hämtar listan på nytt från servern
  const refreshList = () =>
    queryClient.invalidateQueries({ queryKey: listKey });
  // Hämtar Node-RED:s räknare på nytt (loggen längst ner)
  const allTimeKey = trpc.nodeRed.completedCount.queryKey();
  const refreshAllTimeCount = () =>
    queryClient.invalidateQueries({ queryKey: allTimeKey });

  const todos = todosQuery.data ?? [];
  const activeCount = todos.filter((todo) => !todo.completed).length;
  const completedCount = todos.length - activeCount;

  // Visar bara de uppgifter som matchar valt filter
  const visibleTodos = todos.filter((todo) => {
    if (filter === "active") return !todo.completed;
    if (filter === "completed") return todo.completed;
    return true;
  });

  // Uppdaterar direkt i UI:t (optimistiskt) och backar om det blir fel
  const updateToDo = useMutation(
    trpc.todo.update.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({ queryKey: listKey });
        const previous = queryClient.getQueryData(listKey);

        queryClient.setQueryData(listKey, (old) =>
          old?.map((todo) =>
            todo.id === input.id
              ? {
                  ...todo,
                  title: input.title ?? todo.title,
                  notes: input.notes ?? todo.notes,
                  completed: input.completed ?? todo.completed,
                }
              : todo,
          ),
        );

        return { previous };
      },
      onError: (error, _input, context) => {
        if (context?.previous)
          queryClient.setQueryData(listKey, context.previous);
        showError(error);
      },
      onSettled: (_data, _error, input) => {
        // Bara när något bockas av kan Node-RED:s räknare ha ändrats
        if (input.completed) refreshAllTimeCount();
        return refreshList();
      },
    }),
  );

  // Tar bort en uppgift och laddar om listan
  const deleteTodo = useMutation(
    trpc.todo.delete.mutationOptions({
      onSuccess: refreshList,
      onError: showError,
    }),
  );

  // Skapar en uppgift och tömmer fälten när det gick bra
  const createTodo = useMutation(
    trpc.todo.create.mutationOptions({
      onSuccess: () => {
        setNewTitle("");
        setNewNote("");
        return refreshList();
      },
      onError: showError,
    }),
  );

  // Rensar alla klara och visar en notis med hur många som togs bort
  const clearCompleted = useMutation(
    trpc.todo.clearCompleted.mutationOptions({
      onSuccess: ({ count }) => {
        notifications.show({
          color: "teal",
          message: `Removed ${count} completed ${count === 1 ? "task" : "tasks"}`,
        });
        return refreshList();
      },
      onError: showError,
    }),
  );

  // Körs när man trycker Add eller Enter, skickar inte tomma titlar
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    createTodo.mutate({ title, notes: newNote.trim() });
  }

  // Visar en röd notis när något går fel
  function showError(error: { message: string }) {
    notifications.show({
      color: "red",
      title: "Something went wrong",
      message: error.message,
    });
  }

  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Group justify="space-between">
          <Title>To-do</Title>
          <Group gap="xs">
            <Button
              component={Link}
              href="/node-red"
              variant="default"
              leftSection={<IconSitemap size={16} />}
            >
              Node-RED
            </Button>
            <ColorSchemeToggle />
          </Group>
        </Group>

        <form onSubmit={handleSubmit}>
          <Stack gap="xs">
            <Group gap="sm">
              <TextInput
                flex={1}
                placeholder="What needs to be done?"
                value={newTitle}
                onChange={(e) => setNewTitle(e.currentTarget.value)}
                maxLength={200}
              />
              <Button
                type="submit"
                loading={createTodo.isPending}
                disabled={!newTitle.trim()}
              >
                Add
              </Button>
            </Group>
            <TextInput
              placeholder="Any notes?"
              value={newNote}
              onChange={(e) => setNewNote(e.currentTarget.value)}
              maxLength={800}
            />
          </Stack>
        </form>

        <SegmentedControl
          value={filter}
          onChange={setFilter}
          data={[
            { label: `All (${todos.length})`, value: "all" },
            { label: `Active (${activeCount})`, value: "active" },
            { label: `Completed (${completedCount})`, value: "completed" },
          ]}
        />

        {todosQuery.isPending ? (
          <Loader />
        ) : todosQuery.isError ? (
          <Text c="red">
            Couldn&apos;t load tasks: {todosQuery.error.message}
          </Text>
        ) : visibleTodos.length === 0 ? (
          <Text c="dimmed">
            {todos.length === 0
              ? "Nothing to do yet. Add your first task above."
              : filter === "active"
                ? "All done! 🎉"
                : "No completed tasks yet."}
          </Text>
        ) : (
          <Stack gap="xs">
            {visibleTodos.map((todo) => (
              <ToDoItem
                key={todo.id}
                todo={todo}
                onToggle={(completed) =>
                  updateToDo.mutate({ id: todo.id, completed })
                }
                onRename={(title) => updateToDo.mutate({ id: todo.id, title })}
                onNotesChange={(notes) =>
                  updateToDo.mutate({ id: todo.id, notes })
                }
                onDelete={() => deleteTodo.mutate({ id: todo.id })}
              />
            ))}
          </Stack>
        )}

        {todos.length > 0 && (
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {activeCount} {activeCount === 1 ? "task" : "tasks"} left
            </Text>
            <Button
              variant="subtle"
              color="gray"
              size="xs"
              disabled={completedCount === 0}
              loading={clearCompleted.isPending}
              onClick={() => clearCompleted.mutate()}
            >
              Clear completed
            </Button>
          </Group>
        )}

        <CompletedLog />
      </Stack>
    </Container>
  );
}

function CompletedLog() {
  const trpc = useTRPC();
  const { data: count, isPending } = useQuery(
    trpc.nodeRed.completedCount.queryOptions(),
  );

  if (isPending) return null;

  return (
    <Group gap={6} justify="center">
      <IconTrophy size={14} color="var(--mantine-color-dimmed)" />
      <Text size="xs" c="dimmed">
        {count == null
          ? "Completed counter unavailable. Is the Node-RED flow deployed?"
          : `${count} ${count === 1 ? "task" : "tasks"} completed all time · counted by Node-RED`}
      </Text>
    </Group>
  );
}

// Knapp för att växla mellan ljust och mörkt läge
function ColorSchemeToggle() {
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme("light");

  return (
    <ActionIcon
      variant="default"
      size="lg"
      aria-label="Toggle color scheme"
      onClick={() => setColorScheme(computed === "dark" ? "light" : "dark")}
    >
      <Box lightHidden display="flex">
        <IconSun size={18} />
      </Box>
      <Box darkHidden display="flex">
        <IconMoon size={18} />
      </Box>
    </ActionIcon>
  );
}
