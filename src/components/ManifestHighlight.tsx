import React from "react";

type Section =
  | "input"
  | "output"
  | "config"
  | "agent"
  | "logic"
  | "item"
  | "key"
  | "value"
  | null;

const TEXT_TOKEN =
  /(@input\.[A-Za-z_][A-Za-z0-9_-]*|@output(?:\.[A-Za-z_][A-Za-z0-9_-]*)*|@[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*){0,2}|->|"(?:[^"\\]|\\.)*"|\b(?:true|false|null)\b|\b-?\d+(?:\.\d+)?\b)/g;

const ARROW_TOKEN =
  /(guard[ -]?rails?\b|<-|->|=|@input\.[A-Za-z_][A-Za-z0-9_-]*|@output(?:\.[A-Za-z_][A-Za-z0-9_-]*)*|@[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*){0,2}|"(?:[^"\\]|\\.)*"|\b-?\d+(?:\.\d+)?\b)/gi;

function tokenClass(token: string): string {
  if (/^@input\./.test(token)) {
    return "rounded-[2px] bg-sky-100 text-sky-700";
  }
  if (/^@config(?:\.|$)/.test(token)) {
    return "rounded-[2px] bg-amber-100 text-amber-700";
  }
  if (/^@output(?:\.|$)/.test(token)) {
    return "rounded-[2px] bg-emerald-100 text-emerald-700";
  }
  if (token.startsWith("@")) {
    return "rounded-[2px] bg-violet-100 text-violet-700";
  }
  if (token.startsWith('"')) {
    return "text-emerald-700";
  }
  if (token === "<-" || token === "->") {
    return "text-rose-600";
  }
  if (/^guard[ -]?rails?$/i.test(token)) {
    return "text-orange-600";
  }
  if (token === "=") {
    return "text-slate-400";
  }
  return "text-amber-700";
}

function tokenize(
  text: string,
  pattern: RegExp = TEXT_TOKEN,
  baseClass = "text-slate-700"
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      parts.push(text.slice(lastIndex, index));
    }
    const token = match[0];
    parts.push(
      <span key={`${index}:${token}`} className={tokenClass(token)}>
        {token}
      </span>
    );
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts.length ? parts : [<span key="empty">{""}</span>];
}

function renderSocketBody(body: string): React.ReactNode[] {
  const match = body.match(
    /^([A-Za-z_][A-Za-z0-9_-]*)(\?)?(\s*:\s*)([^\s[\]]+)(\[\])?(\s*)([\s\S]*)$/
  );

  if (!match) return tokenize(body, ARROW_TOKEN, "text-slate-600");

  const [, name, optional, colon, kind, multi, gap, rest] = match;

  return [
    <span key="name" className="text-sky-800">
      {name}
    </span>,
    optional ? (
      <span key="optional" className="text-amber-600">
        {optional}
      </span>
    ) : null,
    <span key="colon" className="text-slate-400">
      {colon}
    </span>,
    <span key="kind" className="text-teal-700">
      {kind}
    </span>,
    multi ? (
      <span key="multi" className="text-teal-700">
        {multi}
      </span>
    ) : null,
    gap,
    rest ? (
      <React.Fragment key="rest">
        {tokenize(rest, ARROW_TOKEN, "text-slate-600")}
      </React.Fragment>
    ) : null,
  ];
}

function renderKeyLine(
  indent: string,
  key: string,
  separator: string,
  rest: string,
  sectionKey: boolean,
  socketRest: boolean
): React.ReactNode[] {
  return [
    indent,
    <span
      key="key"
      className={sectionKey ? "text-violet-700" : "text-slate-500"}
    >
      {key}
    </span>,
    <span key="sep" className="text-slate-400">
      {separator}
    </span>,
    socketRest ? (
      <React.Fragment key="rest">{renderSocketBody(rest)}</React.Fragment>
    ) : (
      <React.Fragment key="rest">
        {tokenize(rest, ARROW_TOKEN, "text-slate-700")}
      </React.Fragment>
    ),
  ];
}

function renderLine(line: string, section: Section): React.ReactNode[] {
  const indent = line.match(/^[ \t]*/)?.[0] ?? "";
  const body = line.slice(indent.length);

  if (body.trim() === "") return [line];

  if (body.trimStart().startsWith("//")) {
    return [
      indent,
      <span key="comment" className="text-slate-400">
        {body}
      </span>,
    ];
  }

  const nodeHeader = body.match(
    /^(#{2,3})(\s*)(node)(\s*:?\s*)([A-Za-z_][A-Za-z0-9_-]*)(.*)$/i
  );
  if (nodeHeader) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {nodeHeader[1]}
      </span>,
      nodeHeader[2],
      <span key="node" className="text-sky-600">
        {nodeHeader[3]}
      </span>,
      <span key="colon" className="text-slate-400">
        {nodeHeader[4]}
      </span>,
      <span key="id" className="text-violet-700">
        {nodeHeader[5]}
      </span>,
      nodeHeader[6],
    ];
  }

  const h1 = body.match(/^(#)(\s+)(.*)$/);
  if (h1) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {h1[1]}
      </span>,
      h1[2],
      <span key="title" className="text-slate-900">
        {h1[3]}
      </span>,
    ];
  }

  const edgeHeading = body.match(
    /^(#{1,3})(\s+)(edges?)(\s*:?\s*)$/i
  );
  if (edgeHeading) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {edgeHeading[1]}
      </span>,
      edgeHeading[2],
      <span key="title" className="text-sky-700">
        {edgeHeading[3]}
      </span>,
      edgeHeading[4],
    ];
  }

  const configHeading = body.match(
    /^(#{1,3})(\s+)(config)(\s*:?\s*)$/i
  );
  if (configHeading) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {configHeading[1]}
      </span>,
      configHeading[2],
      <span key="title" className="text-indigo-700">
        {configHeading[3]}
      </span>,
      configHeading[4],
    ];
  }

  const memoryHeading = body.match(
    /^(#{1,3})(\s+)(collections?|key[ -]?values?|kv)(\s*:?\s*)$/i
  );
  if (memoryHeading) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {memoryHeading[1]}
      </span>,
      memoryHeading[2],
      <span key="title" className="text-teal-700">
        {memoryHeading[3]}
      </span>,
      memoryHeading[4],
    ];
  }

  const memoryHeader = body.match(
    /^(#{2,4})(\s*)(collection|key[ -]?values?|kv)(\s*:?\s*)([A-Za-z_][A-Za-z0-9_-]*)(.*)$/i
  );
  if (memoryHeader) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {memoryHeader[1]}
      </span>,
      memoryHeader[2],
      <span key="keyword" className="text-teal-600">
        {memoryHeader[3]}
      </span>,
      <span key="colon" className="text-slate-400">
        {memoryHeader[4]}
      </span>,
      <span key="id" className="text-violet-700">
        {memoryHeader[5]}
      </span>,
      memoryHeader[6],
    ];
  }

  const guardrailHeading = body.match(
    /^(#{1,3})(\s+)(guard[ -]?rails?)(\s*:?\s*)$/i
  );
  if (guardrailHeading) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {guardrailHeading[1]}
      </span>,
      guardrailHeading[2],
      <span key="title" className="text-orange-700">
        {guardrailHeading[3]}
      </span>,
      guardrailHeading[4],
    ];
  }

  const guardrailHeader = body.match(
    /^(#{2,4})(\s*)(guard[ -]?rails?)(\s*:?\s*)([A-Za-z_][A-Za-z0-9_-]*)(.*)$/i
  );
  if (guardrailHeader) {
    return [
      indent,
      <span key="hash" className="text-slate-400">
        {guardrailHeader[1]}
      </span>,
      guardrailHeader[2],
      <span key="keyword" className="text-orange-600">
        {guardrailHeader[3]}
      </span>,
      <span key="colon" className="text-slate-400">
        {guardrailHeader[4]}
      </span>,
      <span key="id" className="text-violet-700">
        {guardrailHeader[5]}
      </span>,
      guardrailHeader[6],
    ];
  }

  if (/^\s*[{}];?\s*$/.test(body)) {
    return [
      indent,
      <span key="brace" className="text-slate-400">
        {body}
      </span>,
    ];
  }

  const keyLine = body.match(
    /^([A-Za-z_][A-Za-z0-9_.-]*)(\s*:\s*)([\s\S]*)$/
  );

  if (keyLine) {
    const [, key, separator, rest] = keyLine;
    const lower = key.toLowerCase();
    const sectionKey =
      lower === "input" ||
      lower === "output" ||
      lower === "config" ||
      lower === "agent" ||
      lower === "logic" ||
      lower === "label" ||
      lower === "description" ||
      lower === "slug" ||
      lower === "handler" ||
      lower === "guardrail" ||
      lower === "guardrails" ||
      lower === "item" ||
      lower === "key" ||
      lower === "value";

    if (lower === "input" || lower === "output") {
      const trimmedRest = rest.trim();
      const inlineSocket = trimmedRest !== "" && !trimmedRest.startsWith("{");
      return renderKeyLine(
        indent,
        key,
        separator,
        rest,
        sectionKey,
        inlineSocket
      );
    }

    if (indent === "" && sectionKey) {
      return renderKeyLine(indent, key, separator, rest, true, false);
    }

    if (section === "config") {
      return renderKeyLine(indent, key, separator, rest, false, false);
    }

    if (
      section === "input" ||
      section === "output" ||
      section === "item" ||
      section === "key" ||
      section === "value"
    ) {
      return [indent, ...renderSocketBody(body)];
    }

    return renderKeyLine(indent, key, separator, rest, false, false);
  }

  if (
    section === "input" ||
    section === "output" ||
    section === "item" ||
    section === "key" ||
    section === "value"
  ) {
    return [indent, ...renderSocketBody(body)];
  }

  return [indent, ...tokenize(body, ARROW_TOKEN, "text-slate-700")];
}

function nextSection(line: string, current: Section): Section {
  const indent = line.match(/^[ \t]*/)?.[0].length ?? 0;
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("//")) return current;
  if (indent > 0) return current;

  if (/^#{1,3}\s*config\s*:?\s*$/i.test(trimmed)) return "config";
  if (/^#{1,3}\s/.test(trimmed)) return null;
  if (trimmed.startsWith("}")) return null;

  const key = trimmed.match(/^([A-Za-z_][A-Za-z0-9_.-]*)\s*:/)?.[1].toLowerCase();
  if (!key) return current;

  if (
    key === "input" ||
    key === "output" ||
    key === "config" ||
    key === "agent" ||
    key === "logic" ||
    key === "item" ||
    key === "key" ||
    key === "value"
  ) {
    return key;
  }
  return null;
}

export function renderHighlightedSource(source: string): React.ReactNode {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let section: Section = null;
  const children: React.ReactNode[] = [];

  lines.forEach((line, index) => {
    if (index > 0) children.push("\n");
    children.push(
      <React.Fragment key={`line-${index}`}>
        {renderLine(line, section)}
      </React.Fragment>
    );
    section = nextSection(line, section);
  });

  // Guarantee the last (possibly empty) line has height.
  children.push(String.fromCharCode(8203));

  return children;
}
