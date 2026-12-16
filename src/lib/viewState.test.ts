import { describe, expect, it } from 'vitest';
import {
  countActiveFilters,
  defaultViewState,
  filtersAreDefault,
  parseViewHash,
  serializeViewHash,
  type ViewState,
} from './viewState';

const SCENARIOS = ['first-scenario', 'second-scenario'];

describe('view state in the URL hash', () => {
  it('uses defaults for an empty hash', () => {
    expect(parseViewHash('', SCENARIOS)).toEqual(defaultViewState('first-scenario'));
  });

  it('serialises the default view as an empty hash', () => {
    expect(serializeViewHash(defaultViewState('first-scenario'), 'first-scenario')).toBe('');
  });

  it('round-trips every field', () => {
    const state: ViewState = {
      scenarioId: 'second-scenario',
      selected: 'aws_route53_record.api.example.com',
      kinds: ['added', 'unchanged'],
      severities: ['critical', 'high'],
      type: 'aws_s3_bucket',
      query: 'public access & more',
      hideReviewed: true,
      showVolatile: true,
      sort: 'type',
      reversed: true,
    };
    const hash = serializeViewHash(state, 'first-scenario');
    expect(hash).toBe(
      'scenario=second-scenario&item=aws_route53_record.api.example.com&kinds=added%2Cunchanged&severity=critical%2Chigh&type=aws_s3_bucket&q=public+access+%26+more&reviewed=hide&volatile=show&sort=type&order=reversed',
    );
    expect(parseViewHash(`#${hash}`, SCENARIOS)).toEqual(state);
  });

  it('writes lists in canonical order so equal views share a URL', () => {
    const state = { ...defaultViewState('first-scenario'), kinds: ['changed', 'added'] as const };
    expect(serializeViewHash(state, 'first-scenario')).toBe('kinds=added%2Cchanged');
  });

  it('keeps an explicitly empty filter list', () => {
    const state = { ...defaultViewState('first-scenario'), severities: [] };
    const hash = serializeViewHash(state, 'first-scenario');
    expect(hash).toBe('severity=');
    expect(parseViewHash(hash, SCENARIOS).severities).toEqual([]);
  });

  it('ignores unknown and malformed values', () => {
    const state = parseViewHash(
      '#scenario=nope&kinds=added,bogus&severity=urgent&sort=random&order=sideways&item=&type=',
      SCENARIOS,
    );
    expect(state.scenarioId).toBe('first-scenario');
    expect(state.kinds).toEqual(['added']);
    expect(state.severities).toEqual(defaultViewState('first-scenario').severities);
    expect(state.sort).toBe('severity');
    expect(state.reversed).toBe(false);
    expect(state.selected).toBeNull();
    expect(state.type).toBeNull();
  });
});

describe('filtersAreDefault', () => {
  it('detects any change from the default filters, ignoring list order', () => {
    const defaults = defaultViewState('first-scenario');
    expect(filtersAreDefault(defaults)).toBe(true);
    expect(filtersAreDefault({ ...defaults, kinds: ['changed', 'removed', 'added'] })).toBe(true);
    expect(filtersAreDefault({ ...defaults, query: 'x' })).toBe(false);
    expect(filtersAreDefault({ ...defaults, hideReviewed: true })).toBe(false);
    expect(filtersAreDefault({ ...defaults, type: 'aws_vpc' })).toBe(false);
    expect(filtersAreDefault({ ...defaults, severities: ['critical'] })).toBe(false);
  });
});

describe('countActiveFilters', () => {
  it('counts changed filter controls, leaving the visible search box out', () => {
    const defaults = defaultViewState('first-scenario');
    expect(countActiveFilters(defaults)).toBe(0);
    expect(countActiveFilters({ ...defaults, query: 'x' })).toBe(0);
    expect(
      countActiveFilters({
        ...defaults,
        kinds: ['added'],
        severities: ['high'],
        type: 'aws_vpc',
        hideReviewed: true,
      }),
    ).toBe(4);
  });
});
