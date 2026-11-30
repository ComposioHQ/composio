import { describe, expect, test } from 'bun:test';
import { scanURLs, validateFiles } from 'next-validate-link';
import * as linkValidation from '../../scripts/validate-links';

describe('link validation', () => {
  test('recognizes explicit bookmark anchors while ignoring fenced examples', () => {
    expect(linkValidation.extractHeadingsFromContent([
      '## Choose a task',
      '- <span id="users" />[Create and reuse](/docs/sessions/create-and-reuse)',
      "<a id='old-name' />",
      '<span data-id="not-an-anchor" />',
      '```html',
      '<span id="example-only" />',
      '```',
    ].join('\n'))).toEqual(['choose-a-task', 'users', 'old-name']);
  });

  test('accepts known toolkit HTML and Markdown routes while rejecting unknown toolkits', async () => {
    const scanned = await scanURLs({
      preset: 'next',
      populate: {
        '(home)/toolkits/[[...slug]]': await linkValidation.getDynamicToolkitEntries(),
      },
    });
    const errors = await validateFiles([{
      path: 'toolkit-links.mdx',
      url: '/docs/toolkit-links',
      content: [
        '[Gmail](/toolkits/gmail)',
        '[Gmail Markdown](/toolkits/gmail.md)',
        '[Gmail MDX](/toolkits/gmail.mdx)',
        '[Unknown toolkit](/toolkits/not-a-real-toolkit.md)',
      ].join('\n'),
    }], { scanned, checkRelativePaths: 'as-url', checkExternal: false });

    expect(errors.flatMap(file => file.errors.map(error => error.url))).toEqual([
      '/toolkits/not-a-real-toolkit.md',
    ]);
  });

  test('strips BOM and CRLF YAML provenance without removing body links', () => {
    const fixture = '\uFEFF---\r\nsources: [{"sourcePath":"guides/example.md","sourceHeading":"Example"}]\r\n---\r\nRead [the guide](/docs/quickstart).\r\n';
    const withoutFrontmatter = (linkValidation as {
      withoutFrontmatter?: (content: string) => string;
    }).withoutFrontmatter;

    expect(withoutFrontmatter).toBeTypeOf('function');
    expect(withoutFrontmatter!(fixture)).toBe('Read [the guide](/docs/quickstart).\r\n');
  });
});
