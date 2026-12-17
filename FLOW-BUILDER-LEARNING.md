# Learning to build a flow builder (Node-RED inside the todo app)

A step-by-step path to building **your own simple flow editor inside the Next.js app**, connected to real Node-RED. The goal: people with **no technical skills** can make their own flows ("automations") without ever opening the Node-RED editor, and later with **Azure DevOps work items**.

This guide continues [NODE-RED-LEARNING.md](NODE-RED-LEARNING.md). Do that one first: here you'll generate the same flows you built there by hand, so you need to know what inject, http request, change and debug do.

You write the app code yourself. Each step tells you **what** to build and what to expect. The hints (the collapsed *Hint* sections) show **one way** to do it, so try first and peek when you're stuck.

All Node-RED API calls in this guide were tested against your Node-RED 5.0.10 on 2026-12-09.

---

## Contents

- [The big picture](#the-big-picture)
- [The five core concepts](#the-five-core-concepts)
- [Getting started](#getting-started)
- [The Node-RED Admin API you'll use](#the-node-red-admin-api-youll-use)
- [Step 1: Read flow JSON like a machine](#step-1-read-flow-json-like-a-machine)
- [Step 2: Control Node-RED by hand: the Admin API](#step-2-control-node-red-by-hand-the-admin-api)
- [Step 3: Talk to Node-RED from the Next.js server](#step-3-talk-to-node-red-from-the-nextjs-server)
- [Step 4: Deploy a hard-coded flow from a button](#step-4-deploy-a-hard-coded-flow-from-a-button)
- [Step 5: Design the data: automations and steps](#step-5-design-the-data-automations-and-steps)
- [Step 6: The translator: steps → Node-RED nodes](#step-6-the-translator-steps--node-red-nodes)
- [Step 7: The editor for non-technical people](#step-7-the-editor-for-non-technical-people)
- [Step 8: The whole lifecycle: save, deploy, update, delete, run now](#step-8-the-whole-lifecycle-save-deploy-update-delete-run-now)
- [Step 9: Feedback: did it work?](#step-9-feedback-did-it-work)
- [Step 10: Making it safe](#step-10-making-it-safe)
- [Final project: the hallway test](#final-project-the-hallway-test)
- [Later: Azure DevOps blocks](#later-azure-devops-blocks)

---

## The big picture

```
         Your Next.js app (what people see)                        Node-RED (Docker, hidden)
┌──────────────────────────────────────────────────┐          ┌──────────────────────────────┐
│  Editor: a list of friendly blocks with forms    │          │                              │
│     "Every 5 minutes"                            │          │  [inject]──►[http request]   │
│     "Get todos"                                  │          │      ──►[change]──►...       │
│     "Keep only open ones"                        │          │                              │
│        │ save                                    │          │  runs the flows, 24/7        │
│        ▼                                         │  Admin   │                              │
│  Database (Prisma): the steps + settings         │  HTTP    │                              │
│        │ deploy                                  │  API     │                              │
│        ▼                                         │ ───────► │                              │
│  Server: translator turns steps into flow JSON   │          │                              │
└──────────────────────────────────────────────────┘          └──────────────────────────────┘
                    ▲                                                        │
                    └──────────── "I ran, it went fine" (Step 9) ────────────┘
```

People never see nodes, wires, `msg.payload` or JSON. They see blocks like **"Every morning at 9:00"** with one time field. Your code (the **translator**) knows that this block becomes an `inject` node with a certain repeat setting.

Node-RED becomes an **engine**: it runs the flows, but nobody opens its editor anymore. You can still open it yourself to look at what your app generated, which is great for debugging.

---

## The five core concepts

| Concept | Meaning |
|---|---|
| **Automation** | What the *user* calls a flow. Use this word in the UI. "Flow", "node" and "deploy" are Node-RED words that mean nothing to non-technical people. |
| **Block** (or step) | One friendly building block: "Get todos", "Keep only open ones". One block can become **several** Node-RED nodes. |
| **Translator** | Your code that turns a list of blocks into Node-RED flow JSON. The heart of the project. |
| **Admin API** | Node-RED's HTTP API. The Node-RED editor itself uses it: everything the editor does (deploy, delete, click inject), you can do with HTTP requests. |
| **Source of truth** | Your **database** holds the real automation (blocks + settings). Node-RED only gets a generated copy. If they disagree, the database wins and you redeploy. |

The core idea: **the user edits blocks, your database stores blocks, Node-RED only ever receives nodes.**

---

## Getting started

You need three things running:

```bash
docker start nodered     # Node-RED on http://127.0.0.1:1880
docker compose up -d     # the todo database
npm run dev              # the app on http://localhost:3000
```

You also want an HTTP tool to try requests by hand: **Thunder Client** (a VS Code extension), Postman, or `curl` in Git Bash. The examples show `curl`.

### ⚠️ Two directions, two different addresses

This is the most confusing part, so learn it now. There are **two** kinds of requests, going in opposite directions:

| From | To | Address | Why |
|---|---|---|---|
| Your Next.js server (runs on your computer) | Node-RED (port 1880, published by Docker) | `http://127.0.0.1:1880` | Docker forwards the port to your computer |
| A flow running **inside** Node-RED | Your todo app | `http://host.docker.internal:3000` | Inside the container, `localhost` is the container itself (see NODE-RED-LEARNING.md) |

So your server code uses `127.0.0.1:1880`, but the **URLs you put inside generated nodes** use `host.docker.internal:3000`. Mixing them up gives `ECONNREFUSED`.

### ⚠️ The Admin API is the editor's power

Anyone who can reach port 1880 can create, change and delete **any** flow through the Admin API, the same as with the editor. Right now it has no password. Step 10 covers how to lock it down. Until then, follow the security advice in NODE-RED-LEARNING.md (*Security first*).

---

## The Node-RED Admin API you'll use

Base URL (from your server or your HTTP tool): `http://127.0.0.1:1880`

| What | Method + path | Body | Answer |
|---|---|---|---|
| List everything | `GET /flows` | — | **One flat array** with every tab *and* every node. Tabs have `"type": "tab"` and a `label`. Nodes have `z` = the id of their tab. |
| Read one flow | `GET /flow/:id` | — | `{ id, label, nodes: [...] }`, or **404** `{"code":"not_found"}` |
| Create a flow (new tab) | `POST /flow` | `{ label, nodes, configs }` | **200** `{ "id": "08239714979d9514" }`, the new tab's id. **Save it.** |
| Replace a flow | `PUT /flow/:id` | `{ id, label, nodes, configs }` | **200** `{ "id": "..." }` |
| Delete a flow | `DELETE /flow/:id` | — | **204** (no body) |
| Click an inject node | `POST /inject/:nodeId` | — | **200** `OK` |
| List installed node types | `GET /nodes` with header `Accept: application/json` | — | an array of node modules, each with its `types` |

What the tests showed (you'll see the same in Step 2):

- **Node-RED keeps your node ids** exactly as you send them, and sets each node's `z` to the new tab's id for you. You don't need to send `z`.
- **Every node id must be unique across all of Node-RED.** Creating a second flow with the same node ids gives **400** `{"code":"unexpected_error","message":"duplicate id"}`.
- **An unknown node type is NOT an error.** A typo like `"type": "http-request"` (it's `"http request"`, with a space) still gives **200**, but the flow silently never runs. Only the Node-RED log says so: `Waiting for missing types to be registered: - http-request`.
- **Never use `POST /flows`** (with an **s**). It replaces **all** flows in Node-RED, including the ones you built by hand in NODE-RED-LEARNING.md. Use `/flow` (one flow) only.
- `POST /inject/:nodeId` is what the inject node's button in the editor calls. It isn't in the official Admin API list, but it's how you'll build a **Run now** button.

Docs: https://nodered.org/docs/api/admin/methods/

---

## Step 1: Read flow JSON like a machine

**Learn:** what a flow looks like as JSON, and a method you'll use for every block: **build it in the editor, export it, copy the shape.**

**Exercise A: export a flow you know**

1. In the Node-RED editor, on a new tab, build:

```
[inject] ──► [http request: GET list] ──► [change "unwrap"] ──► [debug]
```

   - **inject:** *Repeat* → *interval* every **5 minutes**
   - **http request:** `GET`, `http://host.docker.internal:3000/api/trpc/todo.list`, Return **a parsed JSON object**
   - **change "unwrap":** *Set* `msg.payload` to **msg.** `payload.result.data.json`

2. *Menu → Export* → **current flow** → **JSON** tab → *formatted*. Copy it into a scratch file in VS Code.

**Expect to find:**

- one object with `"type": "tab"` (the tab itself) and one object per node
- every node has `id`, `type`, `z` (the tab's id), `x`, `y`, `wires`
- `wires` is an **array of arrays**: `[["id-of-next-node"]]`. One inner array per output. A node with two outputs (a switch with two rules) has `[["a"], ["b"]]`. A debug node has `[]`.
- the inject node has `"repeat": "300"`: seconds, **as a string**
- the http request has `"method": "GET"`, `"ret": "obj"` (that's *a parsed JSON object*) and `"url"`
- the change node has `"rules": [{ "t": "set", "p": "payload", "pt": "msg", "to": "payload.result.data.json", "tot": "msg" }]`. `t` is the action, `p`/`pt` are the property and its dropdown, `to`/`tot` are the value and its dropdown.

**Exercise B: one setting at a time**

Change **one** thing, export again, and compare. This is how you discover the JSON for anything:

| Change in the editor | Look for in the export |
|---|---|
| inject: interval → 1 minute | `"repeat": "60"` |
| inject: *at a specific time*, 09:00, weekdays | probably a `crontab` property. Find out what it looks like! |
| change: dropdown **J:** `$count(payload)` | `"tot": "jsonata"` |
| change: dropdown **{}** `{"json":{"title":"hi"}}` | `"tot": "json"`, and `to` is the JSON **as a string** |
| debug: *Output* complete msg object | `"complete": "true"` |
| add a **catch** node | its `scope` and `uncaught` fields |

**Exercise C: how little do you need?**

Exports contain lots of fields (`tls`, `persist`, `proxy`, `headers`, ...). Most are optional. The test for this guide deployed a working flow with **only** these:

```json
{ "id": "s2n1", "type": "http request", "name": "Get todos", "method": "GET", "ret": "obj",
  "url": "http://host.docker.internal:3000/api/trpc/todo.list", "x": 340, "y": 80, "wires": [["s2n2"]] }
```

Missing fields get their defaults, the same as dragging a fresh node onto the canvas. Keep your generated JSON short: fewer fields, fewer bugs.

**For the flow builder:** every block you design later starts with this exercise. "What should *Every morning at 9:00* become?" → build it in the editor, export, copy.

---

## Step 2: Control Node-RED by hand: the Admin API

**Learn:** create, run, change and delete a flow with plain HTTP, before writing any app code. If it works in Thunder Client, it'll work from your server.

Save this as `test-flow.json` somewhere outside the project (or paste it as the body in Thunder Client):

```json
{
  "label": "[app] Count open todos",
  "nodes": [
    { "id": "s1n1", "type": "inject", "name": "Every 5 minutes", "props": [{ "p": "payload" }],
      "payload": "", "payloadType": "date", "repeat": "300", "once": false, "x": 140, "y": 80, "wires": [["s2n1"]] },
    { "id": "s2n1", "type": "http request", "name": "Get todos", "method": "GET", "ret": "obj",
      "url": "http://host.docker.internal:3000/api/trpc/todo.list", "x": 340, "y": 80, "wires": [["s2n2"]] },
    { "id": "s2n2", "type": "change", "name": "Unwrap",
      "rules": [{ "t": "set", "p": "payload", "pt": "msg", "to": "payload.result.data.json", "tot": "msg" }],
      "x": 520, "y": 80, "wires": [["s3n1"]] },
    { "id": "s3n1", "type": "change", "name": "Only open ones",
      "rules": [{ "t": "set", "p": "payload", "pt": "msg", "to": "[payload[completed = false]]", "tot": "jsonata" }],
      "x": 700, "y": 80, "wires": [["s4n1"]] },
    { "id": "s4n1", "type": "debug", "name": "Result", "active": true, "complete": "payload",
      "console": true, "tosidebar": true, "x": 880, "y": 80, "wires": [] }
  ],
  "configs": []
}
```

`"console": true` on the debug node also prints to the **Node-RED log**, so you can see results without the editor: `docker logs --since 1m nodered`.

**Exercise A: list what's there**

```bash
curl http://127.0.0.1:1880/flows
```

**Expect:** a long array. Find your tabs (`"type":"tab"`) and their labels. Notice it's **flat**: nodes aren't inside their tab, they point to it with `z`.

**Exercise B: create the flow**

```bash
curl -H "Content-Type: application/json" -d @test-flow.json http://127.0.0.1:1880/flow
```

**Expect:** `{"id":"..."}`. **Copy that id**, you need it below. Reload the Node-RED editor: a new tab **[app] Count open todos** with five nodes. Open a node: the `z` you never sent is filled in.

**Exercise C: run it now**

```bash
curl -X POST http://127.0.0.1:1880/inject/s1n1
docker logs --since 1m nodered
```

**Expect:** `OK`, and in the log the open todos as an array. That was the inject button, clicked over HTTP.

**Exercise D: change it**

Change the label to `[app] Count open todos (v2)` and add `"id": "YOUR-FLOW-ID"` at the top, then:

```bash
curl -X PUT -H "Content-Type: application/json" -d @test-flow.json http://127.0.0.1:1880/flow/YOUR-FLOW-ID
```

**Expect:** `{"id":"YOUR-FLOW-ID"}` and the new tab name in the editor. The **same node ids** were fine this time, because you replaced the flow that owned them.

**Exercise E: break it on purpose**

1. Remove the `"id"` line you added in D, then run Exercise B **again**. **Expect:** **400** `duplicate id`. The node ids are already used by the first flow.
2. In the file, change `"type": "http request"` to `"type": "http-request"` and run D. **Expect:** **200**, no error at all! Now run `docker logs --since 1m nodered`: *Waiting for missing types to be registered: - http-request*. The flow is deployed but **dead**. Your translator must never produce an unknown type, because nothing will tell the user.
3. Change it back and run D again.

**Exercise F: delete it**

```bash
curl -X DELETE http://127.0.0.1:1880/flow/YOUR-FLOW-ID
curl http://127.0.0.1:1880/flow/YOUR-FLOW-ID
```

**Expect:** the first is **204** and empty. The second is **404**. The tab is gone from the editor.

**For the flow builder:** these five calls (list, create, run, replace, delete) are the whole API your app needs.

---

## Step 3: Talk to Node-RED from the Next.js server

**Learn:** call the Admin API from tRPC, never from the browser.

Why the server and not the browser?
- Node-RED stays **hidden**. Users only talk to your app, and your app decides what's allowed.
- When Node-RED gets a password (Step 10), the token stays on the server.
- No CORS problems: the browser would block requests to another port unless Node-RED allowed them.

**Exercise A: the address in one place**

Add to `.env` (and to `.env.example`, so the next person knows it exists):

```
NODE_RED_URL="http://127.0.0.1:1880"
```

No `NEXT_PUBLIC_` prefix: without it the variable only exists on the server, which is exactly what you want. Restart `npm run dev` after changing `.env`.

**Exercise B: a small helper**

Create `src/server/nodeRed.ts` with one function that every procedure will use, e.g. `nodeRed(path, options)`. It should:

1. call `fetch(process.env.NODE_RED_URL + path, ...)` with `Content-Type: application/json`
2. turn "Node-RED isn't running" (fetch **throws**) into a `TRPCError` with a friendly message
3. turn a non-OK status (`!res.ok`) into a `TRPCError` too, with the status and Node-RED's message
4. return the parsed JSON, **except for 204**, which has no body (calling `res.json()` on it throws)

<details>
<summary>Hint</summary>

```ts
import { TRPCError } from "@trpc/server";

const BASE_URL = process.env.NODE_RED_URL ?? "http://127.0.0.1:1880";

export async function nodeRed<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE_URL + path, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "The automation engine isn't running. Try again in a minute.",
    });
  }

  if (!res.ok) {
    const text = await res.text();
    throw new TRPCError({
      code: res.status === 404 ? "NOT_FOUND" : "INTERNAL_SERVER_ERROR",
      message: `Node-RED answered ${res.status}: ${text}`,
    });
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
```

The message is written for a user ("automation engine"), not for you ("Node-RED container"). The real error is in the server log.
</details>

**Exercise C: an `automation` router**

1. Create `src/server/routers/automation.ts` with a `nodeRedTabs` query that calls `GET /flows` and returns only the tabs, as `{ id, label }`.
2. Add it to `appRouter` in `src/server/routers/_app.ts` next to `todo`.
3. Make a test page `src/app/automations/page.tsx` that lists the tab labels (copy how `page.tsx` + `TodoApp.tsx` use `useTRPC`).

**Expect:** `/automations` shows "Flow 1" and any other tab you have.
**If it doesn't work:** an empty list? You returned the nodes, not the tabs: filter on `type === "tab"`. The friendly error message? Node-RED is stopped, or `NODE_RED_URL` is wrong (it's `127.0.0.1`, **not** `host.docker.internal`; your server isn't in a container).

**Exercise D: stop Node-RED on purpose**

`docker stop nodered`, reload `/automations`.

**Expect:** your friendly message, not a crash. `docker start nodered` and reload: the list is back.

---

## Step 4: Deploy a hard-coded flow from a button

**Learn:** the full path from a button in the browser → your server → Node-RED → a running flow. Nothing is generated yet. That's Step 6.

**Exercise A: deploy**

1. Put the JSON from Step 2 in your code as a constant (in `automation.ts` for now).
2. Add a `deployTest` mutation that sends it with `POST /flow` and returns the new id.
3. Add a **Deploy test flow** button on `/automations` that calls it, then refreshes the tab list (same `invalidateQueries` idea as `refreshList` in `TodoApp.tsx`).

**Expect:** click → the new tab appears in your list **and** in the Node-RED editor (reload it).

**Exercise B: deploy twice**

Click the button again.

**Expect:** an error: `duplicate id`, like Step 2, Exercise E. Hard-coded node ids can only be used **once**. Step 6 fixes this by making ids from the database id.

**Exercise C: remove**

Add a **Remove** button next to each `[app]` tab in your list that calls a `deleteFlow` mutation (`DELETE /flow/:id`).

**Expect:** the tab disappears from both lists. Then the deploy button works again.

**Exercise D: run now**

Add a **Run now** button that calls `POST /inject/s1n1`.

**Expect:** the open todos in `docker logs --since 1m nodered`.

At this point the hard part (talking to Node-RED) works. Everything after this is about **what** you send.

---

## Step 5: Design the data: automations and steps

**Learn:** store what the **user** made, not what Node-RED needs.

### The blocks

Start with only these four. They use the todo API, so you know exactly what should happen:

| Block (what the user sees) | Kind | Settings (form fields) | Takes in | Gives out |
|---|---|---|---|---|
| **Every X minutes** | trigger | minutes (1–1440) | — | nothing useful |
| **Get my todos** | step | — | anything | a list of todos |
| **Keep only…** | step | open / done | a list of todos | a list of todos |
| **Create a todo** | step | title | anything | one todo |

"Takes in" and "Gives out" matter in Step 7: *Keep only…* makes no sense right after the trigger, because there's no list yet.

### In TypeScript (with Zod)

Each block is one object with a `type` and its settings. A list of them is an automation:

```ts
[
  { type: "everyMinutes", minutes: 5 },
  { type: "getTodos" },
  { type: "keepOnly", which: "open" },
]
```

**Exercise A: the schemas**

In a new file, e.g. `src/server/automation/steps.ts`, write one Zod schema per block, and combine them with `z.discriminatedUnion("type", [...])` into one `stepSchema`. Then `stepsSchema = z.array(stepSchema)`. Export the TypeScript type with `z.infer`.

Put the **limits** in the schemas: minutes at least 1 (a flow every second can flood the API), a title 1–200 characters like in `todo.ts`.

<details>
<summary>Hint</summary>

```ts
import { z } from "zod";

export const stepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("everyMinutes"), minutes: z.number().int().min(1).max(1440) }),
  z.object({ type: z.literal("getTodos") }),
  z.object({ type: z.literal("keepOnly"), which: z.enum(["open", "done"]) }),
  z.object({ type: z.literal("createTodo"), title: z.string().trim().min(1, "Title can't be empty").max(200) }),
]);

export const stepsSchema = z.array(stepSchema);
export type Step = z.infer<typeof stepSchema>;
```

`discriminatedUnion` looks at `type` first, so errors say "minutes must be at least 1" instead of "didn't match any of 4 options".
</details>

### In the database

The steps are stored as **JSON** in one column. They're always read and written as a whole list, so a separate table for steps isn't worth it yet. Add this to `prisma/schema.prisma`:

```prisma
model Automation {
  id        String   @id @default(cuid())
  name      String
  steps     Json // the list of blocks, checked with stepsSchema
  enabled   Boolean  @default(false)
  nodeRedId String? // the tab id from POST /flow. null = not in Node-RED right now
  lastRunAt DateTime?
  lastRunOk Boolean?
  lastError String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([createdAt])
}
```

Then `npm run db:migrate` (name it e.g. `add_automation`). That also regenerates the Prisma client.

- **`steps Json`:** Prisma doesn't know what's inside, so it's typed as `JsonValue`. Always run it through `stepsSchema.parse(...)` when you read it. That's also your protection against old data after you change a block.
- **`nodeRedId`:** the link between your row and the Node-RED tab. It's how you `PUT` and `DELETE` later.
- **`lastRun...`:** filled in by Step 9.

**Exercise B: CRUD without Node-RED**

Add `list`, `get`, `create`, `update` (name and/or steps) and `delete` procedures to the `automation` router. Validate `steps` with `stepsSchema` in `.input(...)`. Node-RED isn't involved yet.

**Expect:** you can create an automation with the three example steps above (from a temporary button, or Prisma Studio with `npm run db:studio`), and `list` returns it.

---

## Step 6: The translator: steps → Node-RED nodes

**Learn:** the heart of the project. A **pure function**: steps in, flow JSON out. No database, no fetch. That makes it easy to test.

### The shape

Every block gets its own small function that returns its nodes **plus** which node is its entrance and which is its exit:

```
step 0: everyMinutes        step 1: getTodos                       step 2: keepOnly
┌─────────────┐             ┌──────────────┐    ┌──────────┐       ┌──────────────┐
│  [inject]   │ ──────────► │[http request]│──► │ [change  │ ────► │  [change     │
│ first=last  │             │    first     │    │ "unwrap"]│       │ "keep open"] │
└─────────────┘             └──────────────┘    │   last   │       │  first=last  │
                                                └──────────┘       └──────────────┘
```

1. Each block function returns `{ nodes, first, last }`. *Get my todos* is **two** nodes (the request and the unwrap), and the user never knows.
2. The translator calls them in order, then wires the `last` of step *i* to the `first` of step *i + 1* (add the id to its `wires`).
3. It returns `{ label, nodes, configs: [] }`, ready for `POST /flow`.

### Node ids

Ids must be unique across all of Node-RED (Step 2, Exercise E), and you want to **know** them later (for *Run now*). Build them from the automation's database id:

```
`${automation.id}-${stepIndex}-${nodeIndex}`      e.g. cmx345qav0004eclmgm7bucmb-0-0
```

The cuid is unique, so the node ids are too, and the trigger is always `${automation.id}-0-0`. (This format was tested: deploy and `POST /inject/...` both work with it.)

### Positions

Node-RED requires `x` and `y`, but nobody looks at them except you in the editor. Something like `x = 150 + position * 200`, `y = 80` puts everything on one row.

### Labels

Start every label with `[app]`, e.g. `[app] Morning check`. Then you (and anyone opening the Node-RED editor) can see which tabs the app owns and shouldn't be edited by hand.

**Exercise A: translate one block**

Write `everyMinutes` → one inject node (`"repeat"` = minutes × 60, **as a string**). Compare your output with the inject node in the Step 2 JSON.

**Exercise B: all four blocks**

| Block | Nodes (copy the shape from Step 2 / your exports) |
|---|---|
| everyMinutes | inject, `repeat` = `String(minutes * 60)` |
| getTodos | http request `GET .../todo.list` → change *Set* payload to **msg.** `payload.result.data.json` |
| keepOnly | change *Set* payload to **J:** `[payload[completed = false]]` (or `true` for done) |
| createTodo | change *Set* payload to **{}** the body → http request `POST .../todo.create` |

For **createTodo**, build the body with `JSON.stringify({ json: { title } })` and put that string in `to` with `"tot": "json"`. **Never** paste user text into JSONata or function code by gluing strings together. A title like `"]; $shutdown()` would become part of the code. As JSON data it's just text.

**Exercise C: a preview procedure**

Add a `preview` query that loads an automation, runs the translator and **returns the JSON** without deploying.

**Expect:** for the three example steps, the same nodes as `test-flow.json` from Step 2 (with different ids and names). Paste it into *Menu → Import* in the Node-RED editor (don't deploy) to **see** what you generated.

**Exercise D: deploy it for real**

Add a `deploy` mutation: load, parse with `stepsSchema`, translate, `POST /flow`, save the returned id in `nodeRedId`, set `enabled = true`.

**Expect:** a new tab in Node-RED that works exactly like your hand-written one. Run `POST /inject/<id>-0-0` and check `docker logs`.

<details>
<summary>Hint: the overall translator</summary>

```ts
type NodeRedNode = { id: string; type: string; x: number; y: number; wires: string[][]; [key: string]: unknown };
type Piece = { nodes: NodeRedNode[]; first: NodeRedNode; last: NodeRedNode };

export function toFlow(automationId: string, name: string, steps: Step[]) {
  const pieces = steps.map((step, i) => translateStep(step, (n) => `${automationId}-${i}-${n}`, i));

  // wire each step's exit to the next step's entrance
  for (let i = 0; i < pieces.length - 1; i++) {
    pieces[i].last.wires = [[pieces[i + 1].first.id]];
  }

  return { label: `[app] ${name}`, nodes: pieces.flatMap((p) => p.nodes), configs: [] };
}
```

`translateStep` is a `switch (step.type)` with one case per block. If you add `default:` with `const never: never = step;`, TypeScript complains the moment you add a block to `stepSchema` and forget it here.
</details>

---

## Step 7: The editor for non-technical people

**Learn:** the UI is the actual product. Everything so far is invisible to users.

### Start with a list, not a canvas

A canvas with boxes and wires (like Node-RED) is hard to build **and** hard for non-technical people to use. Start with a **list of steps from top to bottom**, like a recipe:

```
┌───────────────────────────────────────────┐
│  Morning check                    [ On ]  │
├───────────────────────────────────────────┤
│  ⏰ When:  Every [ 5 ] minutes            │
│        ↓                                  │
│  📋 Get my todos                     [🗑] │
│        ↓                                  │
│  🔍 Keep only  [ open ▾ ]            [🗑] │
│        ↓                                  │
│  [ + Add a step ]                         │
├───────────────────────────────────────────┤
│  Last run: 2 min ago ✓      [ Run now ]   │
└───────────────────────────────────────────┘
```

Mantine (already in the project) has what you need: `Card`, `NumberInput`, `Select` / `SegmentedControl`, `TextInput`, `Switch`, `Menu` for *+ Add a step*, `Timeline` if you want the steps connected by a line.

If you later need branching ("if it's a bug do X, else Y"), that's the moment to look at a canvas library like **React Flow** (`@xyflow/react`). Not before.

### Rules that make it hard to break

| Rule | How |
|---|---|
| Every automation starts with exactly **one** trigger | The trigger is fixed at the top. *+ Add a step* only offers steps. |
| Only offer steps that **fit** | Use "takes in / gives out" from Step 5: after *Every X minutes* there's no list, so hide *Keep only…*. |
| No empty or crazy values | The Zod schemas from Step 5. Show their messages next to the field. |
| Plain words only | "When", "Get my todos", "Turn on". Never node, flow, deploy, payload, JSON. |
| Changing doesn't break the running version | Editing saves to the database. Only **Save & turn on** redeploys (Step 8). |

**Exercise A: show an automation**

`/automations/[id]` shows the steps of one automation as cards, read-only.

**Exercise B: edit settings**

Make the fields editable, with **Save** calling `update`. Show Zod errors by the field (your `errorFormatter` in `trpc.ts` already makes them readable).

**Exercise C: add and remove steps**

*+ Add a step* (a `Menu` with the steps that fit) and a 🗑 button per step. Bonus: ↑ ↓ buttons to reorder.

**Expect:** after *Every 5 minutes*, the menu offers *Get my todos* and *Create a todo*, but **not** *Keep only…*. After *Get my todos* it does.

**Exercise D: a list page**

`/automations` lists all automations with name, on/off and last run. *New automation* creates one with only a trigger and opens it.

---

## Step 8: The whole lifecycle: save, deploy, update, delete, run now

**Learn:** keep the database and Node-RED in sync. The database is the source of truth.

| User does | Database | Node-RED |
|---|---|---|
| Creates an automation | new row, `enabled = false`, `nodeRedId = null` | nothing |
| Edits and saves | update `name` / `steps` | if enabled: `PUT /flow/:nodeRedId` with the newly translated flow |
| Turns it **on** | `enabled = true`, save `nodeRedId` | `POST /flow` |
| Turns it **off** | `enabled = false`, `nodeRedId = null` | `DELETE /flow/:nodeRedId` |
| Deletes it | delete the row | if it had a `nodeRedId`: `DELETE` first |
| Clicks **Run now** | — | `POST /inject/${id}-0-0` (only when it's on) |

Turning off = **removing** it from Node-RED. The user's work is safe in the database, and turning on again deploys a fresh copy.

**Exercise A: on/off**

The `Switch` at the top calls `enable` / `disable` mutations that follow the table.

**Expect:** on → a new `[app]` tab in Node-RED. Off → it's gone. On again → it's back (with a new `nodeRedId`).

**Exercise B: save while on**

Change *Every 5 minutes* to *Every 1 minute* while it's on, and save.

**Expect:** the same tab in Node-RED (the same `nodeRedId`), with `"repeat": "60"` in the inject. The same node ids were fine with `PUT`, as in Step 2, Exercise D.

**Exercise C: someone deleted the tab by hand**

Turn an automation on, then delete its tab **in the Node-RED editor** and deploy there. Now save the automation in your app.

**Expect at first:** an error, because `PUT` gets **404**. **Fix:** on a `NOT_FOUND` from `PUT`, fall back to `POST /flow` and save the new id. **Expect after the fix:** the tab comes back.

**Exercise D: order matters**

When turning **off**: call Node-RED **first**, then update the database. If Node-RED is down, the call fails and the database still says "on", which is true. In the opposite order, the database would say "off" while the flow keeps running in Node-RED.

Try it: `docker stop nodered`, turn something off. **Expect:** a friendly error, and the switch stays on. Start Node-RED again.

---

## Step 9: Feedback: did it work?

**Learn:** users can't see Node-RED's debug panel. The flow has to **report back** to your app.

The translator adds two invisible extras to every flow:

```
[trigger] ──► [step] ──► [step] ──► [change "report ok"] ──► [http request POST automation.reportRun]

[catch] ──► [change "report error"] ──► [http request POST automation.reportRun]
```

- After the last step: report `{ "json": { "automationId": "cmx...", "ok": true } }`.
- A **catch** node (no wires in, it listens to the whole tab, see NODE-RED-LEARNING.md Step 8) reports `ok: false` with the error message. Remember from that step that a 400/500 answer does **not** throw. Your *Get my todos* and *Create a todo* blocks should check `msg.statusCode` and turn bad answers into errors (a function with `node.error(...)`), or catch never sees them.
- The URL is your app **as seen from the container**: `http://host.docker.internal:3000/api/trpc/automation.reportRun`.

**Exercise A: the receiving end**

A `reportRun` **mutation** that takes `{ automationId, ok, error? }` and sets `lastRunAt = new Date()`, `lastRunOk` and `lastError`.

Test it with curl first, exactly the way Node-RED will call it:

```bash
curl -H "Content-Type: application/json" -d '{"json":{"automationId":"YOUR-ID","ok":true}}' http://localhost:3000/api/trpc/automation.reportRun
```

(Remember the superjson `json` wrapper from NODE-RED-LEARNING.md.)

**Exercise B: the sending end**

Add the extras in the translator. Find the catch node's fields with the Step 1 method: add one in the editor and export it.

**Expect:** *Run now* → a few seconds later the page shows "Last run: just now ✓" (refetch, or use `refetchInterval` on that query).

**Exercise C: make it fail**

`docker compose stop` (the todo database), click *Run now*.

**Expect:** "Last run: just now ✗" with a readable reason. Write it for the user: "Couldn't get your todos", not `HTTP 500`. `docker compose up -d` and run again: ✓.

---

## Step 10: Making it safe

**Learn:** what can go wrong when the people using this aren't technical, and some are careless.

| Risk | Protection |
|---|---|
| Someone sets "every 1 minute" on 50 automations | The `min` in the Zod schema. Maybe a max number of automations. |
| User text ends up as code | Only ever put user text in JSON values (`"tot": "json"` + `JSON.stringify`), never in JSONata, function code or URLs (Step 6). |
| Your app overwrites flows it doesn't own | Only `/flow/:id` with ids from **your** database. Never `POST /flows`. The `[app]` label prefix. |
| Someone edits an `[app]` tab in the Node-RED editor | Your next save overwrites it, which is fine. The database is the truth. Say so in the label or tab info. |
| Anyone can call `reportRun` | Add a secret: the translator puts a header (`x-report-secret`) in the report request, and `reportRun` checks it against a value in `.env`. |
| Node-RED's editor and API are open | Turn on `adminAuth` in `/data/settings.js` (NODE-RED-LEARNING.md, *Security first*). Then the server must log in first: `POST /auth/token` with the username and password, and send the token it gets back as `Authorization: Bearer ...` on every call. Keep the password in `.env`. Your `nodeRed()` helper is the only place that needs to change. Docs: https://nodered.org/docs/api/admin/oauth |
| You change what a block translates to | Already-running automations still have the old version. Add a **Redeploy all** button (admin only) that re-translates and `PUT`s every enabled automation. |

**Exercise:** do the first three rows, then the `reportRun` secret. Leave `adminAuth` for when you're comfortable. It changes how you log into the Node-RED editor too.

---

## Final project: the hallway test

Build one more block, then give the app to someone who doesn't code.

**The block: "Count them"**. Takes in a list, gives out a number (a change node with **J:** `$count(payload)`). Then **"Create a todo"** gets an option: the title may contain `{count}`, which is replaced with the number. Think about where the replacing happens. Hint: a change node with JSONata reading `payload` is code, so the user's title must go in as **data**. One way is to put the title in a separate msg property with `"tot": "str"` and let a fixed JSONata expression (written by you, not the user) do the replacing.

**The test:** sit next to a friend who has never seen Node-RED and say only:

> "Make it so that every 10 minutes, a todo appears that says how many open todos there are."

Don't help. Write down every moment they hesitate, ask a question, or click the wrong thing. Each one is a fix for your UI (words, order, defaults, missing hints).

| # | Milestone | Uses |
|---|---|---|
| 1 | "Count them" block, with its "takes in / gives out" | Steps 5–7 |
| 2 | `{count}` in "Create a todo", safely | Steps 6, 10 |
| 3 | The friend builds it, turns it on, and it runs | everything |
| 4 | The friend sees "Last run ✓", and understands a ✗ when you stop the database | Step 9 |
| 5 | Fix the three biggest problems you saw, and test with someone else | Step 7 |

If a non-technical person can build it alone, you've done the assignment.

---

## Later: Azure DevOps blocks

This is where the design pays off: an Azure DevOps block is **one block for the user** and **several nodes for Node-RED**. Everything in NODE-RED-LEARNING.md (*Later: from todos to Azure DevOps work items*) becomes the inside of a block:

| Block (user sees) | Settings | Becomes (Node-RED) |
|---|---|---|
| **Get my work items** | state: open / all, type: Bug / Task / any | function (builds the WIQL) → http request (WIQL) → function (ids → URL) → http request (get items) → change (unwrap `value`) |
| **Keep only…** | type, state, assigned to me | change with a fixed JSONata expression |
| **Change state** | new state (a list that fits the process: Basic / Agile / Scrum) | function (JSON Patch body) → http request `PATCH` |
| **Send a summary** | to: Teams channel / email | whatever the destination needs |

Things to figure out then:

- **Where the PAT lives.** Your database? Node-RED's credentials? An environment variable on the Node-RED container? Each has trade-offs. Decide before writing code, and never put the PAT in a node's normal fields, because those show up in exports and `GET /flows`.
- **One PAT or one per user?** "*My* work items" only works if each user has their own.
- **Organization and project** as settings of the whole automation (or of the app), not of every block.
- Use a **test organization**, never a real team board. A wrong translator plus "every 1 minute" can create hundreds of work items.
