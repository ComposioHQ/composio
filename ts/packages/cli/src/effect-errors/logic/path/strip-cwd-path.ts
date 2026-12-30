// The directory is matched literally: its name can hold regular expression syntax (`c++`).
export const stripCwdPath = (path: string): string => path.replaceAll(process.cwd(), '.');
