import { spawnSync } from 'child_process';

interface AssertPythonIsValidInput {
  files: {
    [filename: string]: string;
  };
}

/**
 * Asserts that the provided Python code is syntactically valid.
 */
export function assertPythonIsValid({ files }: AssertPythonIsValidInput) {
  for (const [filename, code] of Object.entries(files)) {
    try {
      // Use spawnSync to avoid shell quote escaping issues by passing code via stdin
      const {
        status: exitCode,
        stderr,
        stdout,
      } = spawnSync(
        'python3',
        ['-c', 'import sys; compile(sys.stdin.read(), "<string>", "exec")'],
        {
          input: code,
          encoding: 'utf8',
        }
      );

      if (exitCode !== 0) {
        throw new Error(stderr || stdout || 'Python compilation failed');
      }
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(`Invalid Python code in ${filename}:\n${error.message}`);
      }

      throw error;
    }
  }
}
