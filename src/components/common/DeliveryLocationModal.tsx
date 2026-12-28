import { useState, useEffect, useRef } from 'react';
import { MapPin, Navigation, X, Check, Sparkles, Clock, AlertCircle, Loader2, ExternalLink, Store } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLocationStore, POPULAR_DELIVERY_HUBS } from '@/stores/locationStore';
import { SHOP_LOCATION, MAP_LINK, SHOP_NAME, SHOP_ADDRESS, SHOP_PINCODE } from '@/config/addresses';
import { calculateHaversineDistanceKm } from '@/services/deliveryService';

export default function DeliveryLocationModal() {
  const {
    currentLocation,
    isModalOpen,
    closeModal,
    setLocation,
    setPincode,
    detectCurrentGpsLocation,
    detecting,
  } = useLocationStore();

  const [pincodeInput, setPincodeInput] = useState(currentLocation.pincode);
  const [errorMsg, setErrorMsg] = useState('');
  const [gpsError, setGpsError] = useState('');
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Focus close button when modal opens
  useEffect(() => {
    if (!isModalOpen) return;
    const timer = setTimeout(() => {
      setPincodeInput(currentLocation.pincode);
      setErrorMsg('');
      setGpsError('');
      closeButtonRef.current?.focus();
    }, 20);

    return () => clearTimeout(timer);
  }, [isModalOpen, currentLocation.pincode]);

  // Escape key to close
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isModalOpen) closeModal();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isModalOpen, closeModal]);

  if (!isModalOpen) return null;

  const handleApplyPincode = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const res = setPincode(pincodeInput);
    if (res.valid) {
      toast.success(res.message);
      closeModal();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleGpsDetect = async () => {
    setGpsError('');
    setErrorMsg('');

    // Check if geolocation API is available (permission requested only upon button tap)
    if (!navigator.geolocation) {
      setGpsError('Your browser does not support location detection. You can still view the shop map and get directions below.');
      return;
    }

    try {
      const detected = await detectCurrentGpsLocation();
      const distLabel =
        typeof detected.distanceFromShopKm === 'number'
          ? ` (${detected.distanceFromShopKm} km straight-line distance)`
          : '';
      toast.success(`📍 Location detected${distLabel}`);
    } catch (err: any) {
      const msg = err?.message || '';
      if (/denied|permission/i.test(msg)) {
        setGpsError('Location access was declined. You can still use the shop map marker and "Get directions" below.');
      } else if (/timeout/i.test(msg)) {
        setGpsError('Location detection timed out. You can still use the shop map marker and "Get directions" below.');
      } else if (/unavailable/i.test(msg)) {
        setGpsError('Location information is unavailable. You can still use the shop map marker and "Get directions" below.');
      } else {
        setGpsError('Could not detect your location. You can still use the shop map marker and "Get directions" below.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-modal-title"
        className="bg-[var(--color-brand-surface)] text-[var(--color-brand-chocolate)] rounded-t-3xl sm:rounded-3xl w-full sm:max-w-lg shadow-2xl border-0 sm:border border-[var(--color-brand-border)] overflow-hidden max-h-[90vh] sm:max-h-[85vh] flex flex-col transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="w-12 h-1.5 bg-[var(--color-brand-border)] rounded-full mx-auto my-2 sm:hidden flex-shrink-0" />

        {/* Header */}
        <div className="p-4 sm:p-5 bg-[var(--color-brand-surface-elevated)] border-b border-[var(--color-brand-border)] flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--color-brand-surface)] text-[var(--color-brand-primary-dark)] border border-[var(--color-brand-border)] flex items-center justify-center flex-shrink-0">
              <MapPin size={20} className="text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="location-modal-title" className="font-heading font-black text-base sm:text-lg text-[var(--color-brand-chocolate)] leading-tight">
                Choose Delivery Location
              </h2>
              <p className="text-xs text-[var(--color-brand-muted)] mt-0.5">
                Select your area for delivery estimates
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            onClick={closeModal}
            className="w-10 h-10 rounded-full bg-[var(--color-brand-surface)] hover:bg-[var(--color-brand-surface-elevated)] text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] border border-[var(--color-brand-border)] flex items-center justify-center transition-colors flex-shrink-0 cursor-pointer"
            aria-label="Close location picker"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-5 space-y-4">
          {/* Current Location Badge */}
          <div className="p-3.5 rounded-2xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" aria-hidden="true" />
              <div>
                <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">
                  Currently Delivering To
                </span>
                <span className="font-extrabold text-sm text-[var(--color-brand-chocolate)] block">
                  {currentLocation.area}, {currentLocation.city} – {currentLocation.pincode}
                </span>
                <span className="text-[11px] text-[var(--color-brand-muted)] flex items-center gap-1 mt-0.5">
                  <Clock size={11} className="text-emerald-600" aria-hidden="true" />
                  Est. <span className="font-bold text-emerald-600 ml-0.5">{currentLocation.estimatedTime}</span>
                  {typeof currentLocation.latitude === 'number' &&
                    typeof currentLocation.longitude === 'number' &&
                    (currentLocation.latitude !== SHOP_LOCATION.lat || currentLocation.longitude !== SHOP_LOCATION.lng) && (
                      <span className="ml-1 font-medium">
                        •{' '}
                        {Number(
                          calculateHaversineDistanceKm(
                            SHOP_LOCATION.lat,
                            SHOP_LOCATION.lng,
                            currentLocation.latitude,
                            currentLocation.longitude
                          ).toFixed(2)
                        )}{' '}
                        km straight-line distance
                      </span>
                    )}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full flex-shrink-0">
              Active
            </span>
          </div>

          {/* GPS Detection */}
          <div>
            <button
              type="button"
              onClick={handleGpsDetect}
              disabled={detecting}
              className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-[var(--color-brand-primary)] bg-[var(--color-brand-surface-elevated)] hover:bg-[var(--color-brand-surface)] active:scale-[0.99] text-[var(--color-brand-chocolate)] font-bold text-sm flex items-center justify-center gap-2.5 transition-all disabled:opacity-60 disabled:cursor-wait cursor-pointer"
              aria-busy={detecting}
            >
              {detecting ? (
                <Loader2 size={18} className="animate-spin text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
              ) : (
                <Navigation size={18} className="text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
              )}
              <span>
                {detecting ? 'Detecting your location…' : 'Use My Current Location'}
              </span>
            </button>

            {gpsError && (
              <div
                role="alert"
                className="mt-2 flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20"
              >
                <AlertCircle size={15} className="text-red-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs text-red-600 font-medium">{gpsError}</p>
              </div>
            )}
          </div>

          {/* Manual PIN Input */}
          <form onSubmit={handleApplyPincode} className="space-y-2">
            <label htmlFor="pincode-input" className="text-xs font-bold text-[var(--color-brand-chocolate)] block">
              Or enter your 6-digit PIN code
            </label>
            <div className="flex gap-2">
              <input
                id="pincode-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                value={pincodeInput}
                onChange={(e) => {
                  setErrorMsg('');
                  setPincodeInput(e.target.value.replace(/\D/g, ''));
                }}
                placeholder={`e.g. ${SHOP_PINCODE}`}
                className="flex-1 px-4 py-3 text-sm font-mono tracking-widest border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-[var(--color-brand-chocolate)] rounded-xl focus:outline-none focus:border-[var(--color-brand-primary-dark)] min-h-[44px]"
                aria-describedby={errorMsg ? 'pincode-error' : undefined}
              />
              <button
                type="submit"
                className="px-4 py-3 bg-[var(--color-brand-primary-dark)] hover:bg-[var(--color-brand-chocolate)] text-white font-extrabold text-sm rounded-xl shadow-xs transition-colors min-h-[44px] flex-shrink-0 cursor-pointer"
              >
                Check &amp; Apply
              </button>
            </div>
            {errorMsg && (
              <p id="pincode-error" role="alert" className="text-xs text-red-500 flex items-center gap-1 font-medium">
                <AlertCircle size={13} aria-hidden="true" /> {errorMsg}
              </p>
            )}
          </form>

          {/* Shop Location Map & Directions (always shown even if permission refused) */}
          <div className="p-3.5 rounded-2xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Store size={15} className="text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
                <span className="text-xs font-bold text-[var(--color-brand-chocolate)]">
                  {SHOP_NAME} Shop Pin
                </span>
              </div>
              <span className="font-mono text-[10px] text-[var(--color-brand-muted)]">
                {SHOP_LOCATION.lat.toFixed(6)}, {SHOP_LOCATION.lng.toFixed(6)}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {POPULAR_DELIVERY_HUBS.map((hub) => {
                const isSelected = hub.pincode === currentLocation.pincode;
                return (
                  <button
                    key={hub.pincode}
                    type="button"
                    onClick={() => {
                      setLocation(hub);
                      toast.success(`📍 Selected ${hub.area}`);
                      closeModal();
                    }}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--color-brand-primary-dark)] bg-[var(--color-brand-surface)] shadow-xs ring-1 ring-[var(--color-brand-primary-dark)]/20'
                        : 'border-[var(--color-brand-border)] bg-[var(--color-brand-surface)] hover:border-[var(--color-brand-primary-dark)]'
                    }`}
                    aria-pressed={isSelected}
                    aria-label={`${hub.area}, ${hub.city} – ${hub.estimatedTime}`}
                  >
                    <div className="flex items-start justify-between gap-1 mb-1">
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-[var(--color-brand-chocolate)] block leading-tight truncate">
                          {hub.area}
                        </span>
                        <span className="text-[10px] text-[var(--color-brand-muted)] block line-clamp-2 mt-0.5">
                          {SHOP_ADDRESS}
                        </span>
                        <span className="text-[10px] text-[var(--color-brand-muted)] block font-mono mt-0.5">
                          {SHOP_LOCATION.lat.toFixed(4)}° N, {SHOP_LOCATION.lng.toFixed(4)}° E
                        </span>
                      </div>
                      {isSelected && <Check size={14} className="text-[var(--color-brand-primary-dark)] flex-shrink-0" aria-hidden="true" />}
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-600 block">
                      ⚡ {hub.estimatedTime}
                    </span>
                  </button>
                );
              })}
            </div>

            <a
              href={MAP_LINK}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-xl bg-[var(--color-brand-primary-dark)] hover:bg-[var(--color-brand-chocolate)] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <ExternalLink size={13} aria-hidden="true" />
              <span>Get directions</span>
            </a>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-[var(--color-brand-surface-elevated)] border-t border-[var(--color-brand-border)] flex items-center justify-between text-xs text-[var(--color-brand-muted)] flex-shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <span className="flex items-center gap-1.5">
            <Sparkles size={13} className="text-[var(--color-brand-primary-dark)]" aria-hidden="true" />
            Freshly baked to order daily
          </span>
          <button
            onClick={closeModal}
            className="text-xs font-bold text-[var(--color-brand-chocolate)] hover:bg-[var(--color-brand-surface)] px-3 py-2 rounded-lg border border-[var(--color-brand-border)] transition-colors min-h-[44px] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
