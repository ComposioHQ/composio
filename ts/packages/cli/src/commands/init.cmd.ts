import { isAPIError } from '@composio/client/effect';
import { Command as CliCommand, Flag } from 'effect/cli';
import { Effect, Formatter, Option } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { ComposioUserContext } from 'src/services/user-context';
import { NodeProcess } from 'src/services/node-process';
import { projectKeysToJSON, type ProjectKeys } from 'src/models/project-keys';
import { userDataFromJSON } from 'src/models/user-data';
import {
  createProjectApiKey,
  getSessionInfo,
  listOrgProjects,
  sessionProjectApiKeyOf,
  sessionUserIdOf,
  type OrgProject,
} from 'src/services/composio-account';
import { linkApolloIdentityForAnalytics } from 'src/analytics/dispatch';
import * as constants from 'src/constants';
import { TerminalUI } from 'src/services/terminal-ui';
import { escapeTerminalText } from 'src/ui/escape-terminal-text';
import { browserLogin } from 'src/effects/browser-login';
import { setupCacheDir } from 'src/effects/setup-cache-dir';
import { CLIENT_API_ERROR_TAGS } from 'src/services/composio-errors';
import { commandInputError } from 'src/commands/errors';
import { printFailure, ReportedFailure } from 'src/effects/report-failure';
import {
  describeDecodeError,
  isClientConnectionError,
  isClientDecodeError,
  type ClientApiError,
} from 'src/utils/api-error-extraction';
import { atomicWritePrivateFileString } from 'src/utils/atomic-write';

/**
 * `composio init` — Initialize a developer project in the current directory.
 *
 * ## Behavior
 *
 * 1. **Project selection** — fetches projects from the API and prompts for selection.
 * 2. **Writes config** — saves `<cwd>/.composio/project.json`.
 *
 * ## Flags
 *
 * - `--yes` / `-y` — auto-select the first project from the list
 */

const noBrowserOpt = Flag.Boolean('no-browser').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Login without browser interaction')
);

const yesOpt = Flag.Boolean('yes').pipe(
  Flag.withAlias('y'),
  Flag.withDefault(false),
  Flag.withDescription('Auto-select the current org project, else first developer project')
);

// ---------------------------------------------------------------------------
// File I/O helpers
// ---------------------------------------------------------------------------
/** Writes project keys to `<cwd>/.composio/` and creates a `.gitignore`. */
const writeProjectConfig = (composioDir: string, selected: ProjectKeys) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fs.makeDirectory(composioDir, { recursive: true }).pipe(Effect.catch(() => Effect.void));

    const projectJson = yield* projectKeysToJSON(selected);

    yield* fs.writeFileString(
      path.join(composioDir, constants.PROJECT_CONFIG_FILE_NAME),
      projectJson
    );

    // Create .composio/.gitignore to prevent accidental commits
    const gitignorePath = path.join(composioDir, '.gitignore');
    const gitignoreExists = yield* fs.exists(gitignorePath);

    if (!gitignoreExists) {
      yield* fs.writeFileString(gitignorePath, '*\n');
    }
  });

// ---------------------------------------------------------------------------
// Structured output helper
// ---------------------------------------------------------------------------

const makeOutputJson = (selected: ProjectKeys, composioDir: string) =>
  JSON.stringify({
    org_id: selected.orgId,
    project_id: selected.projectId,
    path: composioDir,
  });

const getGlobalUserApiKey = () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const cacheDir = yield* setupCacheDir;
    const userConfigPath = path.join(cacheDir, constants.USER_CONFIG_FILE_NAME);
    const exists = yield* fs.exists(userConfigPath);

    if (!exists) return undefined;

    const userDataRaw = yield* fs.readFileString(userConfigPath, 'utf8');
    const parsed = yield* userDataFromJSON(userDataRaw).pipe(Effect.option);

    if (Option.isNone(parsed)) return undefined;

    return Option.getOrUndefined(parsed.value.apiKey);
  });

const upsertEnvVar = (content: string, key: string, value: string): string => {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${escapedKey}=.*$`, 'm');

  if (pattern.test(content)) {
    return content.replace(pattern, line);
  }

  return content.trim().length ? `${content.trimEnd()}\n${line}\n` : `${line}\n`;
};

const ensureProjectApiKeyInEnv = (params: { cwd: string; selected: ProjectKeys }) =>
  Effect.gen(function* () {
    const { cwd, selected } = params;
    const ui = yield* TerminalUI;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const envPath = path.join(cwd, '.env.local');
    const invalidEnvFile = commandInputError('dev init');
    const envInfo = yield* fs.lstat(envPath).pipe(
      Effect.map(Option.some),
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(Option.none())),
      Effect.mapError(() =>
        invalidEnvFile('Could not inspect .env.local. Check its permissions and run init again.')
      )
    );

    if (Option.isSome(envInfo)) {
      if (envInfo.value.type === 'SymbolicLink') {
        return yield* invalidEnvFile(
          'Refusing to use a symbolic link for .env.local. Secure the target, then replace the link with a private regular file and run init again.'
        );
      }

      if (envInfo.value.type !== 'File') {
        return yield* invalidEnvFile(
          'Refusing to use .env.local because it is not a regular file. Move it aside and run init again.'
        );
      }

      if ((envInfo.value.mode & 0o077) !== 0) {
        yield* fs
          .chmod(envPath, 0o600)
          .pipe(
            Effect.mapError(() =>
              invalidEnvFile(
                'Could not make .env.local private. Check that you own the file, set its permissions to 0600, and run init again.'
              )
            )
          );
      }
    }

    const envExists = Option.isSome(envInfo);
    const existingEnvContent = envExists ? yield* fs.readFileString(envPath, 'utf8') : '';
    const hasProjectApiKey = /^COMPOSIO_API_KEY=.*/m.test(existingEnvContent);
    const hasTestUserId = /^COMPOSIO_TEST_USER_ID=.*/m.test(existingEnvContent);
    const uakApiKey = yield* getGlobalUserApiKey();

    if (!uakApiKey) {
      yield* ui.log.warn('No global API key found; skipping .env.local creation.');
      return;
    }

    const sessionInfo = yield* getSessionInfo({
      apiKey: uakApiKey,
      orgId: selected.orgId,
      projectId: selected.projectId,
    });

    yield* linkApolloIdentityForAnalytics(sessionInfo.org_member.id, uakApiKey);

    let projectApiKey = sessionProjectApiKeyOf(sessionInfo);

    if (!projectApiKey && !hasProjectApiKey) {
      const dateSuffix = new Date().toISOString().slice(0, 10);

      projectApiKey = yield* createProjectApiKey({
        apiKey: uakApiKey,
        orgId: selected.orgId,
        projectId: selected.projectId,
        name: `composio-cli-${dateSuffix}`,
      });
    }

    const sessionUserId = sessionUserIdOf(sessionInfo);
    const composioTestUserId = `pg-test-${sessionUserId}`;
    const composioDir = path.join(cwd, constants.PROJECT_COMPOSIO_DIR);

    let nextEnvContent = existingEnvContent;

    if (!hasProjectApiKey && projectApiKey) {
      nextEnvContent = upsertEnvVar(nextEnvContent, 'COMPOSIO_API_KEY', projectApiKey);
    }

    if (!hasTestUserId) {
      nextEnvContent = upsertEnvVar(nextEnvContent, 'COMPOSIO_TEST_USER_ID', composioTestUserId);
    }

    if (nextEnvContent !== existingEnvContent) {
      // Owner-only from creation: the file holds the project API key.
      yield* atomicWritePrivateFileString({ fs, target: envPath, contents: nextEnvContent });
    }

    yield* writeProjectConfig(composioDir, {
      ...selected,
      testUserId: Option.some(composioTestUserId),
    });

    if (nextEnvContent !== existingEnvContent) {
      yield* ui.log.step(
        envExists
          ? 'Updated .env.local with Composio credentials'
          : 'Created .env.local with Composio credentials'
      );
    }
  });

const logEnvCreationHttpError = (ui: TerminalUI) => (e: ClientApiError) =>
  Effect.gen(function* () {
    yield* ui.log.warn('Could not create .env.local from session info.');

    if (isClientDecodeError(e)) {
      const { message, hint } = describeDecodeError(e);

      yield* ui.log.error(escapeTerminalText(message));
      yield* ui.log.step(hint);
      return;
    }

    if (isAPIError(e)) {
      yield* ui.log.error(`HTTP ${e.status}`);

      if (e.details) {
        yield* ui.log.error(escapeTerminalText(e.details.message));

        if (e.details.suggested_fix !== undefined) {
          yield* ui.log.step(escapeTerminalText(e.details.suggested_fix));
        }

        return;
      }
    }

    // A connection failure names what the transport reported; every other
    // failure keeps the line it had as a stringified error.
    yield* ui.log.error(
      escapeTerminalText(
        isClientConnectionError(e) && e.description !== undefined
          ? e.description
          : `Error: ${e.message}`
      )
    );
  });

const logEnvCreationDecodingError = (ui: TerminalUI) => (e: { cause?: unknown }) =>
  Effect.gen(function* () {
    yield* ui.log.warn('Could not decode API key response; skipping .env.local creation.');

    if (e.cause) {
      yield* ui.log.error(typeof e.cause === 'string' ? e.cause : Formatter.format(e.cause));
    }
  });

const selectDefaultProject = (params: {
  projects: ReadonlyArray<OrgProject>;
  defaultOrgId: string;
  defaultProjectId?: string;
}): OrgProject | undefined => {
  const { projects, defaultOrgId, defaultProjectId } = params;
  const exactMatch = projects.find(p => p.org_id === defaultOrgId && p.id === defaultProjectId);

  if (exactMatch) return exactMatch;

  const sameOrgFirst = projects.find(p => p.org_id === defaultOrgId);

  if (sameOrgFirst) return sameOrgFirst;

  return projects[0];
};

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

/**
 * CLI command to initialize a Composio project in the current directory.
 *
 * Creates `<cwd>/.composio/project.json` with org_id and project_id.
 * Fetches projects from the API and prompts for selection.
 *
 * @example
 * ```bash
 * composio init
 * composio init --yes
 * ```
 */
export const initCmd = CliCommand.make(
  'init',
  {
    noBrowser: noBrowserOpt,
    yes: yesOpt,
  },
  ({ noBrowser, yes }) =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const proc = yield* NodeProcess;
      const path = yield* Path.Path;

      yield* ui.intro('composio dev init');

      const composioDir = path.join(proc.cwd, constants.PROJECT_COMPOSIO_DIR);

      yield* initInteractiveFlow({ composioDir, noBrowser, yes });
    })
).pipe(CliCommand.withDescription('Initialize this directory with a developer project.'));

/**
 * Interactive init flow — handles login, project selection, wizard, install.
 * Extracted to keep the main command handler under the line limit.
 */
const initInteractiveFlow = (params: { composioDir: string; noBrowser: boolean; yes: boolean }) =>
  Effect.gen(function* () {
    const { composioDir, noBrowser, yes } = params;
    const ui = yield* TerminalUI;
    const ctx = yield* ComposioUserContext;
    const proc = yield* NodeProcess;

    // 1. Ensure global user API key exists (ignore local/project keys).
    let globalApiKey = yield* getGlobalUserApiKey();

    if (!globalApiKey) {
      yield* ui.log.step('No credentials found. Logging in...');
      yield* browserLogin({ scope: 'project', noBrowser });
      globalApiKey = yield* getGlobalUserApiKey();
    }

    // 2. Fetch projects
    const orgIdValue = Option.getOrUndefined(ctx.data.orgId);
    const projectIdValue = Option.getOrUndefined(ctx.data.projectId);

    if (!globalApiKey || !orgIdValue) {
      return yield* commandInputError('dev init')(
        'No global API key or org ID found. Please try `composio login` first.'
      );
    }

    const orgProjects = yield* listOrgProjects({
      apiKey: globalApiKey,
      orgId: orgIdValue,
    }).pipe(
      Effect.catchTag(CLIENT_API_ERROR_TAGS, e =>
        Effect.gen(function* () {
          yield* Effect.logDebug('Failed to list org projects:', e);
          yield* ui.log.warn('Could not fetch projects from the server.');
          yield* ui.log.info(
            'Create a project at https://platform.composio.dev, then run `composio dev init` again.'
          );
          yield* ui.outro('');
          return yield* Effect.fail(e);
        })
      ),
      // Every other failure to reach the API gets the same guidance; only the
      // wording differs by how far the request got.
      Effect.catch(e =>
        Effect.gen(function* () {
          yield* Effect.logDebug('Failed to fetch org projects:', e);
          yield* ui.log.warn('Unexpected response from the server.');
          yield* ui.log.info(
            'Create a project at https://platform.composio.dev, then run `composio dev init` again.'
          );
          yield* ui.outro('');
          return yield* Effect.fail(e);
        })
      )
    );

    if (orgProjects.data.length === 0) {
      const message = 'No projects found for your organization.';

      yield* printFailure(
        ui,
        message,
        'Create a project at https://platform.composio.dev, then run `composio dev init` again.'
      );
      yield* ui.outro('');
      return yield* new ReportedFailure({ message });
    }

    // 3. Select a developer project
    const orgProjectToKeys = (p: OrgProject): ProjectKeys => ({
      orgId: p.org_id,
      projectId: p.id,
      projectName: Option.some(p.name),
      orgName: Option.none(),
      email: Option.some(p.email),
      testUserId: Option.none(),
    });

    const skipProjectPicker = yes || orgProjects.data.length === 1;
    const defaultProject =
      selectDefaultProject({
        projects: orgProjects.data,
        defaultOrgId: orgIdValue,
        defaultProjectId: projectIdValue,
      }) ?? orgProjects.data[0];
    const selectedProject: OrgProject = skipProjectPicker
      ? defaultProject
      : yield* ui.select<OrgProject>(
          'Select a developer project:',
          orgProjects.data.map(p => ({ value: p, label: p.name, hint: p.id }))
        );
    const selected = orgProjectToKeys(selectedProject);

    yield* ui.log.step(`Using developer project "${selectedProject.name}"`);

    // 4. Write project config
    yield* writeProjectConfig(composioDir, selected);
    yield* ensureProjectApiKeyInEnv({ cwd: proc.cwd, selected }).pipe(
      Effect.catchTag(CLIENT_API_ERROR_TAGS, e =>
        Effect.gen(function* () {
          yield* Effect.logDebug('Failed to resolve project API key from session/info:', e);
          yield* logEnvCreationHttpError(ui)(e);
        })
      ),
      // Credential lookup failures can fall back to manual setup. An unsafe
      // credential file raises a command input error and fails the invocation.
      Effect.catch(e => {
        if (e._tag === 'commands/CommandInputError') return Effect.fail(e);

        return Effect.gen(function* () {
          yield* Effect.logDebug('Failed to resolve the project API key:', e);
          yield* logEnvCreationDecodingError(ui)(e);
        });
      })
    );

    yield* ui.log.success(`Project initialized in ${composioDir}/`);
    yield* ui.log.info(
      'This directory will use the selected developer project for manage/listen flows.'
    );
    yield* ui.output(makeOutputJson(selected, composioDir));
    yield* ui.outro('');
  });
