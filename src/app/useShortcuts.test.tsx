import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useShortcuts } from './useShortcuts';

function Harness({ enabled, onJ }: { enabled: boolean; onJ: () => void }) {
  useShortcuts(enabled, { j: onJ });
  return (
    <>
      <label>
        Notes <input type="text" />
      </label>
      <label>
        Agree <input type="checkbox" />
      </label>
      <select aria-label="Choice">
        <option>one</option>
      </select>
      <dialog aria-label="Modal">Dialog</dialog>
    </>
  );
}

describe('useShortcuts', () => {
  it('runs the handler for a matching key', async () => {
    const onJ = vi.fn();
    render(<Harness enabled onJ={onJ} />);
    await userEvent.keyboard('j');
    expect(onJ).toHaveBeenCalledTimes(1);
  });

  it('ignores keys typed into text fields and selects, but not on checkboxes', async () => {
    const onJ = vi.fn();
    const user = userEvent.setup();
    render(<Harness enabled onJ={onJ} />);
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'j');
    screen.getByRole('combobox', { name: 'Choice' }).focus();
    await user.keyboard('j');
    expect(onJ).not.toHaveBeenCalled();
    screen.getByRole('checkbox', { name: 'Agree' }).focus();
    await user.keyboard('j');
    expect(onJ).toHaveBeenCalledTimes(1);
  });

  it('ignores keys pressed with Ctrl, Meta or Alt', async () => {
    const onJ = vi.fn();
    const user = userEvent.setup();
    render(<Harness enabled onJ={onJ} />);
    await user.keyboard('{Control>}j{/Control}{Meta>}j{/Meta}{Alt>}j{/Alt}');
    expect(onJ).not.toHaveBeenCalled();
  });

  it('stays quiet while a modal dialog is open', async () => {
    const onJ = vi.fn();
    render(<Harness enabled onJ={onJ} />);
    document.querySelector('dialog')?.setAttribute('open', '');
    await userEvent.keyboard('j');
    expect(onJ).not.toHaveBeenCalled();
  });

  it('does nothing when disabled', async () => {
    const onJ = vi.fn();
    render(<Harness enabled={false} onJ={onJ} />);
    await userEvent.keyboard('j');
    expect(onJ).not.toHaveBeenCalled();
  });
});
