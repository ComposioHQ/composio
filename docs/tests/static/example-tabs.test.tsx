import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Tab } from 'fumadocs-ui/components/tabs';
import { ExampleTabs } from '../../components/example-tabs';

test('persisted Python modes wait for hydration without discarding the SSR example', () => {
  const html = renderToStaticMarkup(
    <ExampleTabs groupId="python-mode" items={['Async', 'Sync']} persist>
      <Tab value="Async">async example</Tab>
      <Tab value="Sync">sync example</Tab>
    </ExampleTabs>,
  );
  expect(html).toContain('data-python-mode-pending=""');
  expect(html).toContain('async example');
  expect(html).toContain('href="/docs/migration-guide/python-async"');
});

test('unpersisted modes and other selectors do not wait for stored preferences', () => {
  for (const props of [
    { groupId: 'python-mode', items: ['Async', 'Sync'] },
    { groupId: 'language', items: ['Python', 'TypeScript'], persist: true },
  ]) {
    const html = renderToStaticMarkup(<ExampleTabs {...props} />);
    expect(html).not.toContain('data-python-mode-pending');
  }
});
