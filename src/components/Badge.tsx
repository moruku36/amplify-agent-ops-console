import type { ReactNode } from 'react';

import type { Tone } from '../ui/presentation';

type BadgeProps = {
  readonly tone: Tone;
  readonly children: ReactNode;
};

export function Badge({ tone, children }: BadgeProps) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}
