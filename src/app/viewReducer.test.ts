import { describe, expect, it } from 'vitest';
import { defaultViewState, type ViewState } from '../lib/viewState';
import { viewReducer } from './viewReducer';

const base = defaultViewState('first-scenario');

describe('viewReducer', () => {
  it('starts a new scenario with fresh filters but keeps display preferences', () => {
    const customised: ViewState = {
      ...base,
      selected: 'aws_vpc.demo-vpc',
      query: 'bucket',
      type: 'aws_vpc',
      showVolatile: true,
      sort: 'type',
      reversed: true,
    };
    expect(viewReducer(customised, { type: 'scenario', scenarioId: 'second-scenario' })).toEqual({
      ...defaultViewState('second-scenario'),
      showVolatile: true,
      sort: 'type',
      reversed: true,
    });
  });

  it('toggles kinds and severities, keeping canonical order', () => {
    const withUnchanged = viewReducer(base, { type: 'toggleKind', kind: 'unchanged' });
    expect(withUnchanged.kinds).toEqual(['added', 'removed', 'changed', 'unchanged']);
    expect(viewReducer(withUnchanged, { type: 'toggleKind', kind: 'added' }).kinds).toEqual([
      'removed',
      'changed',
      'unchanged',
    ]);
    const noCritical = viewReducer(base, { type: 'toggleSeverity', severity: 'critical' });
    expect(noCritical.severities).toEqual(['high', 'medium', 'low', 'info']);
    expect(
      viewReducer(noCritical, { type: 'toggleSeverity', severity: 'critical' }).severities,
    ).toEqual(['critical', 'high', 'medium', 'low', 'info']);
  });

  it('only ever adds a kind with showKind', () => {
    const shown = viewReducer(base, { type: 'showKind', kind: 'unchanged' });
    expect(shown.kinds).toContain('unchanged');
    expect(viewReducer(shown, { type: 'showKind', kind: 'unchanged' })).toBe(shown);
  });

  it('updates single fields', () => {
    expect(viewReducer(base, { type: 'select', address: 'aws_vpc.x' }).selected).toBe('aws_vpc.x');
    expect(viewReducer(base, { type: 'resourceType', resourceType: 'aws_vpc' }).type).toBe(
      'aws_vpc',
    );
    expect(viewReducer(base, { type: 'query', query: 'acl' }).query).toBe('acl');
    expect(viewReducer(base, { type: 'hideReviewed', value: true }).hideReviewed).toBe(true);
    expect(viewReducer(base, { type: 'showVolatile', value: true }).showVolatile).toBe(true);
    expect(viewReducer(base, { type: 'sort', key: 'address' }).sort).toBe('address');
    expect(viewReducer(base, { type: 'toggleReversed' }).reversed).toBe(true);
  });

  it('resets filters without touching selection or sorting', () => {
    const filtered: ViewState = {
      ...base,
      selected: 'aws_vpc.x',
      kinds: ['added'],
      severities: [],
      query: 'x',
      type: 'aws_vpc',
      hideReviewed: true,
      sort: 'kind',
    };
    expect(viewReducer(filtered, { type: 'resetFilters' })).toEqual({
      ...base,
      selected: 'aws_vpc.x',
      sort: 'kind',
    });
  });

  it('replaces the whole state', () => {
    const next = defaultViewState('second-scenario');
    expect(viewReducer(base, { type: 'replace', state: next })).toBe(next);
  });
});
