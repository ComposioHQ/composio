export function missingReleaseNotes(
  changedPaths: string[],
  changesets: { id?: string; releases: { name: string; type: string }[] }[],
  packages: { name: string; directory: string; private?: boolean; bundledInCli?: boolean }[],
  exemption?: string
): string[];
export const CLI_PACKAGE: '@composio/cli';
export const CLI_CHANGESET_PREFIX: 'cli-';
export function invalidCliChangesets(
  changesets: { id: string; releases?: { name: string }[] }[]
): string[];
export function validateChangesets(cwd?: string, base?: string, head?: string): Promise<void>;
export function findIgnoredChangesetReleases(
  status: { changesets?: { id: string; releases?: { name: string }[] }[] },
  ignoredPackages: string[]
): { changeset: string; package: string }[];
