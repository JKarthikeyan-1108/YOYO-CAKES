import { useState } from 'react';
import {
  MapPin,
  Store,
  Crosshair,
  ExternalLink,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { SHOP_LOCATION, MAP_LINK, SHOP_ADDRESS, SHOP_NAME } from '@/config/addresses';
import { calculateHaversineDistanceKm } from '@/services/deliveryService';

interface ShopLocationCardProps {
  compact?: boolean;
  className?: string;
}

type DistanceCheckStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

export default function ShopLocationCard({ compact = false, className = '' }: ShopLocationCardProps) {
  const [status, setStatus] = useState<DistanceCheckStatus>('idle');
  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Location permission is requested strictly when the customer taps this button.
  const handleCheckDistance = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      setErrorMsg(
        'Location services are unavailable in your browser. You can still view the shop map and use "Get directions".'
      );
      return;
    }

    setStatus('requesting');
    setErrorMsg('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const km = Number(
          calculateHaversineDistanceKm(
            SHOP_LOCATION.lat,
            SHOP_LOCATION.lng,
            latitude,
            longitude
          ).toFixed(2)
        );
        setCustomerCoords({ lat: latitude, lng: longitude });
        setDistanceKm(km);
        setStatus('granted');
      },
      (err) => {
        const isDenied = err?.code === 1 || /denied|permission/i.test(err?.message || '');
        setStatus(isDenied ? 'denied' : 'unavailable');
        setErrorMsg(
          isDenied
            ? 'Location permission was refused. You can still view the shop map marker and open "Get directions".'
            : 'Unable to detect your current location. You can still view the shop map marker and open "Get directions".'
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  // Normalized marker placement when showing customer position relative to SHOP_LOCATION
  const customerPlotPos = customerCoords
    ? (() => {
        const dLat = customerCoords.lat - SHOP_LOCATION.lat;
        const dLng = customerCoords.lng - SHOP_LOCATION.lng;
        const maxSpan = Math.max(Math.abs(dLat), Math.abs(dLng), 0.01);
        const xPct = Math.min(82, Math.max(18, 50 + (dLng / maxSpan) * 28));
        const yPct = Math.min(80, Math.max(20, 50 - (dLat / maxSpan) * 26));
        return { xPct, yPct };
      })()
    : null;

  return (
    <div
      className={`rounded-2xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] overflow-hidden shadow-xs ${className}`}
    >
      {/* Header */}
      <div className="p-4 sm:p-5 bg-[var(--color-brand-surface-elevated)] border-b border-[var(--color-brand-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--color-brand-primary-dark)] text-white flex items-center justify-center flex-shrink-0">
            <Store size={18} aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-heading text-sm sm:text-base font-bold text-[var(--color-brand-chocolate)]">
              {SHOP_NAME} Shop Map &amp; Directions
            </h3>
            <p className="text-[11px] text-[var(--color-brand-muted)]">
              {SHOP_ADDRESS}
            </p>
          </div>
        </div>

        <span className="font-mono text-[11px] px-2.5 py-1 rounded-lg bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] text-[var(--color-brand-chocolate)] self-start sm:self-auto">
          {SHOP_LOCATION.lat.toFixed(7)}, {SHOP_LOCATION.lng.toFixed(7)}
        </span>
      </div>

      {/* Interactive Shop Map Viewport (always visible regardless of permission status) */}
      <div
        role="region"
        aria-label="YOYO CAKES shop location map"
        data-testid="shop-location-map"
        className={`relative w-full overflow-hidden bg-[var(--color-brand-cream)] border-b border-[var(--color-brand-border)] ${
          compact ? 'h-48' : 'h-60 sm:h-64'
        }`}
      >
        {/* Coordinate grid background */}
        <div
          className="absolute inset-0 opacity-30 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(var(--color-brand-chocolate) 1px, transparent 1px), linear-gradient(to right, rgba(120,65,30,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(120,65,30,0.08) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        {/* Straight-line SVG overlay when customer distance is available */}
        {customerPlotPos && (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              x1="50"
              y1="50"
              x2={customerPlotPos.xPct}
              y2={customerPlotPos.yPct}
              stroke="currentColor"
              strokeWidth="0.9"
              strokeDasharray="2.5 2"
              className="text-[var(--color-brand-primary-dark)]"
            />
          </svg>
        )}

        {/* Shop Marker at SHOP_LOCATION */}
        <div
          data-testid="shop-map-marker"
          data-lat={SHOP_LOCATION.lat}
          data-lng={SHOP_LOCATION.lng}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center"
        >
          <div className="px-3 py-1.5 rounded-full bg-[var(--color-brand-primary-dark)] text-white text-xs font-extrabold shadow-lg border border-white/40 flex items-center gap-1.5 whitespace-nowrap">
            <MapPin size={13} className="text-amber-300" aria-hidden="true" />
            <span>YOYO CAKES Shop</span>
          </div>
          <div className="w-3 h-3 bg-[var(--color-brand-primary-dark)] rotate-45 -mt-1.5" />
          <span className="mt-1 px-2 py-0.5 rounded-full bg-[var(--color-brand-surface)]/95 border border-[var(--color-brand-border)] text-[10px] font-mono font-semibold text-[var(--color-brand-chocolate)] shadow-xs whitespace-nowrap">
            {SHOP_LOCATION.lat.toFixed(4)}° N, {SHOP_LOCATION.lng.toFixed(4)}° E
          </span>
        </div>

        {/* Customer Location Marker (shown only after permission grant) */}
        {customerPlotPos && customerCoords && (
          <div
            data-testid="customer-map-marker"
            style={{ left: `${customerPlotPos.xPct}%`, top: `${customerPlotPos.yPct}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center"
          >
            <div className="px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[11px] font-bold shadow-md border border-white/40 whitespace-nowrap">
              You ({distanceKm} km)
            </div>
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-500/30 mt-1" />
          </div>
        )}
      </div>

      {/* Controls, Distance Readout & Refusal Fallback */}
      <div className="p-4 sm:p-5 space-y-3">
        {status === 'granted' && distanceKm !== null && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5"
          >
            <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-xs text-[var(--color-brand-chocolate)]">
              <p className="font-bold">
                {distanceKm} km <span className="font-semibold text-[var(--color-brand-muted)]">(straight-line distance from YOYO CAKES Shop)</span>
              </p>
              {customerCoords && (
                <p className="text-[11px] text-[var(--color-brand-muted)] font-mono mt-0.5">
                  Your coordinates: {customerCoords.lat.toFixed(5)}, {customerCoords.lng.toFixed(5)}
                </p>
              )}
            </div>
          </div>
        )}

        {(status === 'denied' || status === 'unavailable') && errorMsg && (
          <div
            role="status"
            className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5"
          >
            <AlertCircle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-[var(--color-brand-chocolate)]">{errorMsg}</p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCheckDistance}
            disabled={status === 'requesting'}
            className="px-4 py-2.5 rounded-xl bg-[var(--color-brand-surface-elevated)] hover:bg-[var(--color-brand-cream-dark)] border border-[var(--color-brand-border)] text-xs font-bold text-[var(--color-brand-chocolate)] inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {status === 'requesting' ? (
              <>
                <Loader2 size={14} className="animate-spin text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
                <span>Checking location...</span>
              </>
            ) : (
              <>
                <Crosshair size={14} className="text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
                <span>{distanceKm !== null ? 'Refresh Distance' : 'Check My Distance'}</span>
              </>
            )}
          </button>

          <a
            href={MAP_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-[var(--color-brand-primary-dark)] hover:bg-[var(--color-brand-chocolate)] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors shadow-xs"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Get directions</span>
          </a>
        </div>
      </div>
    </div>
  );
}
