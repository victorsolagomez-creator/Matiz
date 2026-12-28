import React from 'react';
import { Icon } from './Icon';
import { ShapeGraphic } from './M3Primitives';
import type { AppSeason } from '../theme/seasonalTheme';

interface FlakeSpec {
  left: string;
  size: number;
  dur: string;
  delay: string;
  opacity: number;
  spin: boolean;
}

// Fixed, small GPU-composited count (10) so 60/120/144 Hz stays silky smooth on mobile
const SNOWFLAKES: FlakeSpec[] = [
  { left: '5%', size: 14, dur: '16s', delay: '-2s', opacity: 0.42, spin: true },
  { left: '15%', size: 10, dur: '21s', delay: '-11s', opacity: 0.28, spin: false },
  { left: '26%', size: 16, dur: '18s', delay: '-6s', opacity: 0.36, spin: true },
  { left: '38%', size: 11, dur: '23s', delay: '-15s', opacity: 0.26, spin: false },
  { left: '49%', size: 13, dur: '17s', delay: '-4s', opacity: 0.32, spin: true },
  { left: '61%', size: 10, dur: '20s', delay: '-13s', opacity: 0.24, spin: false },
  { left: '72%', size: 15, dur: '19s', delay: '-8s', opacity: 0.38, spin: true },
  { left: '83%', size: 12, dur: '22s', delay: '-17s', opacity: 0.3, spin: false },
  { left: '91%', size: 16, dur: '17s', delay: '-3s', opacity: 0.4, spin: true },
  { left: '96%', size: 9, dur: '24s', delay: '-9s', opacity: 0.24, spin: false },
];

const NEWYEAR_SPARKS = [
  { left: '8%', size: 15, dur: '15s', delay: '-2s', opacity: 0.34, icon: 'auto_awesome' },
  { left: '20%', size: 18, dur: '18s', delay: '-9s', opacity: 0.24, shape: 'burst' },
  { left: '34%', size: 13, dur: '14s', delay: '-5s', opacity: 0.32, icon: 'auto_awesome' },
  { left: '48%', size: 16, dur: '19s', delay: '-12s', opacity: 0.22, shape: 'soft_boom' },
  { left: '62%', size: 14, dur: '16s', delay: '-4s', opacity: 0.3, icon: 'auto_awesome' },
  { left: '76%', size: 19, dur: '17s', delay: '-11s', opacity: 0.24, shape: 'burst' },
  { left: '89%', size: 15, dur: '15s', delay: '-7s', opacity: 0.34, icon: 'auto_awesome' },
];

const HALLOWEEN_FLOATERS = [
  { left: '7%', size: 22, dur: '14s', delay: '-2s', opacity: 0.22, shape: 'ghostish' },
  { left: '21%', size: 14, dur: '18s', delay: '-10s', opacity: 0.28, icon: 'auto_awesome' },
  { left: '37%', size: 18, dur: '16s', delay: '-6s', opacity: 0.2, shape: 'ghostish' },
  { left: '54%', size: 13, dur: '20s', delay: '-13s', opacity: 0.26, icon: 'auto_awesome' },
  { left: '69%', size: 20, dur: '15s', delay: '-4s', opacity: 0.22, shape: 'ghostish' },
  { left: '82%', size: 15, dur: '19s', delay: '-11s', opacity: 0.28, icon: 'auto_awesome' },
  { left: '92%', size: 18, dur: '17s', delay: '-8s', opacity: 0.2, shape: 'ghostish' },
];

const VALENTINE_FLOATERS = [
  { left: '7%', size: 18, dur: '15s', delay: '-2s', opacity: 0.28, shape: 'heart' },
  { left: '19%', size: 15, dur: '19s', delay: '-9s', opacity: 0.3, icon: 'favorite' },
  { left: '34%', size: 16, dur: '16s', delay: '-5s', opacity: 0.22, shape: 'flower' },
  { left: '49%', size: 14, dur: '20s', delay: '-13s', opacity: 0.28, icon: 'favorite' },
  { left: '64%', size: 19, dur: '17s', delay: '-4s', opacity: 0.25, shape: 'heart' },
  { left: '79%', size: 15, dur: '18s', delay: '-11s', opacity: 0.28, icon: 'auto_awesome' },
  { left: '91%', size: 17, dur: '16s', delay: '-7s', opacity: 0.26, shape: 'heart' },
];

const WORLDCUP_FLOATERS = [
  { left: '8%', size: 17, dur: '15s', delay: '-2s', opacity: 0.24, icon: 'sports_soccer' },
  { left: '21%', size: 16, dur: '19s', delay: '-9s', opacity: 0.22, shape: 'pentagon' },
  { left: '36%', size: 15, dur: '16s', delay: '-5s', opacity: 0.26, icon: 'star' },
  { left: '51%', size: 18, dur: '20s', delay: '-13s', opacity: 0.22, icon: 'emoji_events' },
  { left: '66%', size: 16, dur: '17s', delay: '-4s', opacity: 0.24, icon: 'sports_soccer' },
  { left: '80%', size: 15, dur: '18s', delay: '-11s', opacity: 0.24, shape: 'pentagon' },
  { left: '91%', size: 15, dur: '16s', delay: '-7s', opacity: 0.26, icon: 'star' },
];

const ELECTION_FLOATERS = [
  { left: '9%', size: 17, dur: '16s', delay: '-2s', opacity: 0.22, icon: 'how_to_vote' },
  { left: '22%', size: 16, dur: '20s', delay: '-10s', opacity: 0.2, shape: 'pentagon' },
  { left: '37%', size: 15, dur: '17s', delay: '-5s', opacity: 0.24, icon: 'verified' },
  { left: '52%', size: 17, dur: '21s', delay: '-13s', opacity: 0.2, icon: 'account_balance' },
  { left: '67%', size: 16, dur: '18s', delay: '-4s', opacity: 0.22, icon: 'how_to_vote' },
  { left: '81%', size: 15, dur: '19s', delay: '-11s', opacity: 0.22, shape: 'pentagon' },
  { left: '92%', size: 15, dur: '16s', delay: '-7s', opacity: 0.24, icon: 'verified' },
];

const ECLIPSE_FLOATERS = [
  { left: '9%', size: 16, dur: '16s', delay: '-2s', opacity: 0.26, icon: 'flare' },
  { left: '22%', size: 15, dur: '20s', delay: '-10s', opacity: 0.22, shape: 'very_sunny' },
  { left: '37%', size: 14, dur: '17s', delay: '-5s', opacity: 0.26, icon: 'nights_stay' },
  { left: '52%', size: 16, dur: '21s', delay: '-13s', opacity: 0.22, icon: 'auto_awesome' },
  { left: '67%', size: 15, dur: '18s', delay: '-4s', opacity: 0.24, shape: 'sunny' },
  { left: '81%', size: 14, dur: '19s', delay: '-11s', opacity: 0.26, icon: 'flare' },
  { left: '92%', size: 15, dur: '16s', delay: '-7s', opacity: 0.24, icon: 'star' },
];

const BIRTHDAY_FLOATERS = [
  { left: '8%', size: 16, dur: '15s', delay: '-2s', opacity: 0.26, icon: 'cake' },
  { left: '21%', size: 16, dur: '19s', delay: '-9s', opacity: 0.22, shape: 'burst' },
  { left: '35%', size: 15, dur: '16s', delay: '-5s', opacity: 0.26, icon: 'celebration' },
  { left: '50%', size: 16, dur: '20s', delay: '-13s', opacity: 0.22, shape: 'soft_boom' },
  { left: '65%', size: 15, dur: '17s', delay: '-4s', opacity: 0.26, icon: 'auto_awesome' },
  { left: '79%', size: 16, dur: '18s', delay: '-11s', opacity: 0.24, icon: 'cake' },
  { left: '91%', size: 15, dur: '16s', delay: '-7s', opacity: 0.26, icon: 'star' },
];

/**
 * Pure GPU-composited seasonal ambient layer using ONLY official Google Material Symbols
 * Rounded glyphs (ac_unit, nights_stay, auto_awesome, celebration) and official M3 Expressive 35-shapes.
 * Renders nothing on 'normal' dates.
 */
export const SeasonalBackdrop: React.FC<{ season: AppSeason }> = ({ season }) => {
  if (season === 'normal') return null;

  if (season === 'christmas' || season === 'reyes') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-5 -left-5 opacity-20"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="ac_unit" size={88} />
        </span>
        <span
          className="absolute top-2 left-11 opacity-15"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="ac_unit" size={30} />
        </span>
        <span
          className="absolute -top-5 -right-5 opacity-20"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="ac_unit" size={88} />
        </span>
        <span
          className="absolute top-2 right-11 opacity-15"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="ac_unit" size={30} />
        </span>

        {SNOWFLAKES.map((flake, i) => (
          <span
            key={i}
            className={flake.spin ? 'm3e-season-fall-spin absolute -top-6' : 'm3e-season-fall absolute -top-6'}
            style={{
              left: flake.left,
              color: i % 3 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-on-surface)',
              opacity: flake.opacity,
              animationDuration: flake.dur,
              animationDelay: flake.delay,
            }}
          >
            <Icon name="ac_unit" size={flake.size} />
          </span>
        ))}
      </div>
    );
  }

  if (season === 'newyear') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-4 -left-4 opacity-22"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <ShapeGraphic shapeId="burst" size={84} fill="var(--md-sys-color-primary)" />
        </span>
        <span
          className="absolute top-2 left-12 opacity-20"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="auto_awesome" size={28} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-22"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="celebration" size={76} filled />
        </span>

        {NEWYEAR_SPARKS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'auto_awesome'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  if (season === 'valentine') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-4 -left-4 opacity-20"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <ShapeGraphic shapeId="heart" size={80} fill="var(--md-sys-color-primary)" />
        </span>
        <span
          className="absolute top-3 left-12 opacity-18"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="favorite" size={26} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-20"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <ShapeGraphic shapeId="flower" size={76} fill="var(--md-sys-color-tertiary)" />
        </span>

        {VALENTINE_FLOATERS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'favorite'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  if (season === 'worldcup') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-5 -left-5 opacity-18"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="sports_soccer" size={84} filled />
        </span>
        <span
          className="absolute top-2 left-12 opacity-18"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="star" size={26} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-18"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="emoji_events" size={76} filled />
        </span>

        {WORLDCUP_FLOATERS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'sports_soccer'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  if (season === 'elections') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-5 -left-5 opacity-18"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="how_to_vote" size={82} filled />
        </span>
        <span
          className="absolute top-2 left-12 opacity-18"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="verified" size={26} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-18"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="account_balance" size={74} filled />
        </span>

        {ELECTION_FLOATERS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'how_to_vote'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  if (season === 'eclipse') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-5 -left-5 opacity-22"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <ShapeGraphic shapeId="very_sunny" size={86} fill="var(--md-sys-color-tertiary)" />
        </span>
        <span
          className="absolute top-2 left-12 opacity-22"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="flare" size={28} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-22"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <Icon name="nights_stay" size={74} filled />
        </span>

        {ECLIPSE_FLOATERS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-tertiary)' : 'var(--md-sys-color-primary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-tertiary)' : 'var(--md-sys-color-primary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'flare'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  if (season === 'birthday') {
    return (
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <span
          className="absolute -top-4 -left-4 opacity-20"
          style={{ color: 'var(--md-sys-color-primary)' }}
        >
          <ShapeGraphic shapeId="burst" size={82} fill="var(--md-sys-color-primary)" />
        </span>
        <span
          className="absolute top-2 left-12 opacity-20"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="cake" size={28} filled />
        </span>
        <span
          className="absolute -top-4 -right-4 opacity-20"
          style={{ color: 'var(--md-sys-color-tertiary)' }}
        >
          <Icon name="celebration" size={76} filled />
        </span>

        {BIRTHDAY_FLOATERS.map((item, i) => (
          <span
            key={i}
            className="m3e-season-drift absolute -bottom-8"
            style={{
              left: item.left,
              color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
              opacity: item.opacity,
              animationDuration: item.dur,
              animationDelay: item.delay,
            }}
          >
            {item.shape ? (
              <ShapeGraphic
                shapeId={item.shape}
                size={item.size}
                fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
              />
            ) : (
              <Icon name={item.icon ?? 'celebration'} size={item.size} filled />
            )}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
      aria-hidden="true"
    >
      <span
        className="absolute -top-3 -left-3 opacity-20"
        style={{ color: 'var(--md-sys-color-tertiary)' }}
      >
        <ShapeGraphic shapeId="ghostish" size={76} fill="var(--md-sys-color-tertiary)" />
      </span>
      <span
        className="absolute -top-3 -right-3 opacity-20"
        style={{ color: 'var(--md-sys-color-primary)' }}
      >
        <Icon name="nights_stay" size={72} filled />
      </span>

      {HALLOWEEN_FLOATERS.map((item, i) => (
        <span
          key={i}
          className="m3e-season-drift absolute -bottom-8"
          style={{
            left: item.left,
            color: i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)',
            opacity: item.opacity,
            animationDuration: item.dur,
            animationDelay: item.delay,
          }}
        >
          {item.shape ? (
            <ShapeGraphic
              shapeId={item.shape}
              size={item.size}
              fill={i % 2 === 0 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-tertiary)'}
            />
          ) : (
            <Icon name={item.icon ?? 'auto_awesome'} size={item.size} filled />
          )}
        </span>
      ))}
    </div>
  );
};
