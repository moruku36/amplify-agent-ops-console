// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OwnerDashboard } from '../OwnerDashboard';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function serve(files: Readonly<Record<string, unknown>>) {
  vi.stubGlobal('fetch', async (path: string) => {
    const body = files[path.split('/').at(-1)!];
    return body === undefined
      ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
      : Response.json(body);
  });
}

const board = {
  version: 1,
  observedAt: '2020-01-01T00:00:00Z',
  sourceUrl: 'https://example.com/board',
  agents: [
    {
      id: 'a',
      name: '担当A',
      product: 'X',
      role: '検証',
      current: [{ title: '進行中の作業', status: 'active' }],
      upcoming: [{ title: '確認中の作業', status: 'checking' }],
    },
  ],
};

describe('OwnerDashboard', () => {
  it('reports missing sources as unknown, never as zero', async () => {
    serve({});
    render(<OwnerDashboard />);
    expect(await screen.findAllByText(/not imported yet/)).toHaveLength(3);
    expect(screen.getAllByText('Unknown')).toHaveLength(3);
    expect(screen.queryByText('0')).toBeNull();
  });

  it('marks an old board as stale and filters its tasks by state', async () => {
    serve({ 'board.json': board });
    render(<OwnerDashboard />);
    const card = await screen.findByRole('article', { name: /担当A/ });
    expect(screen.getByText('Old')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Checking 1' }));
    expect(within(card).queryByText('進行中の作業')).toBeNull();
    const match = within(card).getByText('確認中の作業');
    expect(match.closest('details')?.open).toBe(true);
  });

  it('starts in English, switches to Japanese and remembers the choice', async () => {
    serve({ 'board.json': board });
    const first = render(<OwnerDashboard />);
    expect(screen.getByRole('heading', { level: 1, name: 'Agent status' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');

    await userEvent.click(screen.getByRole('button', { name: '日本語' }));
    expect(screen.getByRole('heading', { level: 1, name: 'エージェントの状況' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('ja');
    first.unmount();

    render(<OwnerDashboard />);
    expect(await screen.findByRole('button', { name: '確認中 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'English' })).toBeTruthy();
  });
});
