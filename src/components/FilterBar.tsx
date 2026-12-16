import { useState, type Dispatch, type Ref } from 'react';
import type { ViewAction } from '../app/viewReducer';
import type { DriftSummary } from '../lib/analysis';
import { DRIFT_KINDS } from '../lib/diff';
import { SORT_KEYS, SORT_LABELS } from '../lib/query';
import { SEVERITIES } from '../lib/rules/types';
import { countActiveFilters, filtersAreDefault, type ViewState } from '../lib/viewState';
import { KIND_LABELS, SEVERITY_LABELS, resourceTypeLabel } from '../lib/vocabulary';
import { ChevronDownIcon, FilterIcon, KindIcon, SearchIcon, SeverityIcon, SortIcon } from './Icons';

interface FilterBarProps {
  state: ViewState;
  dispatch: Dispatch<ViewAction>;
  summary: DriftSummary;
  types: readonly string[];
  searchRef: Ref<HTMLInputElement>;
}

export function FilterBar({ state, dispatch, summary, types, searchRef }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const active = countActiveFilters(state);

  return (
    <search className="filters" aria-labelledby="filters-heading">
      <h2 id="filters-heading" className="visually-hidden">
        Filter and sort resources
      </h2>

      <div className="filters__primary">
        <div className="field field--search">
          <label htmlFor="resource-search" className="field__label">
            Search
          </label>
          <div className="search-input">
            <SearchIcon className="search-input__icon" />
            <input
              ref={searchRef}
              id="resource-search"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Name, type, field or finding"
              value={state.query}
              onChange={(event) => {
                dispatch({ type: 'query', query: event.target.value });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && state.query !== '') {
                  event.preventDefault();
                  dispatch({ type: 'query', query: '' });
                }
              }}
            />
            <kbd className="search-input__key" aria-hidden="true">
              /
            </kbd>
          </div>
        </div>

        <button
          type="button"
          className="button button--secondary filters__toggle"
          aria-expanded={open}
          aria-controls="filter-panel"
          onClick={() => {
            setOpen((current) => !current);
          }}
        >
          <FilterIcon />
          Filters{' '}
          {active > 0 && (
            <span className="count-pill">
              {active} <span className="visually-hidden">active</span>
            </span>
          )}
        </button>
      </div>

      <div id="filter-panel" className="filters__panel" data-open={open}>
        <fieldset className="chip-group">
          <legend className="field__label">Drift kind</legend>
          <div className="chip-group__chips">
            {DRIFT_KINDS.map((kind) => (
              <label key={kind} className="chip" data-kind={kind}>
                <input
                  type="checkbox"
                  className="chip__input"
                  checked={state.kinds.includes(kind)}
                  onChange={() => {
                    dispatch({ type: 'toggleKind', kind });
                  }}
                />
                <KindIcon kind={kind} className="chip__icon" />
                <span>{KIND_LABELS[kind]}</span>{' '}
                <span className="chip__count">{summary.byKind[kind]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="chip-group">
          <legend className="field__label">Severity</legend>
          <div className="chip-group__chips">
            {SEVERITIES.map((severity) => (
              <label key={severity} className="chip" data-severity={severity}>
                <input
                  type="checkbox"
                  className="chip__input"
                  checked={state.severities.includes(severity)}
                  onChange={() => {
                    dispatch({ type: 'toggleSeverity', severity });
                  }}
                />
                <SeverityIcon severity={severity} className="chip__icon" />
                <span>{SEVERITY_LABELS[severity]}</span>{' '}
                <span className="chip__count">{summary.bySeverity[severity]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="filters__selects">
          <div className="field">
            <label htmlFor="type-filter" className="field__label">
              Resource type
            </label>
            <div className="select">
              <select
                id="type-filter"
                value={state.type ?? ''}
                onChange={(event) => {
                  const { value } = event.target;
                  dispatch({ type: 'resourceType', resourceType: value === '' ? null : value });
                }}
              >
                <option value="">All types</option>
                {types.map((type) => (
                  <option key={type} value={type}>
                    {resourceTypeLabel(type)}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="select__chevron" />
            </div>
          </div>

          <div className="field">
            <label htmlFor="sort-select" className="field__label">
              Sort by
            </label>
            <div className="sort-control">
              <div className="select">
                <select
                  id="sort-select"
                  value={state.sort}
                  onChange={(event) => {
                    const key = SORT_KEYS.find((candidate) => candidate === event.target.value);
                    if (key) dispatch({ type: 'sort', key });
                  }}
                >
                  {SORT_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {SORT_LABELS[key]}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="select__chevron" />
              </div>
              <button
                type="button"
                className="button button--secondary button--icon"
                aria-pressed={state.reversed}
                onClick={() => {
                  dispatch({ type: 'toggleReversed' });
                }}
              >
                <SortIcon />
                <span className="visually-hidden">Reverse order</span>
              </button>
            </div>
          </div>
        </div>

        <div className="filters__toggles">
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              className="switch__input"
              checked={state.hideReviewed}
              onChange={(event) => {
                dispatch({ type: 'hideReviewed', value: event.target.checked });
              }}
            />
            <span className="switch__track" aria-hidden="true" />
            Hide reviewed
          </label>
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              className="switch__input"
              aria-describedby="volatile-hint"
              checked={state.showVolatile}
              onChange={(event) => {
                dispatch({ type: 'showVolatile', value: event.target.checked });
              }}
            />
            <span className="switch__track" aria-hidden="true" />
            Show volatile fields
          </label>
          <p id="volatile-hint" className="field__hint">
            <code>last_modified</code>, <code>etag</code> and <code>updated_at</code> change on
            every write and are ignored unless shown.
          </p>
          {!filtersAreDefault(state) && (
            <button
              type="button"
              className="button button--text"
              onClick={() => {
                dispatch({ type: 'resetFilters' });
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      </div>
    </search>
  );
}
