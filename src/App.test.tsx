import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { axeViolations } from './test/axe';
import { setViewport } from './test/environment';

function renderApp(hash = '') {
  window.history.replaceState(null, '', hash ? `/#${hash}` : '/');
  const user = userEvent.setup();
  render(<App />);
  return user;
}

const listbox = () => screen.getByRole('listbox', { name: 'Resources' });
const options = () => within(listbox()).getAllByRole('option');
const optionNames = () =>
  options().map((element) => element.querySelector('.resource__name')?.textContent);
function option(id: string): HTMLElement {
  const match = options().find(
    (element) => element.querySelector('.resource__name')?.textContent === id,
  );
  if (!match) throw new Error(`No option for ${id}`);
  return match;
}
const resultCount = () => document.querySelector('.results__count')?.textContent;
/** The primary finding's title (the same text also labels related field changes). */
const findingTitle = (container: HTMLElement, title: string) =>
  within(container).getByText(title, { selector: '.finding__title' });
const detailPanel = (id: string) => screen.getByRole('region', { name: id });

describe('Drift Lens app', () => {
  it('renders the default scenario, summary and severity-sorted list', () => {
    renderApp();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hotfix sprawl' }),
    ).toBeInTheDocument();
    expect(screen.getByText('86')).toHaveClass('score__value');
    expect(screen.getByText('Severe')).toBeInTheDocument();
    expect(resultCount()).toBe('Showing 12 of 17 resources');
    expect(optionNames().slice(0, 4)).toEqual([
      'hotfix-admin-access',
      'demo-app-sg',
      'debug-bastion',
      'demo-api-role',
    ]);
  });

  it('shows the first resource in the detail panel on wide screens', () => {
    renderApp();
    const panel = detailPanel('hotfix-admin-access');
    expect(within(panel).getByText('Policy grants full admin (*:*)')).toBeInTheDocument();
    expect(within(panel).getByText('Revert the live change')).toBeInTheDocument();
    expect(within(panel).getByText('Live attributes')).toBeInTheDocument();
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('has no axe violations in the default view', async () => {
    renderApp();
    expect(await axeViolations()).toEqual([]);
  });

  it('filters by drift kind and announces the result count', async () => {
    const user = renderApp();
    await user.click(screen.getByRole('checkbox', { name: 'Changed 10' }));
    expect(optionNames()).toEqual(['hotfix-admin-access', 'debug-bastion']);
    expect(screen.getByText('Showing 2 of 17 resources')).toHaveAttribute('role', 'status');
    await user.click(screen.getByRole('checkbox', { name: 'In sync 5' }));
    expect(options()).toHaveLength(7);
  });

  it('filters by severity and resource type, then resets', async () => {
    const user = renderApp();
    for (const name of ['High 2', 'Medium 3', 'Low 4', 'Info 1']) {
      await user.click(screen.getByRole('checkbox', { name }));
    }
    expect(optionNames()).toEqual(['hotfix-admin-access', 'demo-app-sg']);
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(options()).toHaveLength(12);

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Resource type' }),
      'EC2 instance',
    );
    expect(optionNames()).toEqual(['debug-bastion', 'demo-api-1']);
  });

  it('searches names, fields and findings; Escape clears the search', async () => {
    const user = renderApp();
    const search = screen.getByRole('searchbox', { name: 'Search' });
    await user.type(search, 'bastion');
    expect(optionNames()).toEqual(['debug-bastion']);
    await user.clear(search);
    await user.type(search, 'retention');
    expect(optionNames()).toEqual(['demo-api-logs', 'demo-db']);
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(options()).toHaveLength(12);
  });

  it('shows an empty state when nothing matches', async () => {
    const user = renderApp();
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'no-such-resource');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    const emptyState = screen.getByText('No resources match these filters').closest('div');
    if (!emptyState) throw new Error('Empty state not rendered');
    await user.click(within(emptyState).getByRole('button', { name: 'Reset filters' }));
    expect(options()).toHaveLength(12);
  });

  it('selecting a resource shows its review context and field-level diff', async () => {
    const user = renderApp();
    await user.click(option('demo-app-sg'));
    const panel = detailPanel('demo-app-sg');
    expect(within(panel).getByRole('heading', { level: 2, name: 'demo-app-sg' })).toHaveFocus();
    expect(findingTitle(panel, 'Remote admin port open to the internet')).toBeInTheDocument();
    expect(
      within(panel).getByText('Revert the live change', { selector: '.action-callout__title' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Also flagged')).toBeInTheDocument();
    const change = within(panel).getByText('ingress[name=ssh-debug]').closest('li');
    expect(change).toHaveTextContent('Added field');
    expect(change).toHaveTextContent('Related to Remote admin port open to the internet');
    expect(change).toHaveTextContent('Desirednot set');
    expect(option('demo-app-sg')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => {
      expect(window.location.hash).toContain('item=aws_security_group.demo-app-sg');
    });
  });

  it('supports arrow keys, Home, End and Enter in the listbox with roving focus', async () => {
    const user = renderApp();
    act(() => {
      options()[0]?.focus();
    });
    await user.keyboard('{ArrowDown}');
    expect(options()[1]).toHaveFocus();
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');
    expect(options().filter((element) => element.tabIndex === 0)).toEqual([options()[1]]);
    await user.keyboard('{End}');
    expect(options()[11]).toHaveFocus();
    await user.keyboard('{Home}');
    expect(options()[0]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { level: 2, name: 'hotfix-admin-access' })).toHaveFocus();
  });

  it('marks resources as reviewed and persists the mark', async () => {
    const user = renderApp();
    const panel = detailPanel('hotfix-admin-access');
    const toggle = within(panel).getByRole('button', { name: 'Mark reviewed' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(option('hotfix-admin-access')).toHaveTextContent('Reviewed');
    expect(screen.getByText('1 of 12')).toBeInTheDocument();
    expect(screen.getByText('hotfix-admin-access marked as reviewed')).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('drift-lens:reviewed') ?? '[]')).toEqual([
      'console-hotfix-sprawl/aws_iam_policy.hotfix-admin-access',
    ]);

    await user.click(screen.getByRole('switch', { name: 'Hide reviewed' }));
    expect(optionNames()).not.toContain('hotfix-admin-access');

    await user.click(screen.getByRole('button', { name: 'Clear review marks' }));
    expect(window.localStorage.getItem('drift-lens:reviewed')).toBeNull();
    expect(optionNames()).toContain('hotfix-admin-access');
  });

  it('switches scenarios and keeps the view in the URL hash', async () => {
    const user = renderApp();
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Scenario' }),
      'Public bucket incident',
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Public bucket incident' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Loaded scenario: Public bucket incident')).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.hash).toBe('#scenario=public-bucket-incident');
    });
  });

  it('restores a shared view from the URL hash', () => {
    renderApp('scenario=decommission-gone-wrong&item=aws_kms_key.legacy-reports-key&sort=kind');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Decommission gone wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('kind');
    const panel = detailPanel('legacy-reports-key');
    expect(findingTitle(panel, 'Encryption key disabled or pending deletion')).toBeInTheDocument();
    expect(option('legacy-reports-key')).toHaveAttribute('aria-selected', 'true');
  });

  it('follows edits to the URL hash', () => {
    renderApp();
    act(() => {
      window.history.replaceState(null, '', '/#scenario=clean-baseline');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Clean baseline' })).toBeInTheDocument();
  });

  it('explains a clean baseline and reveals volatile noise on request', async () => {
    const user = renderApp('scenario=clean-baseline');
    expect(screen.getByText('No drift detected')).toBeInTheDocument();
    expect(screen.getByText('In sync', { selector: '.score__band' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show in-sync resources' }));
    expect(options()).toHaveLength(14);

    await user.click(screen.getByRole('switch', { name: 'Show volatile fields' }));
    await user.click(screen.getByRole('checkbox', { name: /^In sync/ }));
    expect(options()).toHaveLength(4);
    expect(detailPanel(optionNames()[0] ?? '')).toHaveTextContent('Volatile metadata only');
  });

  it('runs single-key shortcuts and lets users turn them off', async () => {
    const user = renderApp();
    await user.keyboard('/');
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveFocus();
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });

    await user.keyboard('j');
    expect(option('demo-app-sg')).toHaveFocus();
    await user.keyboard('k');
    expect(option('hotfix-admin-access')).toHaveFocus();
    await user.keyboard('r');
    expect(option('hotfix-admin-access')).toHaveTextContent('Reviewed');
    await user.keyboard(']');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Public bucket incident' }),
    ).toBeInTheDocument();
    await user.keyboard('[[');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hotfix sprawl' }),
    ).toBeInTheDocument();
    await user.keyboard('t');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.keyboard('?');
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await user.click(within(dialog).getByRole('switch', { name: 'Single-key shortcuts' }));
    expect(window.localStorage.getItem('drift-lens:shortcuts')).toBe('false');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    await user.keyboard('j');
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(document.body);
  });

  it('has no axe violations with the shortcuts dialog open', async () => {
    const user = renderApp();
    await user.click(screen.getByRole('button', { name: 'Shortcuts' }));
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('toggles and remembers the colour theme', async () => {
    const user = renderApp();
    const toggle = screen.getByRole('button', { name: 'Dark theme' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('drift-lens:theme')).toBe('dark');
  });

  it('follows the operating system theme until the user chooses one', () => {
    setViewport({ colorScheme: 'dark' });
    renderApp();
    expect(screen.getByRole('button', { name: 'Dark theme' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('copies a link to the current view', async () => {
    const user = renderApp();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(
      within(detailPanel('hotfix-admin-access')).getByRole('button', { name: 'Copy link' }),
    );
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/#item=aws_iam_policy.hotfix-admin-access`,
    );
    expect(screen.getByText('Link to this view copied to the clipboard')).toBeInTheDocument();
  });

  describe('on a narrow screen', () => {
    it('opens resource details in a modal drawer', async () => {
      setViewport({ widthPx: 390 });
      const user = renderApp();
      expect(screen.queryByRole('region', { name: 'hotfix-admin-access' })).not.toBeInTheDocument();
      expect(options().some((element) => element.getAttribute('aria-selected') === 'true')).toBe(
        false,
      );

      await user.click(option('demo-db'));
      const drawer = screen.getByRole('dialog', { name: 'demo-db' });
      expect(findingTitle(drawer, 'Backup retention below 7 days')).toBeInTheDocument();
      expect(within(drawer).getByText('backup_retention_period')).toBeInTheDocument();
      expect(await axeViolations()).toEqual([]);

      await user.click(within(drawer).getByRole('button', { name: 'Close details' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(option('demo-db')).toHaveFocus();
    });

    it('collapses the filters behind a disclosure button', async () => {
      setViewport({ widthPx: 390 });
      const user = renderApp();
      const toggle = screen.getByRole('button', { name: 'Filters' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await user.click(screen.getByRole('checkbox', { name: 'Added 2' }));
      expect(screen.getByRole('button', { name: 'Filters 1 active' })).toBeInTheDocument();
    });
  });
});
