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
`data/<projectId>/workspace/manifest.md`. Runtime memory and run history live
in `data/<projectId>/json/`. The sample project is
`/editor/lead-scoring-flow`.

## Text-Driven Manifest

The graph is generated from plain text on every edit. The source panel on the
left parses the manifest with `src/syntax/graphSyntax.ts`, renders diagnostics,
and rebuilds the React Flow canvas deterministically.

- Format reference: [`syntax.md`](./syntax.md)
- Seed document: `src/data/sampleSource.ts`
- Canonical node fields: `label:`, `slug:`, `input:`, `output:`, `agent:`.
  Node-level `config:` is not supported; all config lives in `### config`.
- Canonical topology: a `## edges` section with
  `@source.output.handle -> @target.inputs.handle` lines. Inline
  `userId: string <- @user_source.userId` is still accepted as a shorthand.
- Edge guardrails: append `guardrail: <name>` to an edge and define `<name>`
  under `## guardrails`.
- Typed memory: `## collections` declares object collections and
  `## key-values` declares typed key-value stores, both validated at runtime.
- Shared config: a top-level `### config` block declares defaults inherited by
  every node; nested sub-config groups are read with `@config.<group>.<key>`.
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

## Top-level Config

Declare config once in a `### config` block at the top level. Every node
inherits those keys at runtime. Node blocks do not support `config:`; a
node-level `config:` produces a diagnostic and is ignored.

```text
# Shared config

### config
  server: "lok-macbookpro-m4.tail54627f.ts.net"
  apiKeyEnv: "REMOTE_UNSLOTH_API_KEY"
  steps: 14
  promotion_sheet:
    resolution: "576 x 1024"

### node: promotion_sheet
label: Promotion Sheet
slug: image-flux-ai
input:
  trigger: boolean
output:
  promotionSheet: string
agent:
  Generate the promotion sheet -> @output.promotionSheet.
```

`## config` is accepted as an alias for `### config`.

### Nested sub-config

Indent keys deeper under a `key:` line to create nested config objects. Read
them in agent instructions with a dotted token path:

```text
### config
  resolution: "576 x 1024"
  segment_plan:
    buildDir: "./video/[videoID]/build/segment-plan"
    step: "4.0"

### node: segment_plan
...
agent:
  Write the plan into @config.segment_plan.buildDir using step
  @config.segment_plan.step at @config.resolution.
```

Nested groups are inherited as objects by every node. A sub-config named after
a node id is also flattened into that node's resolved config, so
`@config.buildDir` works there and its entries override shared keys for that
node. The legacy `<node_id>.<key>` flat form is still accepted.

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
reason on the target node. Guardrail calls run through the Eve agent, so
guarded graphs need the eve agent server (started by `eveVite` in development)
and `OPENROUTER_API_KEY`. Guarded edges are labelled on the canvas; while the
checker is running the badge shows a spinner and `· checking`, and the path
turns orange and dashed.

## Harness Nodes (Eve Agent)

A node with `slug: harness` runs its `agent:` body through the Eve agent with
the project workspace as the sandbox root:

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
- The Eve sandbox opens `data/<project-id>/workspace` as its working directory
  (`HostSandbox`, selected by the `x-eve-project` header).
- The harness runs as one Eve turn with the workspace tools enabled, so it can
  read, edit, and run commands directly on the host filesystem.
- The returned reply text is written to every declared output socket.
- Model: `agents/runtime/agent/agent.ts` → OpenRouter
  `deepseek/deepseek-v4.1-flash`. There is
  no per-node model override; set `OPENROUTER_API_KEY` on the server.
- Requires the eve agent server and a POSIX host (Linux or macOS). HostSandbox
  provides no container or VM isolation, so only run prompts you trust.

> **Warning:** the harness has no sandbox isolation. It reads, writes, and
> executes as your user. Only run prompts you trust in your local environment.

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

## Eve Agents

The app uses an Eve agent workspace with two separately addressable agents:

- **`manifest`** — edits the text manifest. Its instructions are the full
  manifest-source syntax prompt in `agents/manifest/agent/instructions.md`.
- **`runtime`** — executes graph nodes, edge guardrails, the assistant, and
  `slug: harness` nodes.

Both agents are mounted by `eveVite()` at `/eve/manifest/v1` and
`/eve/runtime/v1` in development, and share the OpenRouter
`deepseek/deepseek-v4.1-flash` model configured in each `agent.ts`; set
`OPENROUTER_API_KEY` in the server environment.

Eve project files:

- `agents/<name>/agent/agent.ts` — the model (OpenRouter via
  `@ai-sdk/openai-compatible`).
- `agents/<name>/agent/instructions.md` — the agent's system instructions.
- `agents/<name>/agent/sandbox.ts` — `HostSandbox` with `cwd` set to
  `data/<project-slug>/workspace`.
- `agents/<name>/agent/channels/eve.ts` — auth that reads `x-eve-project`
  (and the optional `EVE_API_TOKEN`) and exposes the project to the sandbox
  selector.
- `vite.config.ts` — `eveVite()` mounts both agents in development and
  contributes them to a Vercel deployment.

`server/agent.ts` calls the matching agent with `Client` from `eve/client`,
creating one short-lived session per turn and sending the project header so the
sandbox opens the matching workspace. Manifest turns go to `/eve/manifest`;
everything else goes to `/eve/runtime`:

- Node execution sends the runtime prompt and expects a JSON object matching
  the declared output sockets. Every node agent shares the same project
  workspace, so a file written by one node is visible to later nodes, and any
  node may use the workspace tools when its instructions need files.
- Guardrails send their criteria plus the in-flight value and interpret
  `ALLOW` / `BLOCK: <reason>`.
- The manifest chat sends the current manifest, recent turns, and the request,
  and expects one fenced `text` block.
- `slug: harness` turns are workspace-focused: they use the tools to inspect,
  edit, and run commands in that same shared workspace.

The left sidebar shows the **Manifest Source** and **Workspace** tabs with the
Manifest Agent chat pinned below them. Each manifest reply shows a parsed
summary (nodes, edges, guardrails, diagnostics) with an **Apply** button, so the
source only changes when you accept the proposal. In node bodies, reference
tokens all use `@`: `@input.socketId`, `@config.key` (a resolved config value),
`@output`, and `@nodeId`.

Endpoints:

```bash
# eve agent health
curl http://localhost:5173/api/agent

# execute one graph node in a project workspace
curl -X POST http://localhost:5173/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"mode":"node","project":"make-video","message":"Execute this node..."}'

# manifest edit
curl -X POST http://localhost:5173/api/agent \
  -H 'Content-Type: application/json' \
  -d '{"mode":"manifest","project":"make-video","message":"Add a scorer node","source":"### node: start\nslug: start\n"}'
```

`POST /api/agent` returns `{ "text": "...", "model": "..." }`, plus `manifest`
when a manifest edit was detected. Optional request fields:

- `mode`: `"manifest"` edits the manifest; `"node"` executes one graph node;
  `"harness"` runs a workspace task with tools; omit it for the assistant.
- `project`: project slug; selects `data/<project>/workspace` as the sandbox.
- `source`: the current manifest text to edit.
- `history`: recent `{ role, content }` turns.

The matching browser helpers are `askAgent()`, `askNodeAgent()`, and
`askManifestAgent()` in `src/lib/agentClient.ts`; server code lives in
`server/agent.ts` and `server/api/agent.ts`. The manifest system prompt lives
with the agent in `agents/manifest/agent/instructions.md`.

## JSON Runtime Database

Each project persists its data as plain JSON files. The project id comes from
`/editor/:projectId` (the header shows the exact folder):

```text
data/<project-id>/
  json/
    metadata.json # project name + description edited from /projects
    memory.json   # typed collections and key-values
    runs.json     # latest 50 runs (status, waves, node outputs, errors)
  workspace/      # uploaded files, folders, and unzipped archives
    manifest.md   # editor manifest source (plain markdown)
```

- Opening the editor loads `workspace/manifest.md` (or an empty manifest when
  absent) and autosaves edits through `POST /api/projects`.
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

The **Workspace** tab (next to Manifest Source; the Manifest Agent chat is
pinned below the tabs) supports:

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
the server environment.

> **Note:** every agent (manifest edits, node execution, guardrails, and
> `slug: harness` nodes) runs through the eve agent. The configured
> `HostSandbox` executes against a POSIX host filesystem, which Vercel's
> serverless runtime does not provide, so agent execution needs a self-hosted
> Node server with the project checkout. The editor UI, manifest storage, and
> workspace APIs still deploy to Vercel.

During `npm run dev` the Vite config overrides the preset to `nitro-dev`, so
Nitro owns the dev server on port 5173 and serves both the SPA and
`/api/agent` without Vercel emulation.

## License

Released under the [MIT License](LICENSE).

Copyright (c) 2026 [wonglok831](https://github.com/wonglok831).
