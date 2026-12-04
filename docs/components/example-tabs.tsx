'use client';

import { Tabs as FumadocsTabs, type TabsProps } from 'fumadocs-ui/components/tabs';
import { cn } from '@/lib/utils';

const labels: Record<string, string | undefined> = {
  language: 'Example language',
  'python-mode': 'Python execution mode',
};

/** Name the selectors while keeping Fumadocs' keyboard and persistence behavior. */
export function ExampleTabs({ groupId, className, label, ...props }: TabsProps) {
  const name = groupId && Object.hasOwn(labels, groupId) ? labels[groupId] : undefined;
  if (!name) return <FumadocsTabs {...props} groupId={groupId} className={className} label={label} />;
  return (
    <FumadocsTabs {...props} groupId={groupId}
      className={cn(groupId === 'python-mode' && 'python-mode', className)}
      label={label ?? (groupId === 'python-mode' ? 'Python mode' : undefined)} ref={(root) => {
      root?.querySelector(':scope > [role="tablist"]')?.setAttribute('aria-label', name);
    }} />
  );
}
