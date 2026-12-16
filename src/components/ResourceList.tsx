import type { KeyboardEvent } from 'react';
import type { AnalyzedItem } from '../lib/analysis';
import { pluralize } from '../lib/format';
import { resourceTypeLabel } from '../lib/vocabulary';
import { KindBadge, SeverityBadge } from './Badges';
import { CheckIcon } from './Icons';
import { focusOption, optionId } from './optionFocus';

interface ResourceListProps {
  items: readonly AnalyzedItem[];
  /** The selected address, if it is in `items`. */
  selected: string | null;
  isReviewed: (address: string) => boolean;
  onSelect: (address: string) => void;
  onActivate: (address: string) => void;
  labelledBy: string;
}

function changeSummary(item: AnalyzedItem): string {
  if (item.kind === 'added') return 'Live only';
  if (item.kind === 'removed') return 'Missing live';
  if (item.kind === 'unchanged') return 'Matches code';
  return pluralize(item.changes.length, 'field change');
}

/**
 * A single-select listbox. Arrow keys, Home and End move the selection (focus follows it);
 * Enter, Space or a click opens the details.
 */
export function ResourceList({
  items,
  selected,
  isReviewed,
  onSelect,
  onActivate,
  labelledBy,
}: ResourceListProps) {
  const tabbable = selected ?? items[0]?.address;

  const moveTo = (index: number) => {
    const target = items[Math.max(0, Math.min(items.length - 1, index))];
    if (!target) return;
    onSelect(target.address);
    focusOption(target.address);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number, address: string) => {
    const moves: Partial<Record<string, number>> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: items.length - 1,
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      moveTo(target);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onActivate(address);
    }
  };

  return (
    <div role="listbox" aria-labelledby={labelledBy} className="resource-list">
      {items.map((item, index) => {
        const reviewed = isReviewed(item.address);
        const finding = item.review?.findings[0];
        return (
          <div
            key={item.address}
            id={optionId(item.address)}
            role="option"
            aria-selected={item.address === selected}
            tabIndex={item.address === tabbable ? 0 : -1}
            className="resource"
            data-severity={item.review?.severity ?? 'none'}
            data-reviewed={reviewed}
            onClick={() => {
              onActivate(item.address);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, index, item.address);
            }}
          >
            {/* Explicit spaces keep the option's accessible name readable word by word. */}
            <span className="resource__name">{item.id}</span>{' '}
            <span className="resource__meta">
              {resourceTypeLabel(item.type)}{' '}
              <span className="resource__dot" aria-hidden="true">
                ·
              </span>{' '}
              {changeSummary(item)}
            </span>{' '}
            <span className="resource__badges">
              {item.review && <SeverityBadge severity={item.review.severity} />}{' '}
              <KindBadge kind={item.kind} />
            </span>{' '}
            {finding && <span className="resource__finding">{finding.title}</span>}{' '}
            {reviewed && (
              <span className="resource__reviewed">
                <CheckIcon />
                Reviewed
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
