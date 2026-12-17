# Learning Node-RED (with the todo app as practice)

A step-by-step path through Node-RED. The goal is to be ready to work with **Azure DevOps work items** later. Every exercise talks to this todo app's tRPC API, because you know exactly what it should do. That makes it easy to tell whether a flow is wrong or the API is.

---

## Contents

- [Getting started](#getting-started)
- [The five core concepts](#the-five-core-concepts)
- [The todo API you'll practice against](#the-todo-api-youll-practice-against)
- [How to read the exercises](#how-to-read-the-exercises)
- [Step 1: The basics: msg, inject, debug](#step-1-the-basics-msg-inject-debug)
- [Step 2: Talking to APIs: http request](#step-2-talking-to-apis-http-request)
- [Step 3: Reshaping data: change node and JSONata](#step-3-reshaping-data-change-node-and-jsonata)
- [Step 4: Lists: split and join](#step-4-lists-split-and-join)
- [Step 5: Making decisions: switch](#step-5-making-decisions-switch)
- [Step 6: Writing code when you need it: function](#step-6-writing-code-when-you-need-it-function)
- [Step 7: Remembering things between runs: context](#step-7-remembering-things-between-runs-context)
- [Step 8: When things go wrong: catch, status, delay](#step-8-when-things-go-wrong-catch-status-delay)
- [Step 9: Keeping flows tidy: subflows, links, environment variables](#step-9-keeping-flows-tidy-subflows-links-environment-variables)
- [Step 10: Saving and sharing flows](#step-10-saving-and-sharing-flows)
- [Final project: daily todo report](#final-project-daily-todo-report)
- [Good to know](#good-to-know)
- [Later: from todos to Azure DevOps work items](#later-from-todos-to-azure-devops-work-items)

---

## Getting started

Node-RED runs in **Docker** (Rancher Desktop), in a container called `nodered` (image `nodered/node-red`, version 5.x). It's not part of the todo project or its `docker-compose.yml`. It's a standalone program, not a library the app uses.

```bash
docker start nodered     # start it
docker stop nodered      # stop it
```

Open **http://127.0.0.1:1880**. That's the editor. The container does **not** start by itself after a reboot, so run `docker start nodered` again (with Rancher Desktop running).

Your flows are saved in the Docker volume `node_red_data`, at `/data/flows.json` inside the container. To look at the file: `docker exec nodered cat /data/flows.json`.

**Before practicing, start the todo app** so there's an API to talk to:

```bash
docker compose up -d     # the database (Postgres, container todo-db). Same as npm run db:up
npm run dev              # the app and its API on port 3000
```

### ⚠️ `localhost` means the container, not your computer

Node-RED lives inside its own container, so **`localhost` in Node-RED points at the container itself**. Nothing listens on port 3000 there. To reach the todo app on your computer, use **`host.docker.internal`** instead:

- ❌ `http://localhost:3000/api/trpc/...` → `connect ECONNREFUSED`
- ✅ `http://host.docker.internal:3000/api/trpc/...`

Your browser is still on your computer, so in the browser the app stays at `http://localhost:3000`.

### ⚠️ Security first

By default the editor has **no password**, and the container publishes port 1880 on **all network interfaces** (`0.0.0.0:1880`). Anyone on the same Wi-Fi could open `http://<your-ip>:1880` and run flows on your computer. On school or café Wi-Fi that matters. Either:

- only run Node-RED while you're using it (`docker stop nodered` when you're done), or
- recreate the container so the port is only published to your own computer. Your flows survive, because they live in the `node_red_data` volume, not in the container:

  ```bash
  docker stop nodered
  docker rm nodered
  docker run -d --name nodered -p 127.0.0.1:1880:1880 -v node_red_data:/data nodered/node-red
  ```

- or set up `adminAuth` with a password in `/data/settings.js` (copy it out with `docker cp nodered:/data/settings.js .`, edit it, copy it back, then `docker restart nodered`).

Don't set `uiHost: "127.0.0.1"` in `settings.js` like you would for a normal install. Inside a container that locks *you* out too, because Docker forwards your requests from outside the container.

---

## The five core concepts

| Concept | Meaning |
|---|---|
| **Node** | One box that does one thing: fetch a URL, wait, filter, send an email... |
| **Flow** | A tab with nodes wired together. Data moves left → right. |
| **`msg`** | The object that travels along the wires. The main content is in **`msg.payload`**. |
| **Deploy** | The red button at the top right. **Nothing runs until you click it.** |
| **Debug node** | Prints `msg` in the debug panel (the 🐞 tab on the right). Your `console.log`. |

The core idea: **every node receives a `msg`, does something with it, and passes it on.**

```
[inject] ──► [http request] ──► [change] ──► [debug]
 "every      "GET some URL"     "pick out the  "show the
 10 sec"                         part I need"   result"
```

---

## The todo API you'll practice against

Base URL (from Node-RED): `http://host.docker.internal:3000/api/trpc`

Every URL is the base URL + `/` + the procedure name. The procedures are in `src/server/routers/todo.ts`:

| Procedure | Method | Full URL | Input (body = `msg.payload`) | Answer (`msg.payload` with *parsed JSON*) |
|---|---|---|---|---|
| `todo.list` | GET | `http://host.docker.internal:3000/api/trpc/todo.list` | — | `{ "result": { "data": { "json": [ { id, title, completed, createdAt, updatedAt } ], "meta": {...} } } }` |
| `todo.create` | POST | `http://host.docker.internal:3000/api/trpc/todo.create` | `{ "json": { "title": "..." } }` | the new todo inside `result.data.json` |
| `todo.update` | POST | `http://host.docker.internal:3000/api/trpc/todo.update` | `{ "json": { "id": "cmx...", "completed": true } }` and/or `"title": "..."` | the updated todo |
| `todo.delete` | POST | `http://host.docker.internal:3000/api/trpc/todo.delete` | `{ "json": { "id": "cmx..." } }` | the deleted todo |
| `todo.clearCompleted` | POST | `http://host.docker.internal:3000/api/trpc/todo.clearCompleted` | — | `{ "json": { "count": n } }` inside `result.data` |

- **The `json` wrapper (superjson).** The app uses `transformer: superjson` (in `src/server/trpc.ts`). superjson lets the browser get real `Date` objects, but it adds a layer: every answer has the actual data in **`result.data.json`**, and every input has to be sent as **`{ "json": { ... } }`**. If you forget the wrapper you get **400** with *"Invalid input: expected object, received undefined"*.
- **`meta`** sits next to `json` and is superjson's note that says "`createdAt` and `updatedAt` are Dates". Node-RED doesn't know superjson, so you can ignore `meta`. For you, `createdAt` is just text like `"2026-11-30T10:16:51.559Z"` (use `new Date(t.createdAt)` in a function node if you need a real date).
- **`list` takes no input and has no filter.** The All / Active / Completed buttons in the app filter in the browser. In Node-RED you filter yourself (Step 3).
- **ids are text, not numbers**: a *cuid* like `"cmx345qav0004eclmgm7bucmb"`. Always put them in quotes in JSON.
- **`update`** changes only the fields you send. `title` and `completed` are both optional.
- **Errors** look like `{ "error": { "json": { "message": "...", "data": { "code": "BAD_REQUEST", "httpStatus": 400, ... } } } }`. In dev mode there's also a long `stack`, which is just noise.
  - Bad input → **400** `BAD_REQUEST`. That's Zod protecting the API no matter who calls it. Rule: title 1–200 characters (spaces at the ends don't count). The message is the readable one from `errorFormatter`, e.g. *"Title can't be empty"*.
  - An id that doesn't exist (in `update` or `delete`) → **404** `NOT_FOUND`, *"This task no longer exists"*.
  - A typo in the procedure name → **404**, *"No procedure found on path ..."*.
- In the browser's DevTools the app's own requests look different (`todo.list?batch=1&input=...`) because the app uses `httpBatchLink`, which bundles several calls into one request. Node-RED doesn't need that. One procedure per URL works fine.

---

## How to read the exercises

### Rule 1: todo data always starts with inject → http request

The **inject** node only *starts* a flow. It never fetches anything. The todo data only exists after an **http request** node. So whenever an exercise reads `payload.result.data.json` or mentions a procedure like `list`, your flow begins with:

```
[inject] ──► [http request] ──► ...
```

In the diagrams this is written as **`[http request: GET list]`**, which means one http request node with:

- **Method:** `GET`
- **URL:** `http://host.docker.internal:3000/api/trpc/todo.list`
- **Return:** **a parsed JSON object** (with "a UTF-8 string" nothing after it can look inside the answer)

### Rule 2: the type dropdown decides what a value *is*

Many fields (inject, change, switch) have a small dropdown on the left. It decides how the text you type is read. In this guide it's written as **dropdown** `text`:

| Written as | Dropdown | Means | Example |
|---|---|---|---|
| **msg.** `payload.title` | `msg.` | "read this property of the msg". Don't type `msg.` yourself, the dropdown adds it. | the title of the todo |
| **az** `hello` | `az` (string) | literal text. **No quotes**: anything you type, quotes included, becomes the text. | the text `hello` |
| **0-9** `200` | `0-9` (number) | a number | `200` |
| **{}** `{"json": {"id": "cmx..."}}` | `{}` (JSON) | a JSON object | an object with `id`, in the superjson wrapper |
| **J:** `$count(payload)` | `J:` (expression) | a JSONata expression, with the `msg` as the root | the number of items |
| **flow.** `lastCount` | `flow.` | a value in flow context (Step 7) | |

**Most common mistake:** leaving the dropdown on **az** when you meant **msg.** Then debug prints the text `payload.result.data.json` itself instead of the data.

`$` (env variable) means "the value is the **name** of another environment variable". You almost never want it when typing a URL or text.

### Rule 3: each exercise has Build → Expect → If it doesn't work

Build it, Deploy, click the inject button, and compare with **Expect**. Name your debug nodes (double-click → *Name*) so you can tell their output apart.

---

## Step 1: The basics: msg, inject, debug

**Learn:** how a `msg` travels through wires, `msg.payload`, Deploy, the debug panel.

**Exercise:**
1. Drag an **inject** node and a **debug** node onto the canvas.
2. Wire them: from the small square on the right of inject to the one on the left of debug.
3. **Deploy**, then click the button on the left side of the inject node.
4. The 🐞 debug tab shows a timestamp: the inject node's default `msg.payload`.
5. Double-click inject and set `msg.payload` to **az** `Hello`. Deploy and click again.
6. Double-click debug and set *Output* to **complete msg object**. Now you see everything a message carries (`_msgid`, `topic`...).
7. In the inject node, set `msg.topic` to **az** `greeting`. Deploy, click, and find `topic` in the debug output. The grey line above each debug message also shows the topic.

**For work items:** everything in Node-RED is "a msg goes in, a msg comes out". Once that clicks, the rest is just different nodes.

---

## Step 2: Talking to APIs: http request

**Learn:** GET vs POST, *Return: a parsed JSON object*, and sending data in `msg.payload`.

**Exercise A: read the list every 10 seconds**

```
[inject] ──► [http request: GET list] ──► [debug]
```

- **inject:** *Repeat* → *interval*, every 10 seconds
- **http request:** Method `GET`, URL `http://host.docker.internal:3000/api/trpc/todo.list`, Return **a parsed JSON object**

**Expect:** `{ result: { data: { json: [ ... ], meta: { ... } } } }` every 10 seconds. Tick a todo in the app and watch its `completed` change in the next message.
**If it doesn't work:** `connect ECONNREFUSED 127.0.0.1:3000`? You typed `localhost`. Use `host.docker.internal` (see *Getting started*).

**Exercise B: look inside a todo**

Same flow. Click the small arrows in the debug panel: `result` → `data` → `json` → `0`.

**Expect:** one todo with `id`, `title`, `completed`, `createdAt` and `updatedAt`. These field names are what every later step uses. Also open `meta` once, so you know what it is (superjson's note about the dates) and can ignore it from now on.

**Exercise C: add a todo from Node-RED**

```
[inject] ──► [http request: POST create] ──► [debug]
```

- **inject:** `msg.payload` = **{}** `{"json":{"title":"From Node-RED"}}`
- **http request:** Method `POST`, URL `http://host.docker.internal:3000/api/trpc/todo.create`, Return parsed JSON

**Expect:** the new todo inside `result.data.json`, with its new `id` (a long text like `cmx...`). Copy the id (hover over it in the debug panel, there's a copy button), you need it next.

**Exercise D: tick that todo**

Same as C, but:
- **inject:** `msg.payload` = **{}** `{"json":{"id":"PASTE-YOUR-ID","completed":true}}` (use your id from C, in quotes)
- **http request:** URL `http://host.docker.internal:3000/api/trpc/todo.update`

**Expect:** the same todo with `completed: true`. Reload the app to see it ticked.

**Exercise E: rename it**

Same as D, but with `msg.payload` = **{}** `{"json":{"id":"PASTE-YOUR-ID","title":"Renamed from Node-RED"}}`.

**Expect:** the new title, and `completed` is still `true`. `update` only changes the fields you send.

**Exercise F: break it on purpose**

Run C again with the title `"   "` (only spaces). Set debug to *complete msg object*.

**Expect:** **`msg.statusCode` is 400**, and `msg.payload.error.json.message` says *"Title can't be empty"*. That's the message from the Zod rule in `todo.ts`. Then try:

- C without the wrapper: `{"title":"From Node-RED"}` → 400, *"Invalid input: expected object, received undefined"*
- D with a made-up id: `{"json":{"id":"nope","completed":true}}` → **404**, *"This task no longer exists"*

**Something to notice:** after C, the new todo **doesn't show up in the app right away**. It appears when you reload, or when you switch to another window and back once the list is more than 30 seconds old (the `staleTime` in `src/trpc/client.tsx`). That's because `invalidateQueries` (`refreshList` in `TodoApp.tsx`) only runs when *the app itself* makes a change. A change made by **someone else** (Node-RED) is invisible to the browser's cache until it refetches. Real apps solve this with polling (`refetchInterval`) or live updates (WebSockets).

**For work items:** the Azure DevOps API is plain HTTP, and `http request` will be your main tool.

---

## Step 3: Reshaping data: change node and JSONata

**Learn:** the **change** node can **Set**, **Move** and **Delete** properties without code. Its **J:** (JSONata) expressions can reshape JSON.

All exercises in this step start with:

```
[inject] ──► [http request: GET list] ──► [change] ──► [debug]
```

**Exercise A: unwrap the list**

- **change:** *Set* `msg.payload` to **msg.** `payload.result.data.json`

**Expect:** debug shows the array directly: `array[5]` instead of `{ result: ... }`.
**If it doesn't work:** debug shows the text `payload.result.data.json`? The dropdown is on **az**, switch it to **msg.** Debug shows an object with `json` and `meta`? You forgot `.json` at the end.

**Exercise B: only the titles of open todos**

- **change:** *Set* `msg.payload` to **J:** `payload.result.data.json[completed = false].title[]`

**Expect:** `["Buy milk", "Call mom", ...]`, only unfinished titles, without any JavaScript.

Two details:
- In JSONata inside Node-RED, the **`msg` is the root**, so you write `payload...`, **not** `msg.payload...`.
- The `[]` at the end forces an **array**. Without it, JSONata returns a plain string when there's only one match, which can break the next node.

**Exercise C: count without code**

- **change:** *Set* `msg.payload` to **J:** `$count(payload.result.data.json[completed = false])`

**Expect:** a number, the same as *"N tasks left"* at the bottom of the app.

**Exercise D: build new objects**

- **change:** *Set* `msg.payload` to **J:** `[payload.result.data.json.{ "name": title, "done": completed }]`

**Expect:** an array of smaller objects like `{ name: "Buy milk", done: false }`. The `{ ... }` builds a new object for every todo, and the outer `[ ]` makes sure you always get an array.

**Exercise E: several rules in one change node**

Use the **+ add** button at the bottom of the change node to add three rules. They run top to bottom:

1. *Set* `msg.payload` to **msg.** `payload.result.data.json`
2. *Set* `msg.topic` to **az** `all todos`
3. *Delete* `msg.headers`

Set the debug node to *complete msg object*.

**Expect:** `payload` is the array, `topic` is `all todos`, and the `headers` property (which the http request added) is gone.

**For work items:** Azure DevOps responses are big and nested (`fields["System.Title"]`). You'll reshape data constantly.

---

## Step 4: Lists: split and join

**Learn:** **split** turns an array in `msg.payload` into **one msg per item**. Each msg gets a `msg.parts` property that remembers "I'm item 2 of 5". **join** in *automatic* mode reads `msg.parts` and collects the items back into one array.

**Exercise A: titles, one by one and then together**

```
[inject] ──► [http request: GET list] ──► [change 1] ──► [split] ──► [change 2] ──► [debug "each"]
                                                                          │
                                                                          └──► [join] ──► [debug "all"]
```

1. **change 1:** *Set* `msg.payload` to **msg.** `payload.result.data.json`. Split works on `msg.payload`, so the array has to be there.
2. **split:** default settings.
3. **change 2:** *Set* `msg.payload` to **msg.** `payload.title`
4. **join:** Mode **automatic**.

**Expect:** debug "each" shows **one message per todo** (just the title). Debug "all" shows **one message** with an array of all titles.

**Exercise B: one line of text**

After the join from A, add another change node: *Set* `msg.payload` to **J:** `$join(payload, ", ")`.

**Expect:** `"Buy milk, Call mom, Walk dog"` as a single string.

**Exercise C: split works on text too (no API needed)**

```
[inject] ──► [split] ──► [debug "pieces"]
                  └──► [join] ──► [debug "back"]
```

- **inject:** `msg.payload` = **az** `milk,eggs,bread`
- **split:** *Split using* `,` (the default is a new line, `\n`)
- **join:** automatic

**Expect:** "pieces" shows three messages: `milk`, `eggs`, `bread`. "back" shows `milk,eggs,bread` again.

**Exercise D: split an object**

- **inject:** `msg.payload` = **{}** `{"open": 3, "done": 2}`
- **split:** default, wired to a debug set to *complete msg object*

**Expect:** two messages, with payload `3` and `2`. Look at `msg.parts.key`: it's `open` and `done`.

This is also why an **error answer** can sneak through split: `{ error: { json: {...} } }` is an object, so split happily turns it into a message. That's what Step 5's *otherwise* output is for.

**For work items:** the classic flow is "fetch 20 work items → do something with **each one** → summarize". Split and join are how you do "for each" in Node-RED.

---

## Step 5: Making decisions: switch

**Learn:** **switch** sends a msg to different outputs based on rules, like `if / else if / else` with separate wires. Each rule you add gets its own output on the right side of the node.

**Exercise A: open or done**

```
[inject] ──► [http request: GET list] ──► [change] ──► [split] ──► [switch] ──► output 1 ──► [debug "done"]
                                                                            ├──► output 2 ──► [debug "open"]
                                                                            └──► output 3 ──► [debug "other"]
```

- **change:** *Set* `msg.payload` to **msg.** `payload.result.data.json`
- **switch:** *Property* **msg.** `payload.completed`, rules:
  1. `is true`
  2. `is false`
  3. `otherwise`

**Expect:** every todo shows up in "done" or "open". "other" stays empty.
**If something lands in "other":** open it. It's probably an error answer (see Step 4, Exercise D). Check the URL for typos or stray quotes, and that the change node ends in `.json`.

**Exercise B: the join-after-switch trap**

Add an automatic **join** after "done" and another after "open", each with its own debug.

**Expect:** **nothing comes out of either join.** Why? Automatic join waits until it has *all* parts that split counted (say 5), but each join only receives some of them (say 2 and 3). It waits forever.

**Fix:** set both joins to Mode **manual**, *to create* an **Array**, *Send the message:* **After a timeout following the first message** of `1` second.

**Expect now:** one array of done todos and one array of open todos, a second after you click.

**Exercise C: check that the request worked**

```
[inject] ──► [http request: GET list] ──► [switch] ──► output 1 ──► [change] ──► [debug "ok"]
                                                  └──► output 2 ──► [debug "API error"]
```

- **switch:** *Property* **msg.** `statusCode`, rules:
  1. `==` **0-9** `200`
  2. `otherwise`

**Expect:** a normal run goes to "ok". Now break the URL on purpose (`todo.lst` instead of `todo.list`) and run again: it goes to "API error" with status 404, and `payload.error.json.message` says *No procedure found on path "todo.lst"*.

**Exercise D: text rules**

After the split from A, add a switch on **msg.** `payload.title` with the rule `contains` **az** `Node-RED`, and wire it to a debug.

**Expect:** only the todos you created from Node-RED in Step 2.

Also try the dropdown at the bottom of the switch: *checking all rules* (a msg can leave through several outputs) vs *stopping after first match* (only the first matching output).

**For work items:** "if it's a Bug, do X. If it's a Task, do Y. If its state is Done, skip it."

---

## Step 6: Writing code when you need it: function

**Learn:** a **function** node is plain JavaScript.
- `msg` comes in, `return msg` sends it on
- `return null` **stops** the flow here
- `return [msg1, msg2]` sends to multiple outputs (set *Outputs* on the node's *Setup* tab)
- `return [[msgA, msgB, msgC]]` sends **several** messages out of output 1
- `node.warn("text")` prints to the debug panel without a debug node, your `console.log` inside a function

**Exercise A: a summary sentence**

```
[inject] ──► [http request: GET list] ──► [function "summary"] ──► [debug]
```

```js
const todos = msg.payload.result.data.json;
const open = todos.filter(t => !t.completed).length;
msg.payload = `${open} of ${todos.length} todos are open`;
return msg;
```

**Expect:** `"3 of 5 todos are open"`.

**Exercise B: debug from inside**

Add `node.warn(todos.length);` as the second line of A.

**Expect:** a yellow warning in the debug panel with the number, *before* the normal output.

**Exercise C: stop when there's nothing to do**

Change A so the flow stops if nothing is open:

```js
if (open === 0) return null;
```

**Expect:** tick everything in the app, click inject: **nothing** in debug. Untick one: the sentence comes back.

**Exercise D: two outputs (a switch in code)**

```
[...split from Step 5] ──► [function "sort"] ──► output 1 ──► [debug "open"]
                                           └──► output 2 ──► [debug "done"]
```

Set *Outputs* to **2** on the *Setup* tab, then:

```js
if (msg.payload.completed) {
    return [null, msg];   // output 2
}
return [msg, null];       // output 1
```

**Expect:** the same result as the switch in Step 5, Exercise A.

**Exercise E: many messages from one (a split in code)**

Right after the http request, without any split node:

```js
const todos = msg.payload.result.data.json;
const messages = todos.map(t => ({ payload: t.title }));
return [messages];
```

**Expect:** one debug message per title, like split gave you.

**Exercise F: build a request body**

```
[inject] ──► [function "new todo"] ──► [http request: POST create] ──► [debug]
```

```js
msg.payload = {
    json: {   // the superjson wrapper
        title: "Created at " + new Date().toLocaleTimeString()
    }
};
return msg;
```

**Expect:** a new todo with the current time in its title, every time you click.

**Rule of thumb:** use change, switch and split first. Reach for a function node when the logic gets awkward with them. Too many function nodes make a flow hard to read, because you can't see the logic on the canvas.

---

## Step 7: Remembering things between runs: context

**Learn:** a `msg` disappears after each run. **Context** keeps data between runs:

| Scope | Visible to | In a function node | In a change node |
|---|---|---|---|
| `context` | Only this node | `context.get("x")` / `context.set("x", value)` | — |
| `flow` | All nodes on this tab | `flow.get(...)` / `flow.set(...)` | dropdown **flow.** |
| `global` | All flows | `global.get(...)` / `global.set(...)` | dropdown **global.** |

You can look at stored context in the sidebar: the **Context Data** tab (open it with the ▾ arrow at the top of the sidebar), then click the refresh icon.

**Exercise A: a click counter**

```
[inject] ──► [function "counter"] ──► [debug]
```

```js
let n = context.get("n") || 0;   // 0 the first time
n = n + 1;
context.set("n", n);
msg.payload = `Clicked ${n} times`;
return msg;
```

**Expect:** 1, 2, 3... on each click. Now do a **Full** deploy (the arrow next to Deploy): it starts from 1 again, because memory context is reset.

**Exercise B: only report changes**

```
[inject: every 10 s] ──► [http request: GET list] ──► [function "changed?"] ──► [debug]
```

```js
const todos = msg.payload.result.data.json;
const count = todos.filter(t => !t.completed).length;
const last = flow.get("lastCount");

if (count === last) return null;   // nothing changed: stop here

flow.set("lastCount", count);
msg.payload = `Tasks left changed: ${last ?? "?"} → ${count}`;
return msg;
```

**Expect:** one message right away (`? → 3`), then **silence** until you tick or untick a todo in the app.

**Exercise C: share data between two flows on the same tab**

```
Flow 1: [inject] ──► [http request: GET list] ──► [change "save"]

Flow 2: [inject] ──► [function "how many?"] ──► [debug]
```

- **change "save":** *Set* **flow.** `todos` to **msg.** `payload.result.data.json`
- **function "how many?":**

```js
const todos = flow.get("todos") || [];
msg.payload = `I remember ${todos.length} todos`;
return msg;
```

**Expect:** clicking flow 2 first gives `0`. Click flow 1, then flow 2 again: the real number. Flow 2 never made a request itself. Check the **Context Data** tab to see `todos` under *Flow*.

**Exercise D: detect new todos**

```
[inject: every 10 s] ──► [http request: GET list] ──► [function "new ones"] ──► [debug]
```

```js
const todos = msg.payload.result.data.json;
const seen = flow.get("seenIds") || [];

const newOnes = todos.filter(t => !seen.includes(t.id));
flow.set("seenIds", todos.map(t => t.id));

if (newOnes.length === 0) return null;
msg.payload = "New: " + newOnes.map(t => t.title).join(", ");
return msg;
```

**Expect:** the first run reports **every** todo (nothing was seen yet). After that, add a todo in the app: within 10 seconds, debug shows only that one.

**For work items:** this is how you avoid duplicates in a sync ("I've already handled work item 42") and how you detect changes when polling.

> Context is stored **in memory** by default and is lost when Node-RED restarts (including `docker restart nodered`). You can switch to file storage via `contextStorage` in `/data/settings.js` inside the container.

---

## Step 8: When things go wrong: catch, status, delay

**Learn:**
- **Two kinds of failure.** If the app **answers with an error** (400, 500), the http request node does *not* fail. It succeeds and sets `msg.statusCode`. If **nothing answers** (the app is stopped), the http request node throws an error.
- **catch** has no input. It listens to **every node on the same tab** and sends out a msg when one of them throws an error. The error is in `msg.error`.
- **status:** `node.status({ fill: "red", shape: "dot", text: "failed" })` inside a function node shows a small indicator **under that same function node**. `node.status({})` clears it. Colors: `red`, `green`, `yellow`, `blue`, `grey`. Shapes: `dot`, `ring`.
- **node.error("text", msg)** in a function makes catch fire, so you can turn "bad status code" into a real error.
- **delay** in **rate limit** mode: at most N messages per time unit.

**Exercise A: a status light**

```
[inject] ──► [http request: GET list] ──► [function "check"] ──► [debug]
```

```js
if (msg.statusCode !== 200) {
    node.status({ fill: "red", shape: "dot", text: "HTTP " + msg.statusCode });
    return null;
}
node.status({ fill: "green", shape: "dot", text: "ok" });
return msg;
```

**Expect:** a green dot with "ok" under "check" after you click.

**Exercise B: the app answers with an error**

1. In the todo project folder, run `docker compose stop`. This only stops the **database** (`todo-db`). The app keeps running, and so does Node-RED, because its container isn't part of this `docker-compose.yml`.
2. Click inject (it may take a few seconds).

**Expect:** a red dot with **"HTTP 500"** under "check". The app answered, it just couldn't reach the database.

3. Run `docker compose up -d` and click again: back to green.

**Exercise C: nothing answers**

Add a second, separate flow on the **same tab**. Nothing is wired into catch:

```
[catch] ──► [function "app down"] ──► [debug "errors"]
```

```js
node.status({ fill: "red", shape: "ring", text: "app unreachable" });
return msg;
```

1. Stop the app: `Ctrl+C` in the terminal that runs `npm run dev`.
2. Click the inject from Exercise A.

**Expect:** "app down" shows a red ring, and "errors" shows the msg with `msg.error` (something like `connect ECONNREFUSED`, or a timeout). "check" shows nothing new, because the failed request never reached it.

3. Start `npm run dev` again.

| You stop | What happens | Who notices |
|---|---|---|
| `docker compose stop` (database) | App answers HTTP 500 | `msg.statusCode` → status in "check" |
| `npm run dev` (app) | No answer at all | **catch** |

**Exercise D: send both kinds to catch**

In "check", replace `return null;` with:

```js
node.error("HTTP " + msg.statusCode, msg);
return null;
```

Repeat Exercise B.

**Expect:** now **catch** fires for the 500 too, so all errors arrive in one place.

**Exercise E: rate limit**

After the split from Step 4, add a **delay** node: *Action* **Rate Limit**, **1 msg per 1 second**, then a debug.

**Expect:** the todos trickle into debug one per second instead of all at once.

**For work items:** APIs fail, tokens expire, and Azure DevOps has rate limits. A flow that creates 200 work items with no rate limit is a classic mistake.

---

## Step 9: Keeping flows tidy: subflows, links, environment variables

**Learn:**
- **Subflow:** a group of nodes packed into one reusable node, like a function in code. The **subflow** is the function body. The **inject** nodes *outside* it are the calls, and `msg.topic` is the argument.
- **link out / link in:** connect parts of a flow, or different tabs, without long wires across the canvas.
- **Environment variables:** `TODO_API` instead of a hard-coded URL, set in one place.

**Exercise A: a "Todo API" subflow (GET)**

1. *Menu → Subflows → Create Subflow*. A new tab opens with a toolbar at the top: `edit properties | inputs: 0 1 | outputs: 0 1 ...`.
2. Click **inputs: 1** and **outputs: 1**. A grey *input* and *output 1* node appear. (They're not in the palette. They only exist inside a subflow.)
3. Build inside the subflow:

```
[input] ──► [function "build url"] ──► [http request] ──► [output 1]
```

- **function "build url":**

```js
msg.url = env.get("TODO_API") + "/" + msg.topic;
return msg;
```

- **http request:** Method `GET`, **URL empty** (the node only uses `msg.url` when the field is empty), Return parsed JSON
4. Click **edit properties**:
   - *Name*: `Todo API`
   - *Environment Variables* tab: add `TODO_API`, type **az** (not `$`), value `http://host.docker.internal:3000/api/trpc` (no `/` at the end)
5. Click *Done*, go back to your normal tab and Deploy.

**Use it** (on your normal tab, not inside the subflow):

```
[inject: msg.topic = az todo.list] ──► [Todo API] ──► [debug]
```

**Expect:** `{ result: { data: { json: [ ... ], meta: { ... } } } }`.

**If it doesn't work:**
- 404 *No procedure found on path ""todo.list""*: your topic has quotes in it. Type it **without** quotes.
- 404 *No procedure found on path "undefined"*: the inject has no `msg.topic`.
- URL starts with `undefined/`: the env var is missing, or its type is `$` instead of **az**.

**Exercise B: reuse it**

Replace the http request node in your Step 5 flow with **Todo API**, and set the inject's `msg.topic` to **az** `todo.list`.

```
[inject: msg.topic = az todo.list] ──► [Todo API] ──► [change] ──► [split] ──► [switch] ...
```

**Expect:** exactly the same result as in Step 5.

**Exercise C: POST through the subflow**

1. Open the subflow and change "build url" to:

```js
msg.url = env.get("TODO_API") + "/" + msg.topic;
msg.method = msg.method || "GET";   // GET unless the caller says otherwise
return msg;
```

2. In the http request inside it, set Method to **- set by msg.method -**.
3. On your normal tab:

```
[inject] ──► [Todo API] ──► [debug]
```

- **inject:** `msg.topic` = **az** `todo.create`, add a row `msg.method` = **az** `POST`, `msg.payload` = **{}** `{"json":{"title":"Via subflow"}}`

**Expect:** the new todo in `result.data.json`. Your GET injects from A and B still work unchanged.

**Exercise D: link nodes**

Split a long flow into two halves:

```
[inject] ──► [Todo API: list] ──► [link out "todos"]

[link in "todos"] ──► [change] ──► [split] ──► [debug]
```

1. Name the **link in** node `todos`.
2. Double-click **link out** and tick `todos` in its list.

**Expect:** a dashed line between them when you select one, and the same output as before. You can even move the second half to another tab.

**For work items:** you'll build an "Azure DevOps request" subflow with authentication built in, and the organization and project as environment variables.

---

## Step 10: Saving and sharing flows

**Learn:**
- **Menu → Export:** a flow as JSON. **Menu → Import:** paste JSON.
- **Projects** (off by default, turned on in `/data/settings.js` inside the container): your flows in their own git repository, which then also lives in the `node_red_data` volume
- **Credentials** (passwords, tokens) are **not** included in exports. That's on purpose.

**Exercise A: export, delete, import**

1. Select the nodes of your best flow (drag a box around them).
2. *Menu → Export* → *selected nodes* → **Download**.
3. Delete the nodes and Deploy.
4. *Menu → Import* → *select a file to import* → place them, Deploy.

**Expect:** the flow works exactly as before.

**Exercise B: read the JSON**

Open the downloaded file in VS Code (*Shift+Alt+F* to format it).

**Expect to find:**
- every node as an object with `id`, `type`, `x`, `y` and `wires` (the ids of the nodes it connects to)
- your function code as a string in `func`
- your http request URL in `url`

**Exercise C: export a subflow**

Select one **Todo API** node and export it. Import it into a new empty tab (*+* at the top right of the canvas).

**Expect:** the export contains the subflow definition too (`"type": "subflow"`), so it works on the new tab right away.

---

## Final project: daily todo report

Pulls everything together. Build it on its **own tab**, one milestone at a time, and check each one before moving on. Every minute (pretend it's every morning) it should produce a report like:

```
3 open: Buy milk, Call mom, Walk dog. 2 done.
```

| # | Milestone | Uses | Check |
|---|---|---|---|
| 1 | **inject** every 1 minute → **Todo API** with `todo.list` → debug | Steps 2, 9 | you see `result.data.json` |
| 2 | **change**: `msg.payload` = **msg.** `payload.result.data.json` | Step 3 | an array |
| 3 | **function "report"** builds the sentence | Step 6 | the text above |
| 4 | **function "changed?"**: only pass the report on if it differs from last time | Step 7 | silent until you change a todo |
| 5 | **status** under "report": green "ok" with the time of the last run | Step 8 | the dot updates |
| 6 | **catch** → function with a red status → debug | Step 8 | stop `npm run dev`: the red status appears |
| 7 | Bonus: do milestone 3 with **split → switch → join** (manual joins!) + a change with `$join` instead of a function | Steps 4, 5 | same sentence |

<details>
<summary>Hint for milestone 3</summary>

```js
const todos = msg.payload;
const open = todos.filter(t => !t.completed);
const done = todos.length - open.length;
msg.payload = `${open.length} open: ${open.map(t => t.title).join(", ")}. ${done} done.`;
return msg;
```
</details>

<details>
<summary>Hint for milestone 4</summary>

Same pattern as Step 7, Exercise B, but compare the report text: `flow.get("lastReport")`.
</details>

<details>
<summary>Hint for milestone 5</summary>

Add to "report", before `return msg;`:

```js
node.status({ fill: "green", shape: "dot", text: "ok " + new Date().toLocaleTimeString() });
```
</details>

If you can build this, you already know everything you need for *"fetch my open work items every morning and post a summary"*. Only the URLs and field names change.

---

## Good to know

- **Every node has built-in docs.** Click it and open the ℹ️ tab on the right.
- **Menu → Import → Examples** has ready-made flows for most core nodes.
- **Extra nodes:** *Menu → Manage palette → Install* (dashboards, databases, and so on). Learn the core nodes first. Community Azure DevOps nodes exist, but with plain `http request` you understand what actually happens, and you depend on fewer third-party packages.
- **Debug tips:** give debug nodes names, use *complete msg object* when confused, and use the button on the right of a debug node to turn it on and off.
- **Deploy modes** (the arrow next to Deploy): *Modified nodes* restarts only what you changed. *Full* restarts everything, and also resets context stored in memory.

---

## Later: from todos to Azure DevOps work items

For when you move on. Not needed for the learning path above.

### How todos map to work items

| Todo | Azure DevOps | Note |
|---|---|---|
| `id` | `id` | Separate ids in each system. Yours is text (a cuid), theirs is a number |
| `title` | `System.Title` | |
| — | `System.Description` | Stored as HTML. Todos have no description field |
| `completed` | `System.State` | A **state name**, not true/false |
| `createdAt` | `System.CreatedDate` | Read-only in Azure DevOps |
| — | `System.WorkItemType` | Task, Bug, User Story... |

**State names depend on the project's process:**

| Process | States |
|---|---|
| Basic | To Do → Doing → Done |
| Agile | New → Active → Resolved → Closed |
| Scrum | New → Approved → Committed → Done |

### Setup

1. **Your own free organization** at dev.azure.com with a test project. Never practice against a real team board: a wrong flow on a loop can create hundreds of work items.
2. **A Personal Access Token (PAT):** *User settings → Personal access tokens → New*. Scope **Work Items → Read & write**, short expiry. Copy it right away, since it's only shown once.
3. **Treat the PAT like a password.** Put it in the http request node's **authentication** fields (*basic authentication*, empty username, PAT as password). Node-RED stores those encrypted in `/data/flows_cred.json` inside the container. Never put it in a function node, in `msg.payload`, or in a file you commit to git.

### Reading work items: two requests

A query returns only **ids**, then you fetch the details.

```
[inject] → [http request: WIQL] → [function: ids → URL] → [http request: get items] → [debug]
```

**1. WIQL query:** `POST https://dev.azure.com/YOUR-ORG/YOUR-PROJECT/_apis/wit/wiql?api-version=7.1`

```json
{ "query": "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.State] <> 'Done'" }
```

Answer: `{ "workItems": [ { "id": 1 }, { "id": 2 } ] }`

**2. Function:**

```js
const ids = msg.payload.workItems.map(w => w.id);
if (ids.length === 0) return null;
msg.url = "https://dev.azure.com/YOUR-ORG/_apis/wit/workitems"
        + "?ids=" + ids.join(",")
        + "&fields=System.Title,System.State,System.Description"
        + "&api-version=7.1";
return msg;
```

**3. Get items:** `GET`, **URL left empty** (it then uses `msg.url`). Answer: `{ count, value: [ { id, fields: { "System.Title": ... } } ] }`

### Creating and updating: JSON Patch

```
POST https://dev.azure.com/YOUR-ORG/YOUR-PROJECT/_apis/wit/workitems/$Task?api-version=7.1
Content-Type: application/json-patch+json
```

```json
[
  { "op": "add", "path": "/fields/System.Title", "value": "From Node-RED" },
  { "op": "add", "path": "/fields/System.Description", "value": "Hello from a flow" }
]
```

- `$Task` is the work item type, with a literal `$`.
- Set `msg.headers = { "content-type": "application/json-patch+json" }` before the request, or you get **415**.
- **Updating** (e.g. setting the state to `Done`) uses `PATCH` on `.../_apis/wit/workitems/{id}?api-version=7.1` with the same kind of body.

### Syncing: what you'll run into

- **Duplicates:** you have to remember which todo belongs to which work item. The clean fix is a new column `workItemId Int?` on the `Todo` model in `prisma/schema.prisma`, which is one more trip through every layer: `schema → migrate (npm run db:migrate) + generate → router (Zod, in todo.ts) → UI`.
- **Which side wins** if both changed?
- **State mapping:** `completed: true` ↔ `Done` or `Closed`, depending on the process.
- **Webhooks:** Azure DevOps *Service Hooks* can notify you of changes, but they can't reach `localhost`. While practicing, use **polling** (inject on an interval) together with **context** (Step 7) to detect what changed.
