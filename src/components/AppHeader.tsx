import type { Theme } from '../app/usePreferences';
import type { Scenario } from '../lib/snapshot';
import { ChevronDownIcon, KeyboardIcon, LogoMark, MoonIcon, SunIcon } from './Icons';

interface AppHeaderProps {
  scenarios: readonly Scenario[];
  scenarioId: string;
  onScenarioChange: (scenarioId: string) => void;
  theme: Theme;
  onToggleTheme: () => void;
  onShowShortcuts: () => void;
}

export function AppHeader({
  scenarios,
  scenarioId,
  onScenarioChange,
  theme,
  onToggleTheme,
  onShowShortcuts,
}: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header__inner">
        <p className="brand">
          <LogoMark className="brand__mark" />
          <span className="brand__name">Drift Lens</span>
          <span className="brand__tag">Drift review lab</span>
        </p>

        <div className="scenario-picker">
          <label htmlFor="scenario-select" className="scenario-picker__label">
            Scenario
          </label>
          <div className="select">
            <select
              id="scenario-select"
              value={scenarioId}
              onChange={(event) => {
                onScenarioChange(event.target.value);
              }}
            >
              {scenarios.map((scenario) => (
                <option key={scenario.id} value={scenario.id}>
                  {scenario.title}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="select__chevron" />
          </div>
        </div>

        <div className="app-header__actions">
          <button
            type="button"
            className="button button--ghost"
            aria-haspopup="dialog"
            onClick={onShowShortcuts}
          >
            <KeyboardIcon />
            <span className="button__label--collapsible">Shortcuts</span>
          </button>
          <button
            type="button"
            className="button button--ghost"
            aria-pressed={theme === 'dark'}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <MoonIcon /> : <SunIcon />}
            <span className="button__label--collapsible">Dark theme</span>
          </button>
        </div>
      </div>
    </header>
  );
}
