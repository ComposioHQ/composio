type ZodVersion = {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
};

// Keep the minimum in sync with the Zod peer range and the zod-floor test alias.
export const ZOD_FLOOR: ZodVersion = { major: 4, minor: 6, patch: 7 };

export const formatZodVersion = (version: ZodVersion): string =>
  `${version.major}.${version.minor}.${version.patch}`;

export const meetsZodFloor = (version: ZodVersion): boolean =>
  version.major === ZOD_FLOOR.major &&
  (version.minor > ZOD_FLOOR.minor ||
    (version.minor === ZOD_FLOOR.minor && version.patch >= ZOD_FLOOR.patch));

export function assertZodVersion(version: ZodVersion): void {
  if (!meetsZodFloor(version)) {
    throw new Error(
      `@composio/json-schema-to-zod requires zod ^${formatZodVersion(ZOD_FLOOR)}; found ${formatZodVersion(version)}`
    );
  }
}
