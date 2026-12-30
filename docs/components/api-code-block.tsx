'use client';

import { DynamicCodeBlock } from 'fumadocs-ui/components/dynamic-codeblock.core';
import { Tab } from 'fumadocs-ui/components/tabs';
import { useRenderContext } from 'fumadocs-openapi/ui';
import { ExampleTabs } from './example-tabs';
import { asyncPythonRequest } from '@/lib/api-python-modes';

/** Python stays one language option in generated REST request examples. */
export function APICodeBlock({ lang, code }: { lang: string; code: string }) {
  const { shiki, shikiOptions } = useRenderContext();
  const block = (source: string) => <DynamicCodeBlock lang={lang} code={source}
    highlighter={() => shiki.getOrInit()} options={shikiOptions} />;
  if (lang !== 'python' || !code.includes('response = requests.request(')) return block(code);
  return (
    <ExampleTabs groupId="python-mode" items={['Async', 'Sync']} persist style={{ margin: 0 }}>
      <Tab value="Async">{block(asyncPythonRequest(code))}</Tab>
      <Tab value="Sync">{block(code)}</Tab>
    </ExampleTabs>
  );
}
