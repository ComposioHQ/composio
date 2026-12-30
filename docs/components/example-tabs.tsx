'use client';

import { Tabs as FumadocsTabs, type TabsProps } from 'fumadocs-ui/components/tabs';
import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

const labels: Record<string, string | undefined> = {
  language: 'Example language',
  'python-mode': 'Python execution mode',
};

const subscribe = () => () => {};
// Hydration keeps the server snapshot until the tab's layout effect restores storage.
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/** Name the selectors while keeping Fumadocs' keyboard and persistence behavior. */
export function ExampleTabs({ groupId, className, label, ...props }: TabsProps) {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const pythonMode = groupId === 'python-mode';
  const name = groupId && Object.hasOwn(labels, groupId) ? labels[groupId] : undefined;
  if (!name) return <FumadocsTabs {...props} groupId={groupId} className={className} label={label} />;
  return (
    <FumadocsTabs
      {...props}
      groupId={groupId}
      data-python-mode-pending={pythonMode && props.persist && !hydrated ? '' : undefined}
      className={cn(groupId === 'language' && 'language-tabs', pythonMode && 'python-mode', className)}
      label={pythonMode ? (
        <Link
          href="/docs/migration-guide/python-async"
          className="underline underline-offset-4"
          title="Async and Sync Python guidance"
        >
          {label ?? 'Python mode'}
        </Link>
      ) : label}
      ref={(root) => {
        root?.querySelector(':scope > [role="tablist"]')?.setAttribute('aria-label', name);
      }}
    />
  );
}
