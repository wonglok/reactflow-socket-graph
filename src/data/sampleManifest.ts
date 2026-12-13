import type { ReactFlowGraphManifest } from "../types/graph";

export const SAMPLE_MANIFEST: ReactFlowGraphManifest = {
  version: "2.0.0",
  id: "lead-scoring-flow",
  nodes: [
    {
      id: "user_source",
      type: "socketNode",
      position: { x: 20, y: 180 },
      data: {
        handlerType: "input-user",
        label: "User Context",
        text: "@output\n// emits userId",
        config: { userId: "usr_42" },
        inputs: [],
        outputs: [{ id: "userId", label: "User ID", kind: "string" }],
      },
    },
    {
      id: "profile_score",
      type: "socketNode",
      position: { x: 380, y: 20 },
      data: {
        handlerType: "score-profile",
        label: "Profile Score",
        text: "@input.userId -> @output\n@user_source",
        config: { weight: 0.6 },
        inputs: [
          {
            id: "userId",
            label: "User ID",
            kind: "string",
            defaultValue: "usr_42",
          },
        ],
        outputs: [{ id: "points", label: "Points", kind: "number" }],
      },
    },
    {
      id: "activity_score",
      type: "socketNode",
      position: { x: 380, y: 290 },
      data: {
        handlerType: "score-activity",
        label: "Activity Score",
        text: "@input.userId -> @output\n@user_source",
        config: { windowDays: 30 },
        inputs: [
          {
            id: "userId",
            label: "User ID",
            kind: "string",
            defaultValue: "usr_42",
          },
        ],
        outputs: [{ id: "points", label: "Points", kind: "number" }],
      },
    },
    {
      id: "sum_scores",
      type: "socketNode",
      position: { x: 740, y: 150 },
      data: {
        handlerType: "math-sum",
        label: "Aggregate Score",
        text: "@input.values -> @output\n@profile_score @activity_score",
        inputs: [
          {
            id: "values",
            label: "Values",
            kind: "number",
            multi: true,
            required: true,
          },
        ],
        outputs: [{ id: "total", label: "Total", kind: "number" }],
      },
    },
    {
      id: "format_badge",
      type: "socketNode",
      position: { x: 1100, y: 150 },
      data: {
        handlerType: "text-template",
        label: "Format Badge",
        text: "@input.score -> @output\n@sum_scores",
        config: { template: "Lead Score: {{score}} pts" },
        inputs: [
          {
            id: "score",
            label: "Score",
            kind: "string",
            required: true,
          },
        ],
        outputs: [{ id: "label", label: "Badge", kind: "string" }],
      },
    },
  ],
  edges: [
    {
      id: "e1",
      source: "user_source",
      sourceHandle: "userId",
      target: "profile_score",
      targetHandle: "userId",
    },
    {
      id: "e2",
      source: "user_source",
      sourceHandle: "userId",
      target: "activity_score",
      targetHandle: "userId",
    },
    {
      id: "e3",
      source: "profile_score",
      sourceHandle: "points",
      target: "sum_scores",
      targetHandle: "values",
    },
    {
      id: "e4",
      source: "activity_score",
      sourceHandle: "points",
      target: "sum_scores",
      targetHandle: "values",
    },
    {
      id: "e5",
      source: "sum_scores",
      sourceHandle: "total",
      target: "format_badge",
      targetHandle: "score",
    },
  ],
};
