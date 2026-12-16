import { Modal } from './Modal';

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

const GLOBAL_SHORTCUTS: [keys: string[], action: string][] = [
  [['/'], 'Focus the search box'],
  [['j'], 'Select the next resource'],
  [['k'], 'Select the previous resource'],
  [['r'], 'Mark the selected resource as reviewed, or unmark it'],
  [['['], 'Previous scenario'],
  [[']'], 'Next scenario'],
  [['t'], 'Switch between light and dark theme'],
  [['?'], 'Show this list'],
];

const LIST_KEYS: [keys: string[], action: string][] = [
  [['↑', '↓'], 'Move through resources'],
  [['Home', 'End'], 'Jump to the first or last resource'],
  [['Enter', 'Space'], 'Open the details of the focused resource'],
  [['Esc'], 'Close a dialog or the details drawer; clear the search box'],
];

function ShortcutTable({ caption, rows }: { caption: string; rows: [string[], string][] }) {
  return (
    <table className="shortcut-table">
      <caption className="shortcut-table__caption">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Key</th>
          <th scope="col">Action</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([keys, action]) => (
          <tr key={action}>
            <td>
              {keys.map((key, index) => (
                <span key={key}>
                  {index > 0 && <span className="shortcut-table__or"> or </span>}
                  <kbd>{key}</kbd>
                </span>
              ))}
            </td>
            <td>{action}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ShortcutsDialog({ open, onClose, enabled, onEnabledChange }: ShortcutsDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="shortcuts-title"
      closeLabel="Close"
      className="modal--dialog"
    >
      <h2 id="shortcuts-title" className="modal__title">
        Keyboard shortcuts
      </h2>
      <p className="modal__intro">
        Everything is reachable with Tab and the keys below. Single-key shortcuts never fire while
        you type in a field.
      </p>
      <ShortcutTable caption="Anywhere on the page" rows={GLOBAL_SHORTCUTS} />
      <ShortcutTable caption="In the resource list" rows={LIST_KEYS} />
      <label className="switch switch--block">
        <input
          type="checkbox"
          role="switch"
          className="switch__input"
          checked={enabled}
          aria-describedby="shortcuts-hint"
          onChange={(event) => {
            onEnabledChange(event.target.checked);
          }}
        />
        <span className="switch__track" aria-hidden="true" />
        Single-key shortcuts
      </label>
      <p id="shortcuts-hint" className="field__hint">
        Turn these off if they clash with screen reader or speech input commands. Arrow keys in the
        list keep working.
      </p>
    </Modal>
  );
}
