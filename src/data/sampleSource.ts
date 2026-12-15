export const SAMPLE_SOURCE = `# Lead Scoring Flow

### config
  user:
    userId: "usr_42"
  scoring:
    weight: 0.6
    windowDays: 30
  badge:
    template: "Lead Score: {{score}} pts"

### node: start
label: Start
slug: start
output:
  trigger: boolean
agent:
  Kick off the run -> @output.trigger.

### node: user_source
label: User Context
slug: input-user
input:
  trigger: boolean
output:
  userId: string
agent:
  Load user @config.user.userId -> @output.userId.

### node: profile_score
label: Profile Score
slug: score-profile
input:
  userId: string
output:
  points: number
agent:
  Read @user_source and score @input.userId with weight @config.scoring.weight -> @output.points.

### node: activity_score
label: Activity Score
slug: score-activity
input:
  userId: string
output:
  points: number
agent:
  Read @user_source and score recent activity over @config.scoring.windowDays days -> @output.points.

### node: sum_scores
label: Aggregate Score
slug: math-sum
input:
  values: number[]
output:
  total: number
agent:
  Sum @input.values -> @output.total.

### node: format_badge
label: Format Badge
slug: text-template
input:
  score: string
output:
  label: string
agent:
  Format @input.score with @config.badge.template and @sum_scores -> @output.label.

### node: end
label: End
slug: end
input:
  result: string
agent:
  Finish the run -> @output.

## collections

### collection: score_history
label: Score History
description: Every score computed during the current run.
item:
  userId: string
  score: number
  at: string

## key-values

### key-value: run-settings
label: Run Settings
description: Mutable settings shared by nodes in this run.
key: string
value:
  enabled: boolean
  threshold: number

## guardrails

### guardrail: score-in-range
label: Score In Range
description: A computed score must be plausible before it is shown to users.
agent:
  You check a computed lead score.
  Allow values from 0 through 100 inclusive.
  Block negative values, values above 100, non-numbers, or fabricated scores.

## edges
@start.output.trigger -> @user_source.inputs.trigger
@user_source.output.userId -> @profile_score.inputs.userId
@user_source.output.userId -> @activity_score.inputs.userId
@profile_score.output.points -> @sum_scores.inputs.values
@activity_score.output.points -> @sum_scores.inputs.values
@sum_scores.output.total -> @format_badge.inputs.score guardrail: score-in-range
@format_badge.output.label -> @end.inputs.result
`;
