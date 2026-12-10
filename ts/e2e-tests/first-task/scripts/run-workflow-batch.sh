#!/usr/bin/env bash
set -euo pipefail

batch="$1"
title="$2"
filters="$3"
max_cost="$4"
allow_missing_user_key="$5"
shift 5

read -r -a args <<< "$filters"
# The planned row IDs, from the same filters, before anything is spent.
if ! bun run src/bin.ts plan "${args[@]}" --json > "$RUNNER_TEMP/planned.json"; then
  echo "::error::the planner failed for: $filters"
  exit 1
fi
if [ -n "$max_cost" ]; then args+=(--max-cost "$max_cost"); fi
args+=("$@")
FIRST_TASK_WORKFLOW_ARGS=$(jq -cn --args '$ARGS.positional' -- \
  --mode "$MODE" --batch "$batch" "${args[@]}") || exit 1
FIRST_TASK_WORKFLOW_ARGS="$FIRST_TASK_WORKFLOW_ARGS" FIRST_TASK_WORKFLOW_SUMMARY="$RUNNER_TEMP/run.json" \
  FIRST_TASK_WORKFLOW_EXIT_FILE="$RUNNER_TEMP/run.exit" \
  bun test test/matrix.workflow.test.ts > "$RUNNER_TEMP/run.stdout" || {
    cat "$RUNNER_TEMP/run.stdout"
    exit 1
  }
code=$(cat "$RUNNER_TEMP/run.exit") || exit 1
if [ ! -s "$RUNNER_TEMP/run.json" ]; then
  echo "::error::the batch wrote no summary (exit $code); its stdout is in run.stdout."
  cat "$RUNNER_TEMP/run.stdout" || true
  exit 1
fi
rows="results/$batch/rows.jsonl"
if [ ! -s "$rows" ]; then
  echo "::error::the batch wrote no rows (exit $code)."
  exit 1
fi
if ! faults="$(jq -rn --arg batch "$batch" --argjson code "$code" \
    --argjson allow_missing_user_key "$allow_missing_user_key" \
    --slurpfile summary "$RUNNER_TEMP/run.json" --slurpfile plan "$RUNNER_TEMP/planned.json" \
    --slurpfile rows "$rows" "$BATCH_FAULTS")"; then
  faults="the runner's summary or rows.jsonl is not valid JSON (exit $code)"
fi
# What the batch spent, for the examples job. Empty when the summary does not say.
echo "spent=$(jq -r '.spent.amount // empty' "$RUNNER_TEMP/run.json" 2> /dev/null || true)" >> "$GITHUB_OUTPUT"
# The examples job is settled against the rows, not against that total: see COST_BOUND.
ceiling="$(bun -e "import config from './first-task.config.ts'; console.log(config.budget.maxVariantCost)")"
upper=''
unknown=''
if bound="$(jq -rn --argjson ceiling "$ceiling" --slurpfile rows "$rows" "$COST_BOUND")"; then
  upper="$(jq -r '.upper' <<< "$bound")"
  unknown="$(jq -r '.unknown' <<< "$bound")"
else
  echo "::warning::the rows of this batch could not be summed; the examples job counts it at its reported total, which is a floor."
fi
echo "spent-upper=$upper" >> "$GITHUB_OUTPUT"
if [ -n "$unknown" ] && [ "$unknown" != "0" ]; then
  echo "::warning::$unknown row(s) of $batch ended with no cost and are counted at the per-variant ceiling (USD $ceiling) when the examples job settles max_cost."
fi
{
  echo "## $title (\`$MODE\`)"
  echo
  if [ -n "$faults" ]; then
    echo "The batch did not finish as a batch must, and the step failed:"
    echo
    while IFS= read -r fault; do echo "- $fault"; done <<< "$faults"
    echo
  fi
  echo '```json'
  jq '{counts, spent, notStartedForBudget, problems}' "$RUNNER_TEMP/run.json" || true
  echo '```'
  if [ -n "$unknown" ] && [ "$unknown" != "0" ]; then
    echo
    echo "$unknown row(s) ended with no cost. Each counts at the per-variant ceiling (USD $ceiling) when the examples job settles \`max_cost\`, because a reported total is a floor."
  fi
} >> "$GITHUB_STEP_SUMMARY"
if [ -n "$faults" ]; then
  while IFS= read -r fault; do echo "::error::$fault"; done <<< "$faults"
  exit 1
fi
