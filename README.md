# React Flow Socket Graph Runtime

A Vite + React + TypeScript + Tailwind CSS + Zustand starter implementing:

1. **Socket-Typed Manifest (`src/types/graph.ts`)**: Directly serializable via React Flow nodes and edges (`sourceHandle` / `targetHandle`).
2. **Dependency Resolver (`src/engine/DependencyResolver.ts`)**: Levelized Kahn's algorithm for parallel execution waves, socket kind compatibility checks, multi-input cardinality checks, and live `isValidConnection` validation.
3. **Reactive Execution Runtime (`src/engine/GraphRuntime.ts`)**: Asynchronous wave-by-wave runner with automatic socket coercion (`number -> string`), agent-backed edge guardrails, typed run memory (`src/engine/MemoryStore.ts`), and live Zustand state updates.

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
- Start/end nodes: `slug: start` renders a Start button that runs the graph;
  `slug: end` marks the sink. A successful run plays a *ding ding ding* chime
  and then the edge-tts voice clip **“All done. Your graph is complete.”**
  (`public/audio/all-done.mp3`). Regenerate it with:

  ```bash
  edge-tts --text "All done. Your graph is complete." \
    --voice en-US-AriaNeural \
    --write-media public/audio/all-done.mp3
  ```
- Node bodies are editable in place; edits patch the `agent:` block.
- Drawing a connection appends a `## edges` line; cutting an edge removes it.
- The source panel toolbar can **Format** (canonicalize) the source, and the
  top toolbar has **Auto Layout**, which arranges nodes by dependency layer and
  recenters the graph at 100% zoom. The canvas stays at 1:1 and never scales the
  graph down to fit.

## Guardrails

Edges can act as checkers between nodes. The value is passed to the guardrail
agent after socket coercion and before the target handler runs:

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
reason on the target node. Guardrail calls use the local agent endpoint below,
so guarded graphs require `LOCAL_UNSLOTH_API_URL` / `LOCAL_UNSLOTH_API_KEY`.
Guarded edges are labelled on the canvas; while the checker is running the badge
shows a spinner and `· checking`, and the path turns orange and dashed.

## Harness Nodes (Claude Code)

A node with `slug: harness` runs its `agent:` body through the durable AI SDK
harness (`HarnessAgent` + `claudeCode` + `ai-sandbox-local`) inside the
project's workspace:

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
- The harness works directly in `data/<project-id>/workspace`
  (`sandboxConfig.workDir: "."`).
- Each execution creates a local sandbox session, runs `claudeCode`, then
  destroys the session.
- The returned text is written to every declared output socket.
- Model resolution: project metadata **Harness model** (edit it from
  `/projects`) → `HARNESS_MODEL` → `unsloth/Qwen4-35B-A3B-MLX-4bit`.
- Requires the `claude` CLI, authenticated. `pnpm` is a local dev dependency
  and is exposed to the sandbox for the harness bootstrap.
- The harness drives Claude Code, so the selected model must be one that the
  installed `claude` CLI can serve. Set a different **Harness model** in
  project metadata if your local Qwen setup is not bridged into that CLI.

> **Warning:** `ai-sandbox-local` has no isolation. The harness reads, writes,
> and executes as your user. Only run prompts you would run in a local CLI.

## Typed Memory

Declare run-scoped memory in the manifest. Each execution starts with empty
stores; handlers receive them as `ctx.memory`.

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

## Local Unsloth Agent

The left sidebar is tabbed: **Manifest Agent** and **Manifest Source**. The
agent tab sends the current manifest plus the recent chat turns to the agent and
asks for a complete revised manifest inside a fenced code block. Each reply
shows a parsed summary (nodes, edges, guardrails, diagnostics) with an **Apply**
button, so the source only changes when you accept the proposal. In node bodies,
reference tokens all use `@`: `@input.socketId`, `@output`, and `@nodeId`.

The default agent model is `unsloth/Qwen4-35B-A3B-MLX-4bit`. The model dropdown next
to **Run Graph** lists the text models reported by Unsloth and applies the
selection to Run Graph agents, guardrails, and the Manifest Agent. Selections
are stored in `localStorage`; choosing **Server default** clears the override.
Resolution order is: dropdown selection → `LOCAL_UNSLOTH_MODEL` →
`unsloth/Qwen4-35B-A3B-MLX-4bit`.

The OpenAI Agents SDK (`@openai/agents`) is wired to a local, OpenAI-compatible
Unsloth server. Configuration is read **server-side** by the Nitro route at
`server/api/agent.ts` — the API key never reaches the browser.

```bash
export LOCAL_UNSLOTH_API_URL="http://localhost:8888"
export LOCAL_UNSLOTH_API_KEY="sk-unsloth-..."
# optional; default model used when the dropdown has no selection
export LOCAL_UNSLOTH_MODEL=""
```

You can also put these in `.env`; Nitro loads it in development and keeps the
values server-side. `LOCAL_UNSLOTH_API_URL` may be an origin
(`http://localhost:8888`) or a full base URL (`http://localhost:8888/v1`).

Models are loaded on demand. Before an agent call, the server checks
`GET /v1/models`. If the selected model is unloaded it calls `POST /v1/load`
with the model id and the quantization reported by Unsloth, then waits until
the model reports `loaded`. The first request after starting the server can
therefore take longer while the weights page in; concurrent requests share one
load. This is what makes the guardrails and the manifest chat work without
manually selecting a model in Unsloth first.

Endpoints:

```bash
# configuration status (no key returned)
curl http://localhost:5173/api/agent

# text models available from Unsloth
curl http://localhost:5173/api/models

# run the agent with a specific model
curl -X POST http://localhost:5173/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"message":"Explain the Profile Score node","model":"unsloth/Qwen4-35B-A3B-MLX-4bit"}'
```

`POST /api/agent` returns `{ "text": "...", "model": "..." }`, plus `manifest`
when a manifest edit was detected. Optional request fields:

- `mode`: `"manifest"` selects the manifest-editing agent; omit it for the
  general graph assistant.
- `model`: model id to use for this request (the UI dropdown sends this).
- `source`: the current manifest text to edit.
- `history`: recent `{ role, content }` turns.

The matching browser helpers are `askAgent()` and `askManifestAgent()` in
`src/lib/agentClient.ts`; server code lives in `server/agent.ts` and
`server/api/agent.ts`.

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
and Vercel reads `.vercel/output` automatically. Set
`LOCAL_UNSLOTH_API_URL` and `LOCAL_UNSLOTH_API_KEY` (and optionally
`LOCAL_UNSLOTH_MODEL`) in the Vercel project's environment variables for
Production and Preview.

During `npm run dev` the Vite config overrides the preset to `nitro-dev`, so
Nitro owns the dev server on port 5173 and serves both the SPA and
`/api/agent` without Vercel emulation.
