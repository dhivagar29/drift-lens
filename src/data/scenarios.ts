import { parseScenario, type Scenario } from '../lib/snapshot';
import cleanBaseline from './scenarios/clean-baseline.json';
import consoleHotfixSprawl from './scenarios/console-hotfix-sprawl.json';
import decommissionGoneWrong from './scenarios/decommission-gone-wrong.json';
import publicBucketIncident from './scenarios/public-bucket-incident.json';

/**
 * The bundled synthetic scenarios, validated at load time. The first one is the default.
 * Every resource, account id, IP address and domain in them is invented.
 */
export const SCENARIOS: readonly Scenario[] = [
  parseScenario(consoleHotfixSprawl, 'console-hotfix-sprawl.json'),
  parseScenario(publicBucketIncident, 'public-bucket-incident.json'),
  parseScenario(decommissionGoneWrong, 'decommission-gone-wrong.json'),
  parseScenario(cleanBaseline, 'clean-baseline.json'),
];

export const SCENARIO_IDS: readonly string[] = SCENARIOS.map((scenario) => scenario.id);

export function getScenario(id: string): Scenario {
  const scenario = SCENARIOS.find((candidate) => candidate.id === id) ?? SCENARIOS[0];
  if (!scenario) throw new Error('No scenarios are bundled.');
  return scenario;
}
