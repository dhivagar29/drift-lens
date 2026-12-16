import { useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { STORAGE_KEYS } from './app/storage';
import { useMediaQuery } from './app/useMediaQuery';
import { reviewKey, useReviewed, useStoredFlag, useTheme } from './app/usePreferences';
import { useShortcuts } from './app/useShortcuts';
import { useViewState } from './app/useViewState';
import { AppHeader } from './components/AppHeader';
import { FilterBar } from './components/FilterBar';
import { Modal } from './components/Modal';
import { focusOption } from './components/optionFocus';
import { ResourceDetail } from './components/ResourceDetail';
import { ResourceList } from './components/ResourceList';
import { ScenarioBrief } from './components/ScenarioBrief';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { SummaryPanel } from './components/SummaryPanel';
import { getScenario, SCENARIO_IDS, SCENARIOS } from './data/scenarios';
import { analyzeScenario } from './lib/analysis';
import { pluralize } from './lib/format';
import { queryItems } from './lib/query';
import { filtersAreDefault, serializeViewHash } from './lib/viewState';

/** Matches the two-column breakpoint in layout.css. Below it, details open in a drawer. */
const WIDE_LAYOUT = '(min-width: 64rem)';

export function App() {
  const [state, dispatch] = useViewState(SCENARIO_IDS);
  const { theme, toggleTheme } = useTheme();
  const { reviewed, toggleReviewed, clearReviewed } = useReviewed();
  const [shortcutsEnabled, setShortcutsEnabled] = useStoredFlag(STORAGE_KEYS.shortcuts, true);
  const wide = useMediaQuery(WIDE_LAYOUT);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  const scenario = getScenario(state.scenarioId);
  const analysis = useMemo(
    () => analyzeScenario(scenario, { ignoreVolatile: !state.showVolatile }),
    [scenario, state.showVolatile],
  );
  const isReviewed = useCallback(
    (address: string) => reviewed.has(reviewKey(scenario.id, address)),
    [reviewed, scenario.id],
  );
  const visible = useMemo(
    () =>
      queryItems(analysis.items, state, { key: state.sort, reversed: state.reversed }, isReviewed),
    [analysis.items, state, isReviewed],
  );

  // An explicit selection wins while it is visible; wide layouts otherwise show the first item.
  const current =
    visible.find((item) => item.address === state.selected) ?? (wide ? visible[0] : undefined);
  const driftedKeys = analysis.items
    .filter((item) => item.review !== null)
    .map((item) => reviewKey(scenario.id, item.address));
  const reviewedCount = driftedKeys.filter((key) => reviewed.has(key)).length;

  const selectScenario = (scenarioId: string) => {
    dispatch({ type: 'scenario', scenarioId });
    setDrawerOpen(false);
    setAnnouncement(`Loaded scenario: ${getScenario(scenarioId).title}`);
  };

  const cycleScenario = (step: number) => {
    const index = SCENARIOS.indexOf(scenario);
    const next = SCENARIOS[(index + step + SCENARIOS.length) % SCENARIOS.length];
    if (next) selectScenario(next.id);
  };

  const activate = (address: string) => {
    if (wide) {
      flushSync(() => {
        dispatch({ type: 'select', address });
      });
      detailHeadingRef.current?.focus();
    } else {
      dispatch({ type: 'select', address });
      setDrawerOpen(true);
    }
  };

  const moveSelection = (step: number) => {
    if (visible.length === 0) return;
    const index = current ? visible.indexOf(current) : -1;
    const next =
      index === -1 ? visible[0] : visible[Math.max(0, Math.min(visible.length - 1, index + step))];
    if (!next) return;
    dispatch({ type: 'select', address: next.address });
    focusOption(next.address);
  };

  const toggleCurrentReviewed = () => {
    if (!current?.review) return;
    const wasReviewed = isReviewed(current.address);
    toggleReviewed(reviewKey(scenario.id, current.address));
    setAnnouncement(
      wasReviewed
        ? `${current.id} is no longer marked as reviewed`
        : `${current.id} marked as reviewed`,
    );
  };

  const copyLink = async () => {
    const hash = serializeViewHash(
      { ...state, selected: current?.address ?? state.selected },
      SCENARIO_IDS[0] ?? '',
    );
    const url = `${window.location.href.split('#')[0] ?? ''}${hash ? `#${hash}` : ''}`;
    try {
      await navigator.clipboard.writeText(url);
      setAnnouncement('Link to this view copied to the clipboard');
    } catch {
      setAnnouncement('Could not copy the link. Copy it from the address bar instead.');
    }
  };

  useShortcuts(shortcutsEnabled, {
    '/': () => searchRef.current?.focus(),
    j: () => {
      moveSelection(1);
    },
    k: () => {
      moveSelection(-1);
    },
    r: toggleCurrentReviewed,
    t: () => {
      toggleTheme();
      setAnnouncement(theme === 'dark' ? 'Light theme on' : 'Dark theme on');
    },
    '?': () => {
      setShortcutsOpen(true);
    },
    '[': () => {
      cycleScenario(-1);
    },
    ']': () => {
      cycleScenario(1);
    },
  });

  const resultCount =
    visible.length === analysis.items.length
      ? `All ${pluralize(visible.length, 'resource')}`
      : `Showing ${visible.length} of ${pluralize(analysis.items.length, 'resource')}`;

  const detail = (headingId: string) =>
    current && (
      <ResourceDetail
        item={current}
        scenario={scenario}
        reviewed={isReviewed(current.address)}
        onToggleReviewed={toggleCurrentReviewed}
        onCopyLink={() => void copyLink()}
        headingId={headingId}
        headingRef={detailHeadingRef}
      />
    );

  return (
    <>
      <nav className="skip-links" aria-label="Skip links">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <a className="skip-link" href="#resources">
          Skip to resource list
        </a>
      </nav>

      <AppHeader
        scenarios={SCENARIOS}
        scenarioId={scenario.id}
        onScenarioChange={selectScenario}
        theme={theme}
        onToggleTheme={toggleTheme}
        onShowShortcuts={() => {
          setShortcutsOpen(true);
        }}
      />

      <main id="main" className="app-main">
        <div className="overview">
          <ScenarioBrief
            key={scenario.id}
            scenario={scenario}
            position={SCENARIOS.indexOf(scenario) + 1}
            count={SCENARIOS.length}
          />
          <SummaryPanel
            summary={analysis.summary}
            reviewedCount={reviewedCount}
            onClearReviewed={() => {
              clearReviewed(driftedKeys);
              setAnnouncement('Review marks cleared for this scenario');
            }}
          />
        </div>

        <FilterBar
          state={state}
          dispatch={dispatch}
          summary={analysis.summary}
          types={analysis.types}
          searchRef={searchRef}
        />

        <div className="workspace">
          <section id="resources" className="results" aria-labelledby="results-heading">
            <div className="results__header">
              <h2 id="results-heading" className="results__title">
                Resources
              </h2>
              <p role="status" className="results__count">
                {resultCount}
              </p>
            </div>
            {visible.length > 0 ? (
              <ResourceList
                items={visible}
                selected={current?.address ?? null}
                isReviewed={isReviewed}
                onSelect={(address) => {
                  dispatch({ type: 'select', address });
                }}
                onActivate={activate}
                labelledBy="results-heading"
              />
            ) : (
              <div className="empty-state">
                {analysis.summary.drifted === 0 && filtersAreDefault(state) ? (
                  <>
                    <p className="empty-state__title">No drift detected</p>
                    <p>
                      All {pluralize(analysis.summary.total, 'resource')} match the desired state.
                    </p>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        dispatch({ type: 'showKind', kind: 'unchanged' });
                      }}
                    >
                      Show in-sync resources
                    </button>
                  </>
                ) : (
                  <>
                    <p className="empty-state__title">No resources match these filters</p>
                    <p>Try a different search, or widen the kind and severity filters.</p>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        dispatch({ type: 'resetFilters' });
                      }}
                    >
                      Reset filters
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {wide && (
            <section
              className="detail-panel"
              aria-labelledby={current ? 'detail-heading' : 'detail-placeholder'}
            >
              {detail('detail-heading') ?? (
                <div className="detail-placeholder">
                  <h2 id="detail-placeholder" className="detail-placeholder__title">
                    Nothing selected
                  </h2>
                  <p>Choose a resource to see its field-level diff and review guidance.</p>
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <p>
          <strong>All data is synthetic.</strong> Accounts, resources, IP addresses and domains are
          invented for this lab; nothing here describes real infrastructure.
        </p>
        <p>Drift Lens · MIT licensed</p>
      </footer>

      {!wide && (
        <Modal
          open={drawerOpen && current !== undefined}
          onClose={() => {
            setDrawerOpen(false);
          }}
          labelledBy="drawer-heading"
          closeLabel="Close details"
          className="modal--drawer"
        >
          {detail('drawer-heading')}
        </Modal>
      )}

      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => {
          setShortcutsOpen(false);
        }}
        enabled={shortcutsEnabled}
        onEnabledChange={setShortcutsEnabled}
      />

      <div role="status" className="visually-hidden">
        {announcement}
      </div>
    </>
  );
}
