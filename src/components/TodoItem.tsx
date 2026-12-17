"use client";

import {
  ActionIcon,
  Checkbox,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { IconNote, IconPencil, IconTrash } from "@tabler/icons-react";
import { useState, type KeyboardEvent } from "react";
import type { Todo } from "@/generated/prisma/browser";

type ToDoItemProps = {
  todo: Todo;
  onToggle: (completed: boolean) => void;
  onRename: (title: string) => void;
  onNotesChange: (notes: string) => void;
  onDelete: () => void;
};

// En rad i listan, man kan bocka av, byta namn, skriva anteckningar eller ta bort
export function ToDoItem({
  todo,
  onToggle,
  onRename,
  onNotesChange,
  onDelete,
}: ToDoItemProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(todo.title);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(todo.notes);

  // Öppnar anteckningsfältet med nuvarande anteckningar
  function startEditingNotes() {
    setNotesDraft(todo.notes);
    setEditingNotes(true);
  }

  // Sparar när man klickar utanför, men bara om något ändrats
  function saveNotes() {
    setEditingNotes(false);
    const notes = notesDraft.trim();
    if (notes !== todo.notes) onNotesChange(notes);
  }

  // Escape avbryter utan att spara, Enter ger ny rad som vanligt
  function handleNotesKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") setEditingNotes(false);
  }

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
      <Stack gap="xs">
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
            variant={todo.notes ? "light" : "subtle"}
            color="gray"
            onClick={startEditingNotes}
            aria-label="Edit notes"
          >
            <IconNote size={16} />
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

        {/* pl={32} = checkboxens bredd (20px) + gap="sm" (12px), så texten hamnar under titeln */}
        {editingNotes ? (
          <Textarea
            pl={32}
            size="xs"
            placeholder="Add notes…"
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.currentTarget.value)}
            onKeyDown={handleNotesKeyDown}
            onBlur={saveNotes}
            maxLength={800}
            autosize
            minRows={2}
            maxRows={8}
            autoFocus
          />
        ) : (
          todo.notes && (
            <Text
              pl={32}
              size="sm"
              c="dimmed"
              onDoubleClick={startEditingNotes}
              style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
            >
              {todo.notes}
            </Text>
          )
        )}
      </Stack>
    </Paper>
  );
}
