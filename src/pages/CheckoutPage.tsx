import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  CreditCard, 
  ArrowLeft, 
  ShieldCheck, 
  Banknote, 
  Sparkles,
  Store,
  Clock,
  MessageSquare,
  Gift,
  Check,
  Tag,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  MessageCircle,
  Phone,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ConfirmationResult } from 'firebase/auth';
import { useCartStore, getItemCakeMessages } from '@/stores/cartStore';
import { useAuthStore } from '@/stores/authStore';
import { useLanguageStore } from '@/stores/languageStore';
import { isFirebaseConfigured } from '@/firebase';
import { getTranslations, formatPayAndConfirmLabel, formatShortfallPrompt } from '@/i18n/translations';
import { CakeMessagePreviewInput } from '@/components/cart/CakeMessageEditor';
import {
  SegmentedOtpInput,
  PetalSpinner,
  VerifiedScallopedBadge,
  ProgressMorphButton,
} from '@/components/common/MicroInteractions';
import { MAP_LINK, SHOP_NAME, SHOP_ADDRESS } from '@/config/addresses';
import { formatPrice } from '@/data/products';
import { getActiveValidOffers } from '@/config/offers';
import { saveOrder, buildShopWhatsAppOrderUrl, type Order } from '@/lib/orders';
import { openRazorpayCheckout } from '@/lib/razorpay';
import {
  createVerifiedRazorpayOrderOnServer,
  recalculateOrderBeforeConfirmation,
  verifyRazorpayPaymentOnServer,
} from '@/services/orderPricingService';
import {
  normalizePhoneToE164,
  sendCheckoutPhoneOtp,
  confirmCheckoutPhoneOtp,
  clearCheckoutRecaptcha,
} from '@/services/phoneOtpService';
import { triggerHaptic } from '@/services/mobileService';

type PaymentChoice = 'razorpay' | 'cod';

const SHOP_PICKUP_INFO = {
  name: SHOP_NAME,
  address: SHOP_ADDRESS,
  phone: '+91 84288 55444',
  hours: '9:00 AM – 10:30 PM',
  badge: 'Official Bakery Shop',
};

const TIME_SLOTS = [
  { id: 'morning', label: 'Morning Batch', time: '10:00 AM – 1:00 PM', desc: 'Fresh oven bakes & morning pickup' },
  { id: 'afternoon', label: 'Afternoon Batch', time: '1:00 PM – 5:00 PM', desc: 'Afternoon treats & jar cakes' },
  { id: 'evening', label: 'Evening Celebration', time: '5:00 PM – 9:00 PM', desc: 'Prime party collection slot' },
  { id: 'night', label: 'Night Owl Pickup', time: '9:00 PM – 10:30 PM', desc: 'Late night cake collection' },
];

function generateNewOrderId(): string {
  return `YOYO-${Date.now().toString(36).toUpperCase()}`;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const {
    items,
    appliedCouponCode,
    couponNotice,
    applyCoupon,
    removeCoupon,
    revalidateAppliedCoupon,
    updateCakeMessage,
    updateCustomization,
    getSubtotal,
    getDiscount,
    getTotal,
    clearCart,
  } = useCartStore();
  const { user } = useAuthStore();
  const language = useLanguageStore((s) => s.language);
  const t = getTranslations(language);

  const [pickupDate, setPickupDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [minPickupDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [pickupSlot, setPickupSlot] = useState('evening');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('razorpay');
  const [processing, setProcessing] = useState(false);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [promoInput, setPromoInput] = useState(appliedCouponCode || '');

  const [form, setForm] = useState({
    name: user?.displayName || '',
    email: user?.email || '',
    phone: user?.phoneNumber ? user.phoneNumber.replace(/\D/g, '').slice(-10) : '',
    instructions: '',
    agreeTerms: true,
  });

  // Firebase Phone OTP Verification state
  const [otpConfirmation, setOtpConfirmation] = useState<ConfirmationResult | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpConfirming, setOtpConfirming] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpResendSeconds, setOtpResendSeconds] = useState(0);
  const [verifiedPhoneE164, setVerifiedPhoneE164] = useState<string>(() => user?.phoneNumber || '');
  const [demoPhoneConfirmed, setDemoPhoneConfirmed] = useState(false);
  const [paymentUnavailableMessage, setPaymentUnavailableMessage] = useState('');

  const normalizedInputPhone = normalizePhoneToE164(form.phone);
  const isPhoneVerified = Boolean(
    normalizedInputPhone &&
      ((verifiedPhoneE164 && verifiedPhoneE164 === normalizedInputPhone) ||
        (user?.phoneNumber && user.phoneNumber === normalizedInputPhone) ||
        (!isFirebaseConfigured && demoPhoneConfirmed))
  );

  const subtotal = getSubtotal();
  const discount = getDiscount();
  const total = getTotal();
  const couponApplied = Boolean(appliedCouponCode && discount > 0);
  const validOffers = useMemo(() => getActiveValidOffers(), []);

  useEffect(() => {
    void revalidateAppliedCoupon();
  }, [revalidateAppliedCoupon]);

  useEffect(() => {
    return () => clearCheckoutRecaptcha();
  }, []);

  useEffect(() => {
    if (otpResendSeconds <= 0 || !otpConfirmation || isPhoneVerified) return;
    const timer = window.setInterval(() => {
      setOtpResendSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpResendSeconds, otpConfirmation, isPhoneVerified]);

  // Single shop pickup location (hub selection removed)
  const activeHubObj = SHOP_PICKUP_INFO;

  const handleSendOtp = async () => {
    setOtpError('');
    if (!normalizedInputPhone) {
      const msg = 'Please enter a valid 10-digit mobile number first.';
      setOtpError(msg);
      toast.error(msg);
      return;
    }

    setOtpSending(true);
    try {
      const { confirmationResult, e164Phone } = await sendCheckoutPhoneOtp(
        form.phone,
        'checkout-recaptcha-container'
      );
      setOtpConfirmation(confirmationResult);
      setOtpCode('');
      setOtpResendSeconds(30);
      triggerHaptic('success');
      toast.success(`Firebase OTP sent to ${e164Phone}`);
    } catch (err: any) {
      const msg = err?.message || 'Unable to send OTP via Firebase. Please check the phone number and try again.';
      setOtpError(msg);
      triggerHaptic('error');
      toast.error(msg);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpConfirmation) return;
    setOtpError('');
    setOtpConfirming(true);
    try {
      const verifiedUser = await confirmCheckoutPhoneOtp(otpConfirmation, otpCode);
      const confirmedPhone = verifiedUser.phoneNumber || normalizedInputPhone;
      setVerifiedPhoneE164(confirmedPhone);
      setOtpConfirmation(null);
      setOtpCode('');
      setOtpResendSeconds(0);
      triggerHaptic('success');
      toast.success(t.checkoutPhoneVerifiedBadge);
    } catch (err: any) {
      const msg = err?.message || 'Invalid OTP code. Please verify and try again.';
      setOtpError(msg);
      triggerHaptic('error');
      toast.error(msg);
    } finally {
      setOtpConfirming(false);
    }
  };

  const handleApplyPromo = async (codeToApply?: string) => {
    const code = (codeToApply || promoInput).trim();
    if (!code) return;
    const res = await applyCoupon(code);
    if (res.valid) {
      triggerHaptic('success');
      setPromoInput(res.code);
      toast.success(res.message);
    } else {
      triggerHaptic('error');
      toast.error(res.message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (processing) return;
    triggerHaptic('heavy');
    setPaymentUnavailableMessage('');

    if (!form.name.trim() || !normalizedInputPhone) {
      triggerHaptic('error');
      toast.error('Please enter your name and a valid 10-digit mobile number.');
      return;
    }

    if (!isPhoneVerified) {
      triggerHaptic('error');
      setOtpError(t.checkoutOtpRequiredNotice);
      toast.error(t.checkoutOtpRequiredNotice);
      return;
    }

    if (!form.agreeTerms) {
      triggerHaptic('error');
      toast.error('Please accept the order terms and conditions');
      return;
    }

    setProcessing(true);

    try {
      // Recheck promo code right before payment or confirmation
      const hadPromoCode = appliedCouponCode;
      if (hadPromoCode) {
        const recheck = await revalidateAppliedCoupon();
        if (recheck && !recheck.valid) {
          triggerHaptic('error');
          toast.error(recheck.message || 'Promo code is no longer valid for this order.');
          setProcessing(false);
          return;
        }
      }

      const activeAuthUser = useAuthStore.getState().user || user;
      const activeVerifiedPhone = verifiedPhoneE164 || activeAuthUser?.phoneNumber || normalizedInputPhone;
      const pickupSlotObj = TIME_SLOTS.find((s) => s.id === pickupSlot);
      const pickupSlotText = pickupSlotObj ? `${pickupSlotObj.label} (${pickupSlotObj.time})` : pickupSlot;

      const customerPayload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        instructions: [
          form.instructions.trim() ? `Pickup notes: ${form.instructions.trim()}` : '',
          `Pickup Slot: ${pickupDate} (${pickupSlotObj?.label || pickupSlot})`,
        ].filter(Boolean).join(' | '),
      };

      const pickupLocationPayload = {
        name: activeHubObj.name,
        address: activeHubObj.address,
        phone: activeHubObj.phone,
        instructions: `Counter collection between ${activeHubObj.hours}`,
      };

      const baseOrderItems = items.map((item) => {
        const msgs = getItemCakeMessages(item);
        const nonEmptyMsgs = msgs.map((m) => m.trim()).filter(Boolean);
        return {
          id: item.product.id,
          name: item.product.name,
          price: item.product.price,
          quantity: item.quantity,
          category: item.product.category,
          image: item.product.image,
          customMessage: nonEmptyMsgs.length > 0 ? nonEmptyMsgs.join(' | ') : undefined,
          cakeMessages: msgs,
          includeCandles: item.includeCandles,
        };
      });

      // Pay at Pickup Counter — verify pricing & promo with server before saving
      if (paymentChoice === 'cod') {
        const verified = await recalculateOrderBeforeConfirmation({
          items,
          couponCode: hadPromoCode,
        });

        const generatedOrderId = generateNewOrderId();
        const orderPayload: Order = {
          id: generatedOrderId,
          userId: activeAuthUser?.uid,
          verifiedPhone: activeVerifiedPhone,
          createdAt: new Date().toISOString(),
          customer: customerPayload,
          items: baseOrderItems,
          subtotal: verified.subtotal,
          deliveryFee: 0,
          discount: verified.discount,
          couponCode: verified.couponCode || undefined,
          total: verified.total,
          fulfillment: 'pickup',
          distanceKm: 0,
          orderStatus: 'confirmed',
          paymentStatus: 'pending',
          paymentMethod: 'Pay on Pickup Counter',
          pickupLocation: pickupLocationPayload,
          deliverySlot: pickupSlotText,
          scheduledDate: pickupDate,
        };

        await saveOrder(orderPayload);
        setPlacedOrder(orderPayload);
        setOrderPlaced(true);
        clearCart();
        setProcessing(false);
        triggerHaptic('success');
        toast.success('Pickup order confirmed! Pay at the bakery counter on collection.');
        return;
      }

      // Razorpay Online Payment — compute prices & discounts on server, create order there, verify signature there
      const serverOrder = await createVerifiedRazorpayOrderOnServer({
        items,
        couponCode: hadPromoCode,
        customer: customerPayload,
        pickupLocation: pickupLocationPayload,
        pickupDate,
        pickupSlot: pickupSlotText,
      });

      await openRazorpayCheckout({
        amountPaise: serverOrder.amountPaise,
        razorpayOrderId: serverOrder.razorpayOrderId,
        keyId: serverOrder.keyId,
        orderId: serverOrder.orderId,
        customerName: customerPayload.name,
        customerEmail: customerPayload.email,
        customerPhone: customerPayload.phone,
        onSuccess: async (rzpRes) => {
          try {
            const verification = await verifyRazorpayPaymentOnServer({
              orderId: serverOrder.orderId,
              razorpayOrderId: rzpRes.razorpay_order_id || serverOrder.razorpayOrderId,
              razorpayPaymentId: rzpRes.razorpay_payment_id,
              razorpaySignature: rzpRes.razorpay_signature,
              items,
              couponCode: serverOrder.couponCode,
            });

            const verifiedSubtotal = verification.subtotal ?? serverOrder.subtotal;
            const verifiedDiscount = verification.discount ?? serverOrder.discount;
            const verifiedTotal = verification.total ?? serverOrder.total;
            const verifiedCoupon = verification.couponCode ?? serverOrder.couponCode ?? undefined;

            const paidOrder: Order = {
              id: serverOrder.orderId,
              userId: activeAuthUser?.uid,
              verifiedPhone: activeVerifiedPhone,
              createdAt: new Date().toISOString(),
              customer: customerPayload,
              items: baseOrderItems,
              subtotal: verifiedSubtotal,
              deliveryFee: 0,
              discount: verifiedDiscount,
              couponCode: verifiedCoupon,
              total: verifiedTotal,
              fulfillment: 'pickup',
              distanceKm: 0,
              orderStatus: 'confirmed',
              paymentStatus: 'paid',
              paymentMethod: 'Razorpay',
              razorpayOrderId: verification.razorpayOrderId,
              razorpayPaymentId: verification.razorpayPaymentId,
              pickupLocation: pickupLocationPayload,
              deliverySlot: pickupSlotText,
              scheduledDate: pickupDate,
            };

            await saveOrder(paidOrder);
            setPlacedOrder(paidOrder);
            setOrderPlaced(true);
            clearCart();
            triggerHaptic('success');
            toast.success('Payment verified & fresh cake order confirmed!');
          } catch (verifyErr: any) {
            triggerHaptic('error');
            toast.error(verifyErr?.message || 'Payment signature verification failed. Order was not confirmed.');
          } finally {
            setProcessing(false);
          }
        },
        onDismiss: () => {
          triggerHaptic('warning');
          toast.error('Payment cancelled. You can retry or choose Pay at Kitchen Counter.');
          setProcessing(false);
        },
        onError: (msg) => {
          triggerHaptic('error');
          setPaymentUnavailableMessage(msg);
          toast.error(msg);
          setProcessing(false);
        },
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not process order. Please try again.';
      triggerHaptic('error');
      if (
        paymentChoice === 'razorpay' &&
        (msg.toLowerCase().includes('unavailable') ||
          msg.toLowerCase().includes('offline') ||
          msg.toLowerCase().includes('not configured') ||
          msg.toLowerCase().includes('waking up'))
      ) {
        setPaymentUnavailableMessage(msg);
      }
      toast.error(msg);
      setProcessing(false);
    }
  };

  if (items.length === 0 && !orderPlaced) {
    navigate('/cart');
    return null;
  }

  // ORDER SUCCESS SCREEN
  if (orderPlaced && placedOrder) {
    return (
      <div className="min-h-screen bg-[var(--color-brand-cream)] py-12 px-4 sm:px-6 flex items-center justify-center">
        <div className="max-w-xl w-full bg-[var(--color-brand-surface)] rounded-3xl shadow-2xl border border-[var(--color-brand-border)] p-6 sm:p-10 text-center animate-fade-in">
          <div className="flex justify-center mb-4">
            <VerifiedScallopedBadge size={58} />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold mb-2">
            <Sparkles size={12} /> {t.confirmBadge}
          </span>

          <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--color-brand-chocolate)] mb-2">
            {t.confirmHeading}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--color-brand-muted)] mb-6">
            {t.confirmOrderNumberLabel}{' '}
            <strong className="font-mono text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)]">
              {placedOrder.id}
            </strong>
          </p>

          {/* Kitchen Pickup Details Card */}
          <div className="p-5 rounded-2xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] text-left mb-6 space-y-2.5">
            <div className="flex items-start gap-3">
              <Store size={18} className="text-[var(--color-brand-primary)] mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-xs font-bold text-[var(--color-brand-chocolate)]">
                  {placedOrder.pickupLocation?.name}
                </p>
                <p className="text-xs text-[var(--color-brand-muted)] mt-0.5">
                  {placedOrder.pickupLocation?.address}
                </p>
                <a
                  href={MAP_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[var(--color-brand-primary-dark)] hover:underline mt-1"
                >
                  <ExternalLink size={12} /> {t.confirmGetDirections}
                </a>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--color-brand-border)]/60 flex items-center justify-between text-xs">
              <span className="text-[var(--color-brand-muted)]">{t.confirmPickupDateLabel}</span>
              <span className="font-bold text-[var(--color-brand-chocolate)]">{placedOrder.scheduledDate || pickupDate}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--color-brand-muted)]">{t.confirmPickupSlotLabel}</span>
              <span className="font-bold text-[var(--color-brand-chocolate)]">{placedOrder.deliverySlot || pickupSlot}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--color-brand-muted)]">{t.confirmPaymentModeLabel}</span>
              <span className="font-bold text-[var(--color-brand-chocolate)]">{placedOrder.paymentMethod}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--color-brand-muted)]">{t.confirmSubtotalLabel}</span>
              <span className="font-bold text-[var(--color-brand-chocolate)]">{formatPrice(placedOrder.subtotal)}</span>
            </div>
            {placedOrder.discount > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400">
                <span>{t.confirmDiscountLabel}{placedOrder.couponCode ? ` (${placedOrder.couponCode})` : ''}:</span>
                <span className="font-bold">-{formatPrice(placedOrder.discount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--color-brand-muted)]">{t.confirmTotalLabel}</span>
              <span className="font-black text-sm text-[var(--color-brand-primary)]">{formatPrice(placedOrder.total)}</span>
            </div>
          </div>

          {/* Send order on WhatsApp CTA (manual tap — never sent automatically) */}
          <div className="mb-5 space-y-2">
            <a
              href={buildShopWhatsAppOrderUrl(placedOrder)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle size={18} />
              <span>{t.confirmSendWhatsappBtn}</span>
            </a>
            <p className="text-[11px] text-[var(--color-brand-muted)]">
              {t.confirmWhatsappManualNote}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              to={`/order/${placedOrder.id}`}
              className="flex-1 py-3.5 px-4 rounded-xl bg-[var(--color-brand-primary)] hover:bg-[var(--color-brand-primary-dark)] text-white font-bold text-xs sm:text-sm shadow-md transition-all text-center"
            >
              {t.confirmViewMyOrders}
            </Link>
            <Link
              to="/"
              className="py-3.5 px-6 rounded-xl bg-[var(--color-brand-surface-elevated)] hover:bg-[var(--color-brand-cream-dark)] text-[var(--color-brand-chocolate)] font-bold text-xs sm:text-sm border border-[var(--color-brand-border)] text-center transition-all"
            >
              {t.confirmBackHome}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-brand-cream)] py-6 sm:py-10 text-[var(--color-brand-chocolate)]">
      <div id="checkout-recaptcha-container" />
      <div className="container-main max-w-6xl px-4">
        {/* Navigation Breadcrumb & Guest Notice */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Link to="/cart" className="inline-flex items-center gap-1 text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] font-bold">
              <ArrowLeft size={14} /> {t.checkoutBackToCart}
            </Link>
            <span className="text-[var(--color-brand-border)]">/</span>
            <span className="font-extrabold text-[var(--color-brand-chocolate)]">{t.checkoutTitle}</span>
          </div>

          {!user && (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] border border-emerald-500/20">
                {t.checkoutGuestBadge}
              </span>
              <Link
                to="/login?redirect=/checkout"
                className="text-[11px] font-bold text-[var(--color-brand-primary-dark)] hover:underline"
              >
                {t.checkoutOptionalSignIn}
              </Link>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 Columns: Pickup Information */}
            <div className="lg:col-span-8 space-y-6">
              
              {/* STEP 1: Single Shop Pickup Location */}
              <div className="p-6 rounded-3xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] shadow-xs">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-6 h-6 rounded-full bg-[var(--color-brand-primary)] text-white text-xs font-black flex items-center justify-center">
                    1
                  </span>
                  <h2 className="text-base sm:text-lg font-heading font-black text-[var(--color-brand-chocolate)]">
                    {t.checkoutStep1Title}
                  </h2>
                </div>
                <p className="text-xs text-[var(--color-brand-muted)] mb-4 ml-8">
                  {t.checkoutStep1Subtitle}
                </p>

                <div className="ml-0 sm:ml-8">
                  <div
                    data-testid="single-pickup-shop-card"
                    className="p-4 rounded-2xl border border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)]/10 ring-2 ring-[var(--color-brand-primary)]/30 shadow-xs text-left space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-brand-primary-dark)]">
                        {activeHubObj.badge}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-brand-primary-dark)]">
                        <Check size={14} /> Selected Pickup Shop
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-black text-[var(--color-brand-chocolate)] flex items-center gap-1.5">
                        <Store size={15} className="text-[var(--color-brand-primary-dark)] flex-shrink-0" />
                        <span>{activeHubObj.name}</span>
                      </h3>
                      <p className="text-xs text-[var(--color-brand-muted)] mt-1 leading-relaxed">
                        {activeHubObj.address}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-[var(--color-brand-border)]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-brand-muted)]">
                      <span>
                        <Clock size={11} className="inline mr-1 text-[var(--color-brand-primary)]" />
                        {activeHubObj.hours} • {activeHubObj.phone}
                      </span>
                      <a
                        href={MAP_LINK}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[var(--color-brand-primary-dark)] hover:underline"
                      >
                        <ExternalLink size={12} /> {t.confirmGetDirections}
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* STEP 2: Pickup Date & Slot */}
              <div className="p-6 rounded-3xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] shadow-xs">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-6 h-6 rounded-full bg-[var(--color-brand-primary)] text-white text-xs font-black flex items-center justify-center">
                    2
                  </span>
                  <h2 className="text-base sm:text-lg font-heading font-black text-[var(--color-brand-chocolate)]">
                    {t.checkoutStep2Title}
                  </h2>
                </div>
                <p className="text-xs text-[var(--color-brand-muted)] mb-4 ml-8">
                  {t.checkoutStep2Subtitle}
                </p>

                <div className="ml-0 sm:ml-8 space-y-4">
                  {/* Date Input */}
                  <div>
                    <label className="text-xs font-bold text-[var(--color-brand-chocolate)] block mb-1.5">
                      {t.checkoutCollectionDate}
                    </label>
                    <input
                      type="date"
                      value={pickupDate}
                      min={minPickupDate}
                      onChange={(e) => setPickupDate(e.target.value)}
                      className="px-4 py-2.5 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-[var(--color-brand-chocolate)] text-xs font-medium outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/40"
                    />
                  </div>

                  {/* Slot Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {TIME_SLOTS.map((slot) => {
                      const isSelected = pickupSlot === slot.id;
                      return (
                        <div
                          key={slot.id}
                          onClick={() => setPickupSlot(slot.id)}
                          className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                            isSelected
                              ? 'border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)]/15 shadow-2xs font-bold'
                              : 'border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] hover:border-[var(--color-brand-primary)]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs text-[var(--color-brand-chocolate)]">
                            <span className="font-extrabold">{slot.label}</span>
                            <span className="font-mono text-[11px] text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)] font-bold">
                              {slot.time}
                            </span>
                          </div>
                          <p className="text-[10px] text-[var(--color-brand-muted)] mt-0.5 font-normal">
                            {slot.desc}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* STEP 3: Guest Contact, Firebase Phone OTP & Separate Per-Cake Messages */}
              <div className="p-6 rounded-3xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] shadow-xs">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-6 h-6 rounded-full bg-[var(--color-brand-primary)] text-white text-xs font-black flex items-center justify-center">
                    3
                  </span>
                  <h2 className="text-base sm:text-lg font-heading font-black text-[var(--color-brand-chocolate)]">
                    {t.checkoutStep3Title}
                  </h2>
                </div>
                <p className="text-xs text-[var(--color-brand-muted)] mb-4 ml-8">
                  {t.checkoutStep3Subtitle}
                </p>

                <div className="ml-0 sm:ml-8 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="checkout-name" className="text-xs font-bold text-[var(--color-brand-chocolate)] block mb-1">
                        {t.checkoutFullName}
                      </label>
                      <input
                        id="checkout-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="Priya"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-xs text-[var(--color-brand-chocolate)] outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/40"
                      />
                    </div>

                    <div>
                      <label htmlFor="checkout-phone" className="text-xs font-bold text-[var(--color-brand-chocolate)] block mb-1">
                        {t.checkoutPhoneNumber}
                      </label>
                      <input
                        id="checkout-phone"
                        type="tel"
                        autoComplete="tel"
                        required
                        maxLength={14}
                        value={form.phone}
                        onChange={(e) => {
                          setForm({ ...form, phone: e.target.value });
                          setOtpError('');
                          setOtpConfirmation(null);
                          setOtpResendSeconds(0);
                          setDemoPhoneConfirmed(false);
                        }}
                        placeholder="10-digit mobile number"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-xs text-[var(--color-brand-chocolate)] outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/40"
                      />
                    </div>

                    <div>
                      <label htmlFor="checkout-email" className="text-xs font-bold text-[var(--color-brand-chocolate)] block mb-1">
                        {t.checkoutEmailOptional}
                      </label>
                      <input
                        id="checkout-email"
                        type="email"
                        autoComplete="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="name@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-xs text-[var(--color-brand-chocolate)] outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/40"
                      />
                    </div>
                  </div>

                  {/* Firebase Phone OTP Box */}
                  <div
                    data-testid="phone-otp-box"
                    className={`p-4 rounded-2xl border space-y-3 ${
                      isPhoneVerified
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-[var(--color-brand-surface-elevated)] border-[var(--color-brand-border)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-xs font-bold text-[var(--color-brand-chocolate)]">
                        {isPhoneVerified ? (
                          <VerifiedScallopedBadge size={26} />
                        ) : (
                          <Phone size={14} className="text-[var(--color-brand-primary-dark)]" />
                        )}
                        <span>
                          {isPhoneVerified
                            ? `${t.checkoutPhoneVerifiedBadge} (${verifiedPhoneE164 || user?.phoneNumber})`
                            : t.checkoutOtpRequiredNotice}
                        </span>
                      </div>

                      {!isPhoneVerified && (
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={otpSending || !normalizedInputPhone}
                          data-testid="send-otp-button"
                          className="px-3.5 py-2 rounded-xl bg-[var(--color-brand-primary-dark)] hover:bg-[var(--color-brand-chocolate)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {otpSending && <PetalSpinner size={14} />}
                          <span>{otpConfirmation ? t.checkoutResendOtp : t.checkoutSendOtp}</span>
                        </button>
                      )}
                    </div>

                    {!isPhoneVerified && otpConfirmation && (
                      <div className="flex flex-col sm:flex-row sm:items-start gap-2.5 pt-1">
                        <SegmentedOtpInput
                          value={otpCode}
                          onChange={(next) => {
                            setOtpCode(next);
                            if (otpError) setOtpError('');
                          }}
                          placeholder={t.checkoutOtpPlaceholder}
                          hasError={Boolean(otpError)}
                          disabled={otpConfirming}
                          resendSeconds={otpResendSeconds}
                          testId="checkout-otp-input"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyOtp}
                          disabled={otpConfirming || otpCode.length !== 6}
                          data-testid="verify-otp-button"
                          className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer flex-shrink-0"
                        >
                          {otpConfirming && <PetalSpinner size={14} />}
                          <span>{otpConfirming ? 'Checking your code...' : t.checkoutVerifyOtp}</span>
                        </button>
                      </div>
                    )}

                    {otpError && (
                      <p role="alert" className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        <span>{otpError}</span>
                      </p>
                    )}

                    {!isFirebaseConfigured && !isPhoneVerified && (
                      <div className="pt-2 border-t border-[var(--color-brand-border)]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                        <span>
                          Demo Mode: Live Firebase credentials are not configured. You can preview local counter checkout without real SMS.
                        </span>
                        <button
                          type="button"
                          data-testid="demo-otp-bypass-button"
                          disabled={!normalizedInputPhone}
                          onClick={() => {
                            if (!normalizedInputPhone) return;
                            setDemoPhoneConfirmed(true);
                            setVerifiedPhoneE164(normalizedInputPhone);
                            setPaymentChoice('cod');
                            setOtpError('');
                            triggerHaptic('success');
                            toast.success('Demo phone confirmation enabled for local Pay at Counter checkout.');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-200 font-bold border border-amber-500/30 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          Continue in Demo Mode
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Separate Editable Per-Cake Message Editors (30-char limit + plaque preview) */}
                  <div className="space-y-3 pt-2 border-t border-[var(--color-brand-border)]/70">
                    <div>
                      <h3 className="text-xs font-bold text-[var(--color-brand-chocolate)] flex items-center gap-1.5">
                        <Gift size={13} className="text-amber-600" />
                        <span>{t.cakeMessageTitle}</span>
                      </h3>
                      <p className="text-[11px] text-[var(--color-brand-muted)] mt-0.5">
                        {t.cakeMessageEachHint}
                      </p>
                    </div>

                    <div className="space-y-4">
                      {items.map((item) => (
                        <div
                          key={`checkout-msg-${item.product.id}`}
                          className="p-3.5 rounded-2xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] space-y-3"
                        >
                          {getItemCakeMessages(item).map((msg, cakeIdx) => (
                            <CakeMessagePreviewInput
                              key={`checkout-${item.product.id}-${cakeIdx}`}
                              inputId={`checkout-msg-${item.product.id}-${cakeIdx}`}
                              data-testid={`checkout-cake-message-${item.product.id}-${cakeIdx}`}
                              compact
                              label={
                                item.quantity > 1
                                  ? `${item.product.name} — ${t.cakeUnitLabel} #${cakeIdx + 1}`
                                  : `${item.product.name} — ${t.cakeMessageTitle}`
                              }
                              value={msg}
                              onChange={(val) => updateCakeMessage(item.product.id, cakeIdx, val)}
                            />
                          ))}

                          <label className="flex items-center gap-2 text-xs text-[var(--color-brand-chocolate)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(item.includeCandles)}
                              onChange={(e) =>
                                updateCustomization(item.product.id, { includeCandles: e.target.checked })
                              }
                              className="rounded accent-[var(--color-brand-primary-dark)] cursor-pointer"
                            />
                            <span>{t.cakeCandlesLabel}</span>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Instructions */}
                  <div>
                    <label className="text-xs font-bold text-[var(--color-brand-chocolate)] flex items-center gap-1.5 mb-1">
                      <MessageSquare size={13} className="text-[var(--color-brand-muted)]" />
                      <span>{t.checkoutCakeNotesLabel}</span>
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={form.instructions}
                      onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                      placeholder="e.g. Extra dark chocolate ganache, wooden knives needed"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-xs text-[var(--color-brand-chocolate)] outline-none focus:ring-2 focus:ring-[var(--color-brand-primary)]/40"
                    />
                  </div>
                </div>
              </div>

              {/* STEP 4: Payment Choice */}
              <div className="p-6 rounded-3xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] shadow-xs">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-6 h-6 rounded-full bg-[var(--color-brand-primary)] text-white text-xs font-black flex items-center justify-center">
                    4
                  </span>
                  <h2 className="text-base sm:text-lg font-heading font-black text-[var(--color-brand-chocolate)]">
                    {t.checkoutStep4Title}
                  </h2>
                </div>
                <p className="text-xs text-[var(--color-brand-muted)] mb-4 ml-8">
                  {t.checkoutStep4Subtitle}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 ml-0 sm:ml-8">
                  {/* Option 1: Razorpay */}
                  <label
                    className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-start gap-3 ${
                      paymentChoice === 'razorpay'
                        ? 'border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)]/10 ring-2 ring-[var(--color-brand-primary)]/30 shadow-xs'
                        : 'border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] hover:border-[var(--color-brand-primary)]/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentChoice"
                      value="razorpay"
                      checked={paymentChoice === 'razorpay'}
                      onChange={() => setPaymentChoice('razorpay')}
                      className="mt-1 text-[var(--color-brand-primary)] focus:ring-[var(--color-brand-primary)]"
                    />
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-xs text-[var(--color-brand-chocolate)] mb-0.5">
                        <CreditCard size={15} className="text-sky-600" />
                        <span>{t.checkoutPayOnline}</span>
                      </div>
                      <p className="text-[11px] text-[var(--color-brand-muted)] leading-relaxed">
                        {t.checkoutPayOnlineDesc}
                      </p>
                    </div>
                  </label>

                  {/* Option 2: Pay on Pickup */}
                  <label
                    className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-start gap-3 ${
                      paymentChoice === 'cod'
                        ? 'border-[var(--color-brand-primary)] bg-[var(--color-brand-primary)]/10 ring-2 ring-[var(--color-brand-primary)]/30 shadow-xs'
                        : 'border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] hover:border-[var(--color-brand-primary)]/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentChoice"
                      value="cod"
                      checked={paymentChoice === 'cod'}
                      onChange={() => {
                        setPaymentChoice('cod');
                        setPaymentUnavailableMessage('');
                      }}
                      className="mt-1 text-[var(--color-brand-primary)] focus:ring-[var(--color-brand-primary)]"
                    />
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-xs text-[var(--color-brand-chocolate)] mb-0.5">
                        <Banknote size={15} className="text-emerald-600" />
                        <span>{t.checkoutPayCounter}</span>
                      </div>
                      <p className="text-[11px] text-[var(--color-brand-muted)] leading-relaxed">
                        {t.checkoutPayCounterDesc}
                      </p>
                    </div>
                  </label>
                </div>

                {paymentUnavailableMessage && (
                  <div
                    role="alert"
                    className="ml-0 sm:ml-8 mt-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
                  >
                    <div className="flex items-start gap-2 flex-1 min-w-[200px]">
                      <AlertCircle size={15} className="mt-0.5 flex-shrink-0 text-amber-600" />
                      <span>{paymentUnavailableMessage}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentChoice('cod');
                        setPaymentUnavailableMessage('');
                        toast.success('Switched to Pay at Kitchen Counter on Collection');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--color-brand-primary-dark)] text-white font-bold text-[11px] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      Switch to Pay at Counter
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right 4 Columns: Order Summary Box */}
            <div className="lg:col-span-4 sticky top-20 space-y-4">
              <div className="p-6 rounded-3xl bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] shadow-md">
                <h3 className="font-heading font-extrabold text-base text-[var(--color-brand-chocolate)] mb-4 pb-3 border-b border-[var(--color-brand-border)]">
                  {t.checkoutSummaryTitle}
                </h3>

                {/* Items List */}
                <div className="space-y-3 mb-4 max-h-64 overflow-y-auto pr-1">
                  {items.map((item) => (
                    <div key={item.product.id} className="flex items-center gap-3 text-xs">
                      <img
                        src={item.product.image}
                        alt={item.product.name}
                        className="w-12 h-12 rounded-xl object-cover border border-[var(--color-brand-border)] flex-shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[var(--color-brand-chocolate)] truncate">
                          {item.product.name}
                        </p>
                        <p className="text-[11px] text-[var(--color-brand-muted)]">
                          Qty: {item.quantity} × {formatPrice(item.product.price)}
                        </p>
                      </div>
                      <span className="font-bold text-[var(--color-brand-chocolate)]">
                        {formatPrice(item.product.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Promo Code Synced with Cart */}
                <div className="pt-3 border-t border-[var(--color-brand-border)] mb-3">
                  <label className="text-xs font-bold text-[var(--color-brand-chocolate)] mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Tag size={12} /> Promo Code
                    </span>
                    <span className="text-[10px] font-medium text-[var(--color-brand-muted)]">
                      One code per order
                    </span>
                  </label>
                  <div className="join w-full">
                    <input
                      type="text"
                      value={couponApplied ? appliedCouponCode || '' : promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Enter promo code"
                      disabled={couponApplied}
                      className="join-item input input-bordered input-xs flex-1 text-xs uppercase font-mono bg-[var(--color-brand-surface-elevated)] text-[var(--color-brand-chocolate)] border-[var(--color-brand-border)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyPromo()}
                      disabled={couponApplied || !promoInput.trim()}
                      className="join-item btn btn-neutral btn-xs text-xs font-bold px-3"
                    >
                      {couponApplied ? 'Applied ✓' : 'Apply'}
                    </button>
                  </div>

                  {!couponApplied && validOffers.length > 0 && (
                    <div className="space-y-1.5 mt-2">
                      <div className="flex flex-wrap gap-1">
                        {validOffers
                          .filter((offer) => subtotal >= offer.minOrderAmount)
                          .map((offer) => (
                            <button
                              key={offer.code}
                              type="button"
                              onClick={() => handleApplyPromo(offer.code)}
                              className="badge badge-warning badge-outline hover:badge-warning cursor-pointer font-mono text-[10px] font-bold"
                            >
                              {offer.code}
                            </button>
                          ))}
                      </div>
                      {validOffers
                        .filter((offer) => subtotal < offer.minOrderAmount)
                        .map((offer) => (
                          <p
                            key={offer.code}
                            className="text-[10px] font-medium text-amber-700 dark:text-amber-300"
                          >
                            {formatShortfallPrompt(language, Math.max(1, offer.minOrderAmount - subtotal), offer.code)}
                          </p>
                        ))}
                    </div>
                  )}

                  {couponNotice && !couponApplied && (
                    <div className="alert alert-warning text-[11px] py-1.5 px-2.5 mt-2 flex items-start gap-1">
                      <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />
                      <span>{couponNotice}</span>
                    </div>
                  )}

                  {couponApplied && (
                    <div className="alert alert-success text-[11px] py-1.5 px-2.5 mt-2 flex items-center justify-between">
                      <span className="flex items-center gap-1 font-bold">
                        <CheckCircle2 size={13} />
                        {appliedCouponCode} (-{formatPrice(discount)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          removeCoupon();
                          setPromoInput('');
                          toast.success('Promo code removed');
                        }}
                        className="font-bold text-red-700 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {/* Price Breakdown */}
                <div className="pt-3 border-t border-[var(--color-brand-border)] space-y-2 text-xs text-[var(--color-brand-muted)]">
                  <div className="flex justify-between">
                    <span>{t.confirmSubtotalLabel}</span>
                    <span className="font-bold text-[var(--color-brand-chocolate)]">{formatPrice(subtotal)}</span>
                  </div>
                  {couponApplied && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                      <span>{t.confirmDiscountLabel} ({appliedCouponCode})</span>
                      <span className="font-bold">-{formatPrice(discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>{t.cartPickupFeeLabel}</span>
                    <span className="font-bold">{t.cartFree}</span>
                  </div>
                  <div className="flex justify-between text-base font-black text-[var(--color-brand-chocolate)] pt-3 border-t border-[var(--color-brand-border)]">
                    <span>{t.confirmTotalLabel}</span>
                    <span className="text-[var(--color-brand-primary)]">{formatPrice(total)}</span>
                  </div>
                </div>

                {/* Terms agreement checkbox */}
                <label className="flex items-start gap-2 mt-4 text-[11px] text-[var(--color-brand-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.agreeTerms}
                    onChange={(e) => setForm({ ...form, agreeTerms: e.target.checked })}
                    className="rounded text-[var(--color-brand-primary)] focus:ring-[var(--color-brand-primary)] mt-0.5"
                  />
                  <span>{t.checkoutTermsText}</span>
                </label>

                {/* Submit Action Button (#06 Button to Progress) */}
                <ProgressMorphButton
                  type="submit"
                  loading={processing}
                  loadingLabel={t.checkoutProcessingBtn}
                  className="w-full mt-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#FFD814] to-[#F7CA00] hover:from-[#F7CA00] hover:to-[#E5B500] text-[#0F1111] font-black text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 border border-[#FCD200]"
                >
                  {paymentChoice === 'razorpay'
                    ? formatPayAndConfirmLabel(language, formatPrice(total))
                    : t.checkoutConfirmPickupBtn}
                </ProgressMorphButton>

                <div className="mt-4 pt-3 border-t border-[var(--color-brand-border)]/60 text-center text-[10px] text-[var(--color-brand-muted)] flex items-center justify-center gap-1.5">
                  <ShieldCheck size={14} className="text-emerald-600" />
                  <span>Freshly Baked Guarantee • Zero Artificial Additives</span>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
