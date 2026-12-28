import React, { useState } from 'react';
import { Icon } from '../Icon';
import { ExpressiveSwitch, M3Button, SegmentedList, SegmentedListItem } from '../M3Primitives';
import { triggerHaptic } from '../../utils/haptics';

interface AuracastSheetProps {
  open: boolean;
  onClose: () => void;
  trackTitle: string;
  auracastOn: boolean;
  onToggleAuracast: (next: boolean) => void;
}

export const AuracastSheet: React.FC<AuracastSheetProps> = ({
  open,
  onClose,
  trackTitle,
  auracastOn,
  onToggleAuracast,
}) => {
  const [requirePin, setRequirePin] = useState(true);
  const [code, setCode] = useState('A17-482');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const regenerate = () => {
    triggerHaptic('segmentTick');
    const digits = String(Math.floor(100 + Math.random() * 900));
    setCode(`A17-${digits}`);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      triggerHaptic('confirm');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Compartir audio Auracast"
    >
      <button
        type="button"
        aria-label="Cerrar Auracast"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
        style={{ backgroundColor: 'color-mix(in srgb, var(--md-sys-color-scrim) 42%, transparent)' }}
      />
      <div
        className="a17-shade-blur a17-shade-enter relative z-10 w-full max-w-[440px] rounded-[36px] p-6 space-y-5 shadow-2xl"
        style={{ border: '1px solid var(--a17-hairline)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: auracastOn
                  ? 'var(--md-sys-color-primary)'
                  : 'var(--md-sys-color-primary-container)',
                color: auracastOn
                  ? 'var(--md-sys-color-on-primary)'
                  : 'var(--md-sys-color-on-primary-container)',
              }}
            >
              <Icon name="podcasts" size={24} filled />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-bold truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                Compartir audio (Auracast)
              </h2>
              <p className="text-xs truncate" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                {auracastOn ? `Transmitiendo «${trackTitle}»` : 'Difusión Bluetooth LE · Android 17'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <SegmentedList>
          <SegmentedListItem index={0} total={2}>
            <ExpressiveSwitch
              checked={auracastOn}
              onChange={onToggleAuracast}
              label="Emisión Auracast"
              description="Permite que auriculares cercanos se unan al audio"
            />
          </SegmentedListItem>
          <SegmentedListItem index={1} total={2}>
            <ExpressiveSwitch
              checked={requirePin}
              onChange={setRequirePin}
              label="Proteger con clave temporal"
              description="Solo quienes tengan el código pueden escuchar"
            />
          </SegmentedListItem>
        </SegmentedList>

        {requirePin && (
          <div
            className="rounded-[24px] p-4 flex items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
          >
            <div>
              <div className="text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Código de emisión
              </div>
              <div
                className="font-mono text-lg font-bold tabular-nums"
                style={{ color: 'var(--md-sys-color-on-surface)' }}
              >
                {code}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <M3Button size="xs" variant="outlined" icon="refresh" label="Nuevo" onClick={regenerate} />
              <M3Button
                size="xs"
                variant="tonal"
                icon={copied ? 'check' : 'content_copy'}
                label={copied ? 'Copiado' : 'Copiar'}
                onClick={() => void copyCode()}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
