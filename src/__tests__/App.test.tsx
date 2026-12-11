// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { App } from '../App';

afterEach(() => {
  cleanup();
});

async function openHomeCard(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp,
): Promise<void> {
  await user.click(screen.getByRole('button', { name }));
}

function nav(): HTMLElement {
  return screen.getByRole('navigation', { name: '表示切替' });
}

describe('A03 demo console', () => {
  it('renders 私の判断待ち first with disconnected status, no numeric counts, and no buttons', () => {
    render(<App />);
    const headings = screen.getAllByRole('heading', { level: 2 });
    expect(headings[0]?.textContent?.trim()).toBe('私の判断待ち');
    const region = screen.getByRole('region', { name: '私の判断待ち' });
    const regionText = region.textContent ?? '';
    expect(regionText).toContain('判定不可（未接続）');
    expect(regionText).not.toMatch(/[0-9０-９]/);
    expect(within(region).queryAllByRole('button')).toHaveLength(0);
  });

  it('renders the three attention cards, queue, tabs, and reset control', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'いま確認すること' }),
    ).not.toBeNull();
    expect(screen.getByText('架空データ · デモ')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'デモを初期状態に戻す' }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /^要確認のタスク、2件。/ }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /^残高、3件。/ }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /^未読の状態共有、2件。/ }),
    ).not.toBeNull();
    expect(
      screen.getAllByRole('button', { name: /詳細を開く$/ }),
    ).toHaveLength(10);

    for (const label of ['ホーム', 'タスク', '残高', '共有']) {
      expect(
        within(nav()).getByRole('button', { name: label }),
      ).not.toBeNull();
    }
    expect(
      within(nav())
        .getByRole('button', { name: 'ホーム' })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('opens detail from each of the three priority cards and returns home', async () => {
    const user = userEvent.setup();
    render(<App />);

    await openHomeCard(user, /^要確認のタスク、2件。/);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '本番反映の承認を確認する',
      }),
    ).not.toBeNull();
    expect(screen.getByText(/期限を過ぎた要確認です/)).not.toBeNull();
    expect(screen.getByRole('heading', { name: '出典と鮮度' })).not.toBeNull();
    await user.click(screen.getByRole('button', { name: '← ホームに戻る' }));

    await openHomeCard(user, /^残高、3件。/);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Demo Search の残高' }),
    ).not.toBeNull();
    expect(screen.getByText(/残高が0のため、低下として扱います/)).not.toBeNull();
    await user.click(screen.getByRole('button', { name: '← ホームに戻る' }));

    await openHomeCard(user, /^未読の状態共有、2件。/);
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '週次レポートの下書きを共有しました。',
      }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: '既読にする' }),
    ).not.toBeNull();
  });

  it('supports keyboard activation and exposes an accessible card name', async () => {
    const user = userEvent.setup();
    render(<App />);

    const card = screen.getByRole('button', {
      name: /^要確認のタスク、2件。/,
    });
    card.focus();
    expect(document.activeElement).toBe(card);
    await user.keyboard('{Enter}');

    const heading = screen.getByRole('heading', {
      level: 1,
      name: '本番反映の承認を確認する',
    });
    expect(heading).not.toBeNull();
    expect(document.activeElement).toBe(heading);
  });

  it('marks a share read, reflects it on home, and reset restores the scenario', async () => {
    const user = userEvent.setup();
    render(<App />);

    await openHomeCard(user, /^未読の状態共有、2件。/);
    await user.click(screen.getByRole('button', { name: '既読にする' }));

    expect(
      screen.getByRole('button', { name: '未読に戻す' }),
    ).not.toBeNull();
    expect(screen.getByText('状態共有を既読にしました。')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: '← ホームに戻る' }));
    expect(
      screen.getByRole('button', { name: /^未読の状態共有、1件。/ }),
    ).not.toBeNull();

    await user.click(
      screen.getByRole('button', { name: 'デモを初期状態に戻す' }),
    );
    expect(
      screen.getByRole('button', { name: /^未読の状態共有、2件。/ }),
    ).not.toBeNull();
    expect(
      screen.getByText('デモを初期状態に戻しました。'),
    ).not.toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: 'いま確認すること' }),
    ).not.toBeNull();
  });

  it('filters tasks by agent and restores all tasks', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(nav()).getByRole('button', { name: 'タスク' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'タスク' }),
    ).not.toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'タスク' }),
    );
    expect(screen.getByText('5件を表示')).not.toBeNull();

    await user.selectOptions(screen.getByLabelText('担当'), 'media');
    expect(screen.getByText('1件を表示')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /投稿文の最終確認/ }),
    ).not.toBeNull();
    expect(
      screen.queryByRole('button', { name: /本番反映の承認を確認する/ }),
    ).toBeNull();

    await user.click(screen.getByRole('button', { name: '絞り込みを解除' }));
    expect(screen.getByText('5件を表示')).not.toBeNull();
  });

  it('filters quotas by low, unknown, and healthy', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(nav()).getByRole('button', { name: '残高' }));

    expect(screen.getByText('4件を表示')).not.toBeNull();
    await user.selectOptions(screen.getByLabelText('残高の状態'), 'low');
    expect(screen.getByText('2件を表示')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /Demo LLM/ }),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /Demo Search/ }),
    ).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Demo Vision/ })).toBeNull();

    await user.selectOptions(screen.getByLabelText('残高の状態'), 'unknown');
    expect(screen.getByText('1件を表示')).not.toBeNull();
    expect(
      screen.getByRole('button', { name: /Demo Vision/ }),
    ).not.toBeNull();
  });

  it('filters unread shares and keeps detail navigation within the list', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(nav()).getByRole('button', { name: '共有' }));

    await user.selectOptions(screen.getByLabelText('既読'), 'unread');
    expect(screen.getByText('2件を表示')).not.toBeNull();

    await user.click(
      screen.getByRole('button', { name: /週次レポートの下書きを共有しました。/ }),
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: '週次レポートの下書きを共有しました。',
      }),
    ).not.toBeNull();
    await user.click(
      screen.getByRole('button', { name: '← 状態共有一覧に戻る' }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: '状態共有' }),
    ).not.toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: '状態共有' }),
    );
    expect(screen.getByText('2件を表示')).not.toBeNull();
  });

  it('resets filters and view from a filtered detail', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(nav()).getByRole('button', { name: 'タスク' }));
    await user.selectOptions(screen.getByLabelText('担当'), 'media');
    await user.click(
      screen.getByRole('button', { name: /投稿文の最終確認/ }),
    );

    await user.click(
      screen.getByRole('button', { name: 'デモを初期状態に戻す' }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'いま確認すること' }),
    ).not.toBeNull();
    expect(screen.getByText('要確認 7件')).not.toBeNull();
  });
});
