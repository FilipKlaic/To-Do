"use client";

import {
  ActionIcon,
  Checkbox,
  Group,
  Paper,
  Text,
  TextInput,
} from "@mantine/core";
import { IconPencil, IconTrash } from "@tabler/icons-react";
import { useState, type KeyboardEvent } from "react";
import type { Todo } from "@/generated/prisma/browser";

type ToDoItemProps = {
  todo: Todo;
  onToggle: (completed: boolean) => void;
  onRename: (title: string) => void;
  onDelete: () => void;
};

// En rad i listan, man kan bocka av, byta namn eller ta bort
export function ToDoItem({
  todo,
  onToggle,
  onRename,
  onDelete,
}: ToDoItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(todo.title);

  // Startar redigering med nuvarande titel
  function startEditing() {
    setDraft(todo.title);
    setEditing(true);
  }

  // Sparar bara om titeln faktiskt ändrats och inte är tom
  function save() {
    setEditing(false);
    const title = draft.trim();
    if (title && title !== todo.title) onRename(title);
  }

  // Enter sparar, Escape avbryter
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") save();
    if (event.key === "Escape") setEditing(false);
  }

  return (
    <Paper withBorder px="md" py="sm">
      <Group gap="sm" wrap="nowrap">
        <Checkbox
          checked={todo.completed}
          onChange={(e) => onToggle(e.currentTarget.checked)}
          aria-label="Mark as done"
        />

        {editing ? (
          <TextInput
            flex={1}
            size="xs"
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => setEditing(false)}
            maxLength={200}
            autoFocus
          />
        ) : (
          <Text
            flex={1}
            td={todo.completed ? "line-through" : undefined}
            c={todo.completed ? "dimmed" : undefined}
            onDoubleClick={startEditing}
            style={{ wordBreak: "break-word" }}
          >
            {todo.title}
          </Text>
        )}

        <ActionIcon
          variant="subtle"
          color="gray"
          onClick={startEditing}
          aria-label="Edit"
        >
          <IconPencil size={16} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="red"
          onClick={onDelete}
          aria-label="Delete"
        >
          <IconTrash size={16} />
        </ActionIcon>
      </Group>
    </Paper>
  );
}
