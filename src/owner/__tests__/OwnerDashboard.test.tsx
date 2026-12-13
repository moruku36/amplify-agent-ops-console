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

  it('handles malformed usage currency as a source error without crashing or showing zero', async () => {
    serve({
      'usage.json': {
        version: 1,
        items: [
          {
            id: 'api',
            name: 'API Credit',
            kind: 'balance',
            value: 12.5,
            currency: 'BAD1',
            observed: '2030-01-01T00:00:00Z',
          },
        ],
      },
    });
    render(<OwnerDashboard />);
    expect(
      await screen.findByText(
        /could not be read\. Counts and balances are unknown\. Details: .*usage\.items\[0\]\.currency/,
      ),
    ).toBeTruthy();
    expect(screen.getAllByText(/not imported yet/)).toHaveLength(2);
    expect(screen.queryByText('API Credit')).toBeNull();
    expect(screen.queryByText(/12\.5/)).toBeNull();
    expect(screen.queryByText('0')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: '日本語' }));
    expect(
      screen.getByText(/読み込めませんでした。.*usage\.items\[0\]\.currency.*件数や残高は不明です。/),
    ).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });
});
