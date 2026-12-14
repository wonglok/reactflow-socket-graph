import { Link } from "react-router-dom";
import {
  ArrowRight,
  Database,
  FolderOpen,
  Network,
  PenLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const STEPS = [
  {
    title: "Write it like a checklist",
    body: "Describe each step in plain text. No diagramming, no dragging boxes around — just say what should happen first, next, and last.",
    Icon: PenLine,
  },
  {
    title: "Watch the flow draw itself",
    body: "As you type, the graph appears on the right: steps become nodes and connections become edges. Change a word and the picture updates instantly.",
    Icon: Network,
  },
  {
    title: "Run it with guardrails",
    body: "Press Start and an AI model runs each step. Guardrails can check values between steps, and typed memory keeps track of what happened.",
    Icon: ShieldCheck,
  },
];

export default function IntroPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-white shadow-md shadow-sky-600/20">
            <Network className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold">Graph Idea</span>
        </Link>

        <nav className="flex items-center gap-2">
          <Link
            to="/projects"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
          >
            Projects
          </Link>
          <Link
            to="/editor/lead-scoring-flow"
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
          >
            Try the demo
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20">
        <section className="grid items-center gap-12 py-14 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-medium text-sky-700">
              <Sparkles className="h-3.5 w-3.5" />
              Plain text in. Working AI flow out.
            </span>

            <h1 className="mt-5 text-4xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-5xl">
              Turn a process you can explain into a graph you can run.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">
              If you can describe a workflow in a few sentences, you can build
              one here. Type the steps, and Graph Idea draws the diagram,
              connects the pieces, checks the values in between, and runs the
              whole thing with an AI model through an Eve agent.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/projects"
                className="flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-sky-600/20 transition hover:bg-sky-500"
              >
                <FolderOpen className="h-4 w-4" />
                Open your projects
              </Link>
              <Link
                to="/editor/lead-scoring-flow"
                className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                See a live example
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <p className="mt-4 text-[11px] text-slate-400">
              The demo runs through an Eve agent on OpenRouter. Manifest
              content is sent to OpenRouter when you run a graph.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/5">
            <div className="flex items-center gap-1.5 border-b border-slate-100 pb-3">
              <span className="h-2 w-2 rounded-full bg-rose-300" />
              <span className="h-2 w-2 rounded-full bg-amber-300" />
              <span className="h-2 w-2 rounded-full bg-emerald-300" />
              <span className="ml-2 font-mono text-[10px] text-slate-400">
                lead-scoring-flow.manifest
              </span>
            </div>

            <pre className="mt-3 overflow-x-auto font-mono text-[11px] leading-5 text-slate-600">
              <span className="text-slate-400"># Lead Scoring Flow</span>
              {"\n\n"}
              <span className="font-semibold text-slate-800">
                ### node: start
              </span>
              {"\n"}
              <span className="text-orange-600">slug:</span> start{"\n"}
              <span className="text-orange-600">output:</span>
              {"\n  "}
              <span className="text-sky-700">trigger: boolean</span>
              {"\n\n"}
              <span className="font-semibold text-slate-800">
                ### node: score_profile
              </span>
              {"\n"}
              <span className="text-orange-600">agent:</span>
              {"\n  "}
              Read <span className="text-violet-600">@user_source</span> and
              score <span className="text-sky-600">@input.userId</span> →{" "}
              <span className="text-emerald-600">@output</span>.
              {"\n\n"}
              <span className="text-slate-400">
                ## edges{"\n"}
                @start.output.trigger → @score_profile.inputs.userId
              </span>
            </pre>

            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Parsed · 7 nodes · 7 edges · ready to run
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          {STEPS.map(({ title, body, Icon }) => (
            <div
              key={title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <Icon className="h-4 w-4" />
              </div>
              <h2 className="mt-4 text-sm font-semibold text-slate-900">
                {title}
              </h2>
              <p className="mt-2 text-[12px] leading-6 text-slate-500">
                {body}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Your data stays in files you can read
              </h2>
              <p className="mt-1 text-[12px] leading-5 text-slate-500">
                Every project keeps its plan, memory, and run history in plain
                JSON under <code>data/&lt;project&gt;/json</code>.
              </p>
            </div>
          </div>

          <Link
            to="/projects"
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Browse projects
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      </main>
    </div>
  );
}
