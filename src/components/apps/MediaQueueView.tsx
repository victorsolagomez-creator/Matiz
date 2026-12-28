import React, { useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import {
  M3Button,
  M3LoadingIndicator,
  SegmentedList,
  SegmentedListItem,
} from '../M3Primitives';
import { triggerHaptic } from '../../utils/haptics';
import { DOLBY_ACCEPT_TYPES } from '../../utils/dolbyAudio';
import type { MediaTrack } from '../../data/appData';
import type { AppSeason } from '../../theme/seasonalTheme';

interface MediaQueueViewProps {
  season?: AppSeason;
  tracks: MediaTrack[];
  trackIndex: number;
  isPlaying: boolean;
  likedIds: string[];
  onToggleLike: (id: string) => void;
  onSelectTrack: (idx: number) => void;
  onMoveTrack: (fromIdx: number, dir: -1 | 1) => void;
  onRemoveTrack: (id: string) => void;
  onAddLocalFiles: (files: FileList) => void;
}

type QueueFilter = 'todas' | 'favoritas' | 'locales';

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

export const MediaQueueView: React.FC<MediaQueueViewProps> = ({
  season = 'normal',
  tracks,
  trackIndex,
  isPlaying,
  likedIds,
  onToggleLike,
  onSelectTrack,
  onMoveTrack,
  onRemoveTrack,
  onAddLocalFiles,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QueueFilter>('todas');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks
      .map((tr, originalIndex) => ({ tr, originalIndex }))
      .filter(({ tr }) => {
        if (filter === 'favoritas' && !likedIds.includes(tr.id)) return false;
        if (filter === 'locales' && !tr.isLocal) return false;
        if (!q) return true;
        return (
          tr.title.toLowerCase().includes(q) ||
          tr.artist.toLowerCase().includes(q) ||
          tr.album.toLowerCase().includes(q)
        );
      });
  }, [tracks, query, filter, likedIds]);

  return (
    <div className="max-w-[780px] mx-auto space-y-5 py-2">
      {/* Search Bar + Add Local Audio */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div
          className="flex-1 h-12 px-4 rounded-full flex items-center gap-2.5"
          style={{
            backgroundColor: 'var(--md-sys-color-surface-container-highest)',
            border: '1px solid var(--a17-hairline)',
          }}
        >
          <Icon name="search" size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar canciones, artistas o álbumes…"
            aria-label="Buscar en la cola de reproducción"
            className="flex-1 bg-transparent text-sm focus:outline-none min-w-0"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept={DOLBY_ACCEPT_TYPES}
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              triggerHaptic('confirm');
              onAddLocalFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <M3Button
          size="s"
          variant="tonal"
          icon="library_add"
          label="Añadir audio"
          onClick={() => {
            triggerHaptic('virtualKey');
            fileInputRef.current?.click();
          }}
        />
      </div>

      {/* Expressive Filter Chips */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar biblioteca">
        {(
          [
            { id: 'todas', label: `Todas (${tracks.length})` },
            { id: 'favoritas', label: `Favoritas (${likedIds.filter((id) => tracks.some((t) => t.id === id)).length})` },
            { id: 'locales', label: `Locales (${tracks.filter((t) => t.isLocal).length})` },
          ] as const
        ).map((chip) => {
          const active = filter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (!active) {
                  triggerHaptic('segmentTick');
                  setFilter(chip.id);
                }
              }}
              className="m3e-spring-fast h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer active:scale-95 tabular-nums"
              style={{
                borderRadius: active ? '999px' : '12px',
                backgroundColor: active
                  ? 'var(--md-sys-color-secondary-container)'
                  : 'transparent',
                color: active
                  ? 'var(--md-sys-color-on-secondary-container)'
                  : 'var(--md-sys-color-on-surface)',
                border: active
                  ? '1px solid transparent'
                  : '1px solid var(--md-sys-color-outline-variant)',
              }}
            >
              {active && <Icon name="check" size={15} weight={700} />}
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {/* Segmented Queue List */}
      {visibleTracks.length === 0 ? (
        <div
          className="rounded-[28px] p-10 text-center space-y-2"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container-low)' }}
        >
          <Icon name="queue_music" size={34} style={{ color: 'var(--md-sys-color-on-surface-variant)' }} />
          <p className="text-sm font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
            No hay pistas en este filtro
          </p>
          <p className="text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
            {filter === 'locales'
              ? 'Pulsa «Añadir audio» para cargar tus propios archivos MP3, WAV o FLAC.'
              : 'Prueba con otra búsqueda o marca canciones como favoritas.'}
          </p>
        </div>
      ) : (
        <SegmentedList>
          {visibleTracks.map(({ tr, originalIndex }, idx) => {
            const active = originalIndex === trackIndex;
            const liked = likedIds.includes(tr.id);
            const canReorder = filter === 'todas' && !query.trim();
            return (
              <SegmentedListItem
                key={tr.id}
                index={idx}
                total={visibleTracks.length}
                selected={active}
                className="flex items-center gap-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('virtualKey');
                    onSelectTrack(originalIndex);
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="relative w-12 h-12 rounded-[16px] overflow-hidden shrink-0">
                    <img
                      src={tr.cover}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {active && isPlaying && (
                      <div
                        className="absolute inset-0 flex items-center justify-center"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--md-sys-color-primary-container) 78%, transparent)',
                        }}
                      >
                        <M3LoadingIndicator size={28} contained season={season} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate flex items-center gap-1.5">
                      <span className="truncate">{tr.title}</span>
                      {tr.isLocal && (
                        <Icon name="audio_file" size={14} style={{ color: 'var(--md-sys-color-primary)' }} />
                      )}
                    </div>
                    <div className="text-xs opacity-75 truncate">
                      {tr.artist} · {tr.album}
                    </div>
                  </div>
                </button>

                <span className="text-xs font-mono tabular-nums opacity-70 hidden sm:inline shrink-0">
                  {fmt(tr.durationSec)}
                </span>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label={liked ? `Quitar ${tr.title} de favoritas` : `Añadir ${tr.title} a favoritas`}
                    onClick={() => onToggleLike(tr.id)}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer"
                    style={{ color: liked ? 'var(--md-sys-color-primary)' : 'inherit', opacity: liked ? 1 : 0.65 }}
                  >
                    <Icon name="favorite" size={18} filled={liked} />
                  </button>

                  {canReorder && (
                    <>
                      <button
                        type="button"
                        disabled={originalIndex === 0}
                        aria-label={`Subir ${tr.title}`}
                        onClick={() => onMoveTrack(originalIndex, -1)}
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-25"
                      >
                        <Icon name="arrow_upward" size={16} />
                      </button>
                      <button
                        type="button"
                        disabled={originalIndex === tracks.length - 1}
                        aria-label={`Bajar ${tr.title}`}
                        onClick={() => onMoveTrack(originalIndex, 1)}
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-25"
                      >
                        <Icon name="arrow_downward" size={16} />
                      </button>
                    </>
                  )}

                  {tr.isLocal && (
                    <button
                      type="button"
                      aria-label={`Eliminar ${tr.title}`}
                      onClick={() => {
                        triggerHaptic('toggleOff');
                        onRemoveTrack(tr.id);
                      }}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer opacity-70 hover:opacity-100"
                    >
                      <Icon name="delete" size={17} />
                    </button>
                  )}
                </div>
              </SegmentedListItem>
            );
          })}
        </SegmentedList>
      )}
    </div>
  );
};
