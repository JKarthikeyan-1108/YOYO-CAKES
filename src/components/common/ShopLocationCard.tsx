import { useState } from 'react';
import {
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

      {/* Google Map of the shop (keyless embed) */}
      <div
        data-testid="shop-location-map"
        className={`w-full border-b border-[var(--color-brand-border)] ${compact ? 'h-48' : 'h-60 sm:h-72'}`}
      >
        <iframe
          data-testid="shop-map-marker"
          data-lat={SHOP_LOCATION.lat}
          data-lng={SHOP_LOCATION.lng}
          title={`${SHOP_NAME} on Google Maps`}
          src={`https://www.google.com/maps?q=${SHOP_LOCATION.lat},${SHOP_LOCATION.lng}&z=16&output=embed`}
          className="w-full h-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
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
