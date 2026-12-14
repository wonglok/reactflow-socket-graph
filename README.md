# React Flow Socket Graph Runtime

A Vite + React + TypeScript + Tailwind CSS + Zustand starter implementing:

1. **Socket-Typed Manifest (`src/types/graph.ts`)**: Directly serializable via React Flow nodes and edges (`sourceHandle` / `targetHandle`).
2. **Dependency Resolver (`src/engine/DependencyResolver.ts`)**: Levelized Kahn's algorithm for parallel execution waves, socket kind compatibility checks, multi-input cardinality checks, and live `isValidConnection` validation.
3. **Reactive Execution Runtime (`src/engine/GraphRuntime.ts`)**: Asynchronous wave-by-wave runner with automatic socket coercion (`number -> string`), LLM execution of each node's `agent:` text (`src/engine/NodeAgent.ts`), agent-backed edge guardrails, typed run memory (`src/engine/MemoryStore.ts`), and live Zustand state updates.

## Quick Start

```bash
npm install
npm run dev
```

Routes:

- `/` — plain-language intro to the app
- `/projects` — project list and new-project form
- `/editor/:projectId` — the graph editor, scoped to one project

Opening an editor autosaves its manifest to
`data/<projectId>/json/manifest.json`. Runtime memory and run history live in
the same folder. The sample project is `/editor/lead-scoring-flow`.

## Text-Driven Manifest

The graph is generated from plain text on every edit. The source panel on the
left parses the manifest with `src/syntax/graphSyntax.ts`, renders diagnostics,
and rebuilds the React Flow canvas deterministically.

- Format reference: [`syntax.md`](./syntax.md)
- Seed document: `src/data/sampleSource.ts`
- Canonical node fields: `label:`, `slug:`, `config:`, `input:`, `output:`, `agent:`
- Canonical topology: a `## edges` section with
  `@source.output.handle -> @target.inputs.handle` lines. Inline
  `userId: string <- @user_source.userId` is still accepted as a shorthand.
- Edge guardrails: append `guardrail: <name>` to an edge and define `<name>`
  under `## guardrails`.
- Typed memory: `## collections` declares object collections and
  `## key-values` declares typed key-value stores, both validated at runtime.
- Slugs, guardrail names, and memory names are normalized to lowercase
  kebab-case (`score-profile`, `score-in-range`, `score-history`).
- Every ordinary node is executed from its `agent:` text. The runtime sends the
  resolved inputs and `config` to the LLM and asks for a JSON object matching
  the declared output sockets. Only `slug: start`, `slug: end`, and
  `slug: harness` have special handling; other slugs are metadata.
- Start/end nodes: `slug: start` renders a Start button that runs the graph;
  `slug: end` marks the sink. A successful run plays a three-note *ding ding
  ding* from `public/audio/all-done.mp3`; if the clip has not decoded yet the
  same three bells are synthesized with Web Audio.
- Node bodies are editable in place; edits patch the `agent:` block.
- Drawing a connection appends a `## edges` line; cutting an edge removes it.
- The source panel toolbar can **Format** (canonicalize) the source, and the
  top toolbar has **Auto Layout**, which arranges nodes by dependency layer and
  recenters the graph at 100% zoom. The canvas stays at 1:1 and never scales the
  graph down to fit.

## Guardrails

Edges can act as checkers between nodes. The value is passed to the guardrail
agent after socket coercion and before the target node runs:

```text
## guardrails

### guardrail: points-sane
label: Points Sane
agent:
  Allow numbers from 0 through 100 inclusive.
  Block anything else.

## edges
@scorer.output.points -> @aggregate.inputs.values guardrail: points-sane
```

The guardrail replies `ALLOW` or `BLOCK: <reason>`. Anything that is not an
explicit allow is treated as a block. A block stops the run and surfaces the
reason on the target node. Guardrail calls use the agent endpoint below, so
guarded graphs require `OPENROUTER_API_KEY`. Guarded edges are labelled on the
canvas; while the checker is running the badge shows a spinner and `· checking`,
and the path turns orange and dashed.

## Harness Nodes (Claude Code)

A node with `slug: harness` runs its `agent:` body through a spawned
`claude` CLI process inside the project's workspace:

```text
### node: fixer
label: Harness Fixer
slug: harness
input:
  trigger: boolean
output:
  result: string
agent:
  Fix the failing test in src/auth.ts and report what changed.
```

```text
## edges
@start.output.trigger -> @fixer.inputs.trigger
@fixer.output.result -> @end.inputs.result
```

- The prompt is the node's `agent:` text plus any resolved inputs as JSON.
- The process runs with `cwd` set to `data/<project-id>/workspace`.
- The harness spawns `claude -p`, writes the prompt over stdin, and reads the
  `--output-format json` result.
- The returned text is written to every declared output socket.
- Model resolution: project metadata **Harness model** (edit it from
  `/projects`) → `HARNESS_MODEL` → `claude-sonnet-4-5`.
- Requires the `claude` CLI, authenticated. Set `CLAUDE_CLI_PATH` if the
  executable is not on `PATH`.
- The harness drives Claude Code, so the selected model must be one that the
  installed `claude` CLI can serve. The OpenRouter model selected in the
  toolbar does **not** apply to `slug: harness` nodes.
- The subprocess runs with `--permission-mode bypassPermissions` so it can edit
  files and execute commands without an interactive approval prompt.

> **Warning:** the harness has no sandbox isolation. It reads, writes, and
> executes as your user. Only run prompts you would run in a local Claude Code
> session.

## Typed Memory

Declare run-scoped memory in the manifest. Each execution starts with empty
stores; node handlers receive them as `ctx.memory`.

```text
## collections

### collection: score-history
label: Score History
item:
  userId: string
  score: number
  at: string

## key-values

### key-value: run-settings
key: string
value:
  enabled: boolean
  threshold: number
```

```ts
const history = ctx.memory.collection("score-history");
history.insert({ userId: "usr_42", score: 90, at: new Date().toISOString() });

const settings = ctx.memory.keyValue("run-settings");
settings.set("mode", { enabled: true, threshold: 80 });
```

- `insert` / `insertMany` validate required fields and kinds; invalid items
  throw and fail the node.
- Collections expose `all`, `find`, `clear`, and `size`.
- Key-value stores expose `get`, `set`, `has`, `delete`, `entries`, `clear`,
  and `size`; keys and values are validated on `set`.
- Supported kinds: `string`, `number`, `boolean`, `json`, `record`, `any`, and
  `kind[]`. Custom named kinds are accepted permissively.

## Manifest Agent (Claude CLI)

The left sidebar is tabbed: **Manifest Agent** and **Manifest Source**. The
agent tab sends the current manifest plus the recent chat turns to the agent and
asks for a complete revised manifest inside a fenced code block. Each reply
shows a parsed summary (nodes, edges, guardrails, diagnostics) with an **Apply**
button, so the source only changes when you accept the proposal. In node bodies,
reference tokens all use `@`: `@input.socketId`, `@output`, and `@nodeId`.

The Manifest Agent spawns the installed `claude` CLI with:

```bash
claude -p --output-format json --no-session-persistence --tools ""
```

The prompt (system instructions, current manifest, recent turns, and the user
request) is written over stdin. Tools are disabled because the agent only
returns text; it never edits files directly. This means the Manifest Agent uses
the CLI's own authentication and model, and the OpenRouter model dropdown does
not apply to it. Set `CLAUDE_CLI_PATH` if `claude` is not on `PATH`.

## OpenRouter Node Agents

Run Graph executes each node's `agent:` text through OpenRouter, and edge
guardrails use the same backend. The default model is
`deepseek/deepseek-v4.1-flash`. The model dropdown next to **Run Graph** lists
the text models reported by OpenRouter and applies the selection to node
execution and guardrails. `z-ai/glm-5.3-flash` is offered as an optional
alternative at the top of the menu. Selections are stored in `localStorage`;
choosing **Server default** clears the override. Resolution order is: dropdown
selection → `deepseek/deepseek-v4.1-flash`.

The OpenAI Agents SDK (`@openai/agents`) uses OpenRouter's OpenAI-compatible
Chat Completions API (`https://openrouter.ai/api/v1`). Configuration is read
**server-side** by the Nitro route at `server/api/agent.ts` — the API key never
reaches the browser.

```bash
export OPENROUTER_API_KEY="sk-or-v1-..."
```

You can also put it in `.env`; Nitro loads it in development and keeps the value
server-side. Requests include OpenRouter attribution headers (`HTTP-Referer`,
`X-Title`). Models are always available through OpenRouter, so there is no
model-loading step.

Endpoints:

```bash
# configuration status (no key returned)
curl http://localhost:5173/api/agent

# text models available from OpenRouter
curl http://localhost:5173/api/models

# execute one graph node through OpenRouter
curl -X POST http://localhost:5173/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"mode":"node","message":"Execute this node...","model":"deepseek/deepseek-v4.1-flash"}'

# manifest edits spawn the Claude CLI instead
curl -X POST http://localhost:5173/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"mode":"manifest","message":"Add a scorer node","source":"### node: start\nslug: start\n"}'
```

`POST /api/agent` returns `{ "text": "...", "model": "..." }`, plus `manifest`
when a manifest edit was detected. Optional request fields:

- `mode`: `"manifest"` uses the spawned Claude CLI; `"node"` executes one graph
  node; omit it for the general assistant.
- `model`: OpenRouter model id for `"node"`/assistant requests (the UI dropdown
  sends this). It is ignored for `"manifest"`.
- `source`: the current manifest text to edit.
- `history`: recent `{ role, content }` turns.

The matching browser helpers are `askAgent()`, `askNodeAgent()`, and
`askManifestAgent()` in `src/lib/agentClient.ts`; server code lives in
`server/agent.ts`, `server/claudeCli.ts`, and `server/api/agent.ts`.

## JSON Runtime Database

Each project persists its data as plain JSON files. The project id comes from
`/editor/:projectId` (the header shows the exact folder):

```text
data/<project-id>/
  json/
    manifest.json # editor source + project title
    metadata.json # project name + description edited from /projects
    memory.json   # typed collections and key-values
    runs.json     # latest 50 runs (status, waves, node outputs, errors)
  workspace/      # uploaded files, folders, and unzipped archives
```

- Opening the editor loads `manifest.json` (or the sample when absent) and
  autosaves edits through `POST /api/projects`.
- The **Workspace** tab uploads files, whole folders (relative paths are kept),
  and ZIP archives into `workspace/`; ZIPs are unpacked server-side.
  `PATCH /api/projects` edits the project name and description shown on
  `/projects`.
- Before a run, the client loads `memory.json` and seeds `ctx.memory`.
- After a run (success or failure), the client writes the updated memory and
  appends a run record through `POST /api/runtime`.
- The folder is created on first save; writes are atomic (temp file + rename).
- Set `GRAPH_DATA_DIR` to change the root (defaults to `./data`).

```bash
curl "http://localhost:5173/api/runtime?project=lead-scoring-flow"

curl -X POST http://localhost:5173/api/runtime \
  -H 'Content-Type: application/json' \
  -d '{"project":"lead-scoring-flow","memory":{"collections":{},"keyValues":{}}}'
```

### Project Workspace

The **Workspace** tab (next to Manifest Agent and Manifest Source) supports:

- **Files** — multi-file upload, stored under `data/<project-id>/workspace/`.
- **Folder** — `webkitdirectory` upload; nested relative paths are preserved.
- **Unzip ZIP** — archives are extracted into the workspace, not stored as-is.
- **Open in Finder / Explorer** — opens the workspace folder in the host file
  manager (`open` on macOS, `explorer.exe` on Windows, `xdg-open` on Linux).
- Drag-and-drop files; download and delete individual entries from the list.

Limits: 30 MB per ZIP/upload request, 25 MB per extracted file, 100 MB total,
2,000 files. Paths are normalised and confined to the workspace — absolute
paths, `..` segments, symlinks, and zip-slip entries are rejected.

```bash
# list workspace files
curl "http://localhost:5173/api/workspace?project=lead-scoring-flow"

# upload files (paths must match the files order)
curl -X POST http://localhost:5173/api/workspace \
  -F project=lead-scoring-flow \
  -F 'paths=["notes/readme.txt"]' \
  -F files=@readme.txt

# upload and unzip
curl -X POST http://localhost:5173/api/workspace \
  -F project=lead-scoring-flow \
  -F zip=@bundle.zip
```

On Vercel the deployment filesystem is read-only; point `GRAPH_DATA_DIR` at a
writable path such as `/tmp/graph-data` (ephemeral), or replace
`server/jsonDatabase.ts` / `server/workspace.ts` with durable storage for
production use.

## Deployment (Nitro + Vercel)

The app uses Nitro's Vite plugin (`nitro/vite`). `nitro.config.ts` selects the
`vercel` preset, so `npm run build` emits a Vercel Build Output in
`.vercel/output` (static assets plus the `__server` function that serves
`/api/agent`).

```bash
npm run build
vercel deploy --prebuilt
```

Vercel's Git integration also works: `vercel-build` runs the same Vite build,
and Vercel reads `.vercel/output` automatically. Set `OPENROUTER_API_KEY` in
the Vercel project's environment variables for Production and Preview.

> **Note:** the Manifest Agent and `slug: harness` nodes spawn the `claude` CLI
> as a subprocess. Vercel's serverless runtime does not provide that executable,
> so those features require a self-hosted Node server (or another environment
> with Claude Code installed and authenticated). Node execution and guardrails
> continue to work through OpenRouter.

During `npm run dev` the Vite config overrides the preset to `nitro-dev`, so
Nitro owns the dev server on port 5173 and serves both the SPA and
`/api/agent` without Vercel emulation.
