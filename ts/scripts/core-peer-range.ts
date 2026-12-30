/** pnpm rewrites this peer to the coordinated core version when packing. */
export const resolveCorePeerRange = (range: string, coreVersion: string): string => {
  if (range === 'workspace:^') return `^${coreVersion}`;

  if (range.startsWith('workspace:')) throw new Error(`Unsupported core workspace peer: ${range}`);

  return range;
};
