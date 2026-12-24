import { Effect } from 'effect';
import type { SearchResult, SearchToolSchemas } from 'src/models/tool-search';
import type { Tool } from 'src/models/tools';
import type { TerminalUI } from 'src/services/terminal-ui';
import type { CommandTree } from 'src/commands/surface';
import { commandHintExample, commandHintStep } from 'src/services/command-hints';
import { formatToolsTable } from '../format';

export const stripSearchResultMetadata = <T extends Readonly<Record<string, unknown>>>(
  result: T
) => {
  const {
    reference_workbench_snippets: _referenceWorkbenchSnippets,
    plan_id: _planId,
    ...rest
  } = result;

  return rest;
};

export const TOOL_SCHEMA_PATH_FORMAT = '~/.composio/tool_definitions/<TOOL_SLUG>.json';

export const toHomeRelativePath = (cacheDir: string, absolutePath: string) =>
  absolutePath.startsWith(cacheDir) ? absolutePath.replace(cacheDir, '~/.composio') : absolutePath;

export const collectToolsForResult = (params: {
  result: {
    primary_tool_slugs: ReadonlyArray<string>;
    related_tool_slugs: ReadonlyArray<string>;
  };
  toolSchemas: SearchToolSchemas;
  toolkitSet?: Set<string>;
  limit: number;
}): Tool[] => {
  const mergedSlugs: string[] = [];
  const seen = new Set<string>();

  for (const slug of [...params.result.primary_tool_slugs, ...params.result.related_tool_slugs]) {
    if (!seen.has(slug)) {
      seen.add(slug);
      mergedSlugs.push(slug);
    }
  }

  const toolsList: Tool[] = [];

  for (const slug of mergedSlugs) {
    const schema = params.toolSchemas[slug];

    if (!schema) continue;

    if (params.toolkitSet && !params.toolkitSet.has(schema.toolkit.toLowerCase())) continue;

    toolsList.push({
      slug: schema.tool_slug,
      name: schema.tool_slug,
      description: schema.description ?? '',
      tags: [],
      available_versions: [],
      input_parameters: schema.input_schema ?? {},
      output_parameters: schema.output_schema ?? {},
    });

    if (toolsList.length >= params.limit) break;
  }

  return toolsList;
};

export const buildSearchNextSteps = (params: {
  firstSlug?: string;
  firstToolkit?: string;
  showLinkHint: boolean;
  firstDataArg: string;
  tree: CommandTree;
}) => {
  const steps: Array<{ action: string; command: string }> = [];

  if (params.showLinkHint && params.firstToolkit) {
    steps.push({
      action: 'Link a user account',
      command:
        params.tree === 'root'
          ? commandHintExample('root.link', { toolkit: params.firstToolkit })
          : commandHintExample('dev.connectedAccounts.link', {
              toolkit: params.firstToolkit,
              userId: '<user-id>',
            }),
    });
  }

  if (params.firstSlug) {
    steps.push({
      action: 'Execute a tool',
      command:
        params.tree === 'root'
          ? commandHintExample('root.execute', {
              slug: params.firstSlug,
              data: params.firstDataArg,
            })
          : commandHintExample('dev.playgroundExecute', {
              slug: params.firstSlug,
              userId: '<user-id>',
              data: params.firstDataArg,
            }),
    });
  }

  return steps;
};

export const emitHumanSearchOutput = (params: {
  ui: TerminalUI;
  queries: ReadonlyArray<string>;
  resultsWithTools: Array<{ result: SearchResult; tools: Tool[] }>;
  nextStepsGuidance: ReadonlyArray<string>;
  firstSlug?: string;
  showLinkHint: boolean;
  firstDataArg: string;
  tree: CommandTree;
  error: string | null;
}) =>
  Effect.gen(function* () {
    for (const { result, tools } of params.resultsWithTools) {
      if (params.queries.length > 1) {
        yield* params.ui.log.info(`Results for "${result.use_case}"`);
      }

      if (tools.length === 0) {
        yield* params.ui.log.warn(`No tools found for "${result.use_case}".`);
        continue;
      }

      yield* params.ui.log.info(`Found ${tools.length} tools\n\n${formatToolsTable(tools)}`);

      const planSteps = Array.from(new Set(result.recommended_plan_steps ?? []));

      if (planSteps.length > 0) {
        yield* params.ui.log.info(
          `Plan:\n${planSteps.map((step, i) => `${i + 1}. ${step}`).join('\n')}`
        );
      } else if (params.queries.length === 1 && params.nextStepsGuidance.length > 0) {
        yield* params.ui.log.info(
          `Plan:\n${params.nextStepsGuidance.map((step, i) => `${i + 1}. ${step}`).join('\n')}`
        );
      }
    }

    if (params.firstSlug) {
      const linkHint =
        params.tree === 'root'
          ? commandHintStep('Link an account', 'root.link', { toolkit: '<toolkit>' })
          : commandHintStep('Link an account', 'dev.connectedAccounts.link', {
              toolkit: '<toolkit>',
              userId: '<user-id>',
            });
      const executeHint =
        params.tree === 'root'
          ? commandHintStep('Execute a tool', 'root.execute', {
              slug: params.firstSlug,
              data: params.firstDataArg,
            })
          : commandHintStep('Test a tool against a playground user', 'dev.playgroundExecute', {
              slug: params.firstSlug,
              userId: '<user-id>',
              data: params.firstDataArg,
            });
      const steps = params.showLinkHint ? [linkHint, executeHint] : [executeHint];

      yield* params.ui.log.step(steps.join('\n'));
    }

    if (params.error) {
      yield* params.ui.log.warn(params.error);
    }
  });
