import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../json';
import { conditionPaths, evaluate, type Condition } from './conditions';

const sg: JsonObject = {
  name: 'demo-app-sg',
  ingress: [
    { name: 'https', protocol: 'tcp', from_port: 443, to_port: 443, cidr_blocks: ['0.0.0.0/0'] },
    { name: 'ssh', protocol: 'tcp', from_port: 22, to_port: 22, cidr_blocks: ['10.20.0.0/16'] },
  ],
  tags: { owner: 'platform', retired: null },
  retention: 30,
};

describe('evaluate', () => {
  it('tests equality on literal and wildcard paths', () => {
    expect(evaluate({ path: 'name', equals: 'demo-app-sg' }, sg)).toBe(true);
    expect(evaluate({ path: 'name', equals: 'other' }, sg)).toBe(false);
    expect(evaluate({ path: 'ingress.*.cidr_blocks.*', equals: '0.0.0.0/0' }, sg)).toBe(true);
  });

  it('compares objects structurally', () => {
    expect(evaluate({ path: 'tags', equals: { retired: null, owner: 'platform' } }, sg)).toBe(true);
  });

  it('tests membership with oneOf', () => {
    expect(evaluate({ path: 'tags.owner', oneOf: ['security', 'platform'] }, sg)).toBe(true);
    expect(evaluate({ path: 'tags.owner', oneOf: ['security'] }, sg)).toBe(false);
  });

  it('treats null as not existing', () => {
    expect(evaluate({ path: 'tags.owner', exists: true }, sg)).toBe(true);
    expect(evaluate({ path: 'tags.retired', exists: true }, sg)).toBe(false);
    expect(evaluate({ path: 'tags.retired', exists: false }, sg)).toBe(true);
    expect(evaluate({ path: 'tags.missing', exists: false }, sg)).toBe(true);
  });

  it('matches strings against a regular expression', () => {
    expect(evaluate({ path: 'name', matches: '-sg$' }, sg)).toBe(true);
    expect(evaluate({ path: 'retention', matches: '30' }, sg)).toBe(false);
  });

  it('compares numbers and ignores non-numeric values', () => {
    expect(evaluate({ path: 'retention', below: 31 }, sg)).toBe(true);
    expect(evaluate({ path: 'retention', below: 30 }, sg)).toBe(false);
    expect(evaluate({ path: 'retention', atMost: 30 }, sg)).toBe(true);
    expect(evaluate({ path: 'retention', atLeast: 31 }, sg)).toBe(false);
    expect(evaluate({ path: 'name', below: 100 }, sg)).toBe(false);
  });

  it('correlates fields within one element using some', () => {
    const openSsh: Condition = {
      path: 'ingress.*',
      some: {
        all: [
          { path: 'cidr_blocks.*', equals: '0.0.0.0/0' },
          { path: 'from_port', atMost: 22 },
          { path: 'to_port', atLeast: 22 },
        ],
      },
    };
    // 0.0.0.0/0 is on the https rule and port 22 on the private ssh rule: not the same element.
    expect(evaluate(openSsh, sg)).toBe(false);
    const wideOpen = {
      ingress: [{ protocol: 'tcp', from_port: 0, to_port: 65535, cidr_blocks: ['0.0.0.0/0'] }],
    };
    expect(evaluate(openSsh, wideOpen)).toBe(true);
  });

  it('combines conditions with all, any and not', () => {
    const named: Condition = { path: 'name', equals: 'demo-app-sg' };
    const owned: Condition = { path: 'tags.owner', equals: 'security' };
    expect(evaluate({ all: [named, owned] }, sg)).toBe(false);
    expect(evaluate({ any: [named, owned] }, sg)).toBe(true);
    expect(evaluate({ not: owned }, sg)).toBe(true);
    expect(evaluate({ all: [] }, sg)).toBe(true);
    expect(evaluate({ any: [] }, sg)).toBe(false);
  });

  it('evaluates against a missing document', () => {
    expect(evaluate({ path: 'name', equals: 'x' }, undefined)).toBe(false);
    expect(evaluate({ path: 'name', exists: false }, undefined)).toBe(true);
  });
});

describe('conditionPaths', () => {
  it('lists every inspected field, with nested some paths made absolute', () => {
    const condition: Condition = {
      any: [
        { path: 'acl', equals: 'public-read' },
        {
          path: 'ingress.*',
          some: {
            all: [{ path: 'from_port', atMost: 22 }, { not: { path: 'to_port', below: 22 } }],
          },
        },
      ],
    };
    expect(conditionPaths(condition)).toEqual(['acl', 'ingress.*.from_port', 'ingress.*.to_port']);
  });
});
