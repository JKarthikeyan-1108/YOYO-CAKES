import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { CheckCircle, Truck, ChefHat, PackageCheck, AlertCircle, Phone, ArrowLeft, Printer, MapPin, ExternalLink, Store, RotateCw, MessageCircle } from 'lucide-react';
import { getOrderById, buildShopWhatsAppOrderUrl, type Order, type OrderStatus } from '@/lib/orders';
import { formatPrice, getCategoryFallbackImage } from '@/data/products';
import { useCartStore } from '@/stores/cartStore';
import { useAuthStore } from '@/stores/authStore';
import { useLanguageStore } from '@/stores/languageStore';
import { getTranslations } from '@/i18n/translations';
import { triggerHaptic } from '@/services/mobileService';
import toast from 'react-hot-toast';
import SwiggyLiveDeliveryMap from '@/components/delivery/SwiggyLiveDeliveryMap';
import { MAP_LINK, SHOP_NAME, SHOP_ADDRESS } from '@/config/addresses';

const STATUS_STEPS: { key: OrderStatus; label: string; desc: string }[] = [
  { key: 'placed', label: 'Order Placed', desc: 'Received & logged' },
  { key: 'confirmed', label: 'Confirmed', desc: 'Payment verified' },
  { key: 'preparing', label: 'Baking', desc: 'Handcrafted in kitchen' },
  { key: 'ready', label: 'Ready', desc: 'Packed & ready' },
  { key: 'out_for_delivery', label: 'Out for Delivery', desc: 'On the way' },
  { key: 'delivered', label: 'Completed', desc: 'Delivered / picked up' },
];

export default function OrderConfirmationPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const { user, isAdmin } = useAuthStore();
  const language = useLanguageStore((s) => s.language);
  const t = getTranslations(language);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  const handleReorder = () => {
    if (!order) return;
    triggerHaptic('heavy');
    order.items.forEach((item) => {
      addItem(
        {
          id: item.id,
          name: item.name,
          price: item.price,
          category: item.category || 'Signature Cakes',
          categorySlug: item.category ? item.category.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'cakes',
          description: '',
          image: item.image || '/images/categories/cakes.jpg',
          inStock: true,
          stockQuantity: 10,
          featured: false,
          bestseller: false,
          ingredients: '',
          allergens: '',
        },
        item.quantity,
        {
          customMessage: item.customMessage,
          cakeMessages: item.cakeMessages,
          includeCandles: item.includeCandles,
        }
      );
    });
    toast.success('Items re-added to your cart!');
    navigate('/cart');
  };

  useEffect(() => {
    async function load() {
      if (!id) {
        setLoading(false);
        return;
      }
      const found = await getOrderById(id);
      if (
        found &&
        (isAdmin ||
          (user &&
            (found.userId === user.uid ||
              (user.phoneNumber && found.verifiedPhone === user.phoneNumber))))
      ) {
        setOrder(found);
      } else {
        setOrder(null);
      }
      setLoading(false);
    }
    load();
  }, [id, user, isAdmin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--color-brand-cream)] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--color-brand-primary-dark)]" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-[var(--color-brand-cream)] flex items-center justify-center px-4">
        <div className="text-center max-w-md bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)] p-8 rounded-2xl shadow-elevated">
          <AlertCircle size={48} className="mx-auto text-[var(--color-brand-error)] mb-4" />
          <h2 className="font-heading text-2xl font-bold text-[var(--color-brand-chocolate)] mb-2">
            Order Not Found
          </h2>
          <p className="text-[var(--color-brand-muted)] text-sm mb-6">
            We couldn't locate order #{id}. Please verify your order ID or contact customer support.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/shop" className="btn-primary text-sm">
              <ArrowLeft size={16} /> Back to Shop
            </Link>
            <a href="tel:+918428855444" className="btn-secondary text-sm flex items-center justify-center gap-2">
              <Phone size={16} /> Call Support
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Determine active step index
  const currentStepIdx = STATUS_STEPS.findIndex((s) => s.key === order.orderStatus);

  return (
    <div className="bg-[var(--color-brand-cream)] min-h-screen py-8 sm:py-12 transition-colors">
      <div className="container-main max-w-4xl px-4">
        <div className="bg-[var(--color-brand-surface)] rounded-2xl shadow-elevated overflow-hidden border border-[var(--color-brand-border)]">
          {/* Header Banner */}
          <div className="bg-[var(--color-brand-chocolate)] text-white p-6 sm:p-10 text-center">
            <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={36} className="text-[#A3E635]" />
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-white mb-2">{t.confirmTrackingHeading}</h1>
            <p className="text-white/80 text-sm">
              {t.confirmOrderNumberLabel} <span className="font-mono font-bold text-white">{order.id}</span>
            </p>
            <p className="text-white/60 text-xs mt-1">
              Placed on {new Date(order.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>

          <div className="p-5 sm:p-10 space-y-8">
            {/* Swiggy / Zepto Live GPS Delivery Map */}
            {order.fulfillment === 'delivery' ? (
              <SwiggyLiveDeliveryMap order={order} autoSimulate={true} />
            ) : (
              <div className="mb-8 sm:mb-10">
                <h2 className="font-heading text-lg sm:text-xl font-bold text-[var(--color-brand-chocolate)] mb-4 sm:mb-6">
                  Kitchen Counter Pickup Status
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 sm:gap-3">
                  {STATUS_STEPS.map((step, idx) => {
                    const isDone = idx <= currentStepIdx;
                    const isCurrent = idx === currentStepIdx;
                    return (
                      <div
                        key={step.key}
                        className={`p-3 rounded-xl border text-center transition-all ${
                          isCurrent
                            ? 'border-[var(--color-brand-primary-dark)] bg-[var(--color-brand-cream)] shadow-sm'
                            : isDone
                            ? 'border-[var(--color-brand-success)]/40 bg-[var(--color-brand-success)]/5 text-[var(--color-brand-chocolate)]'
                            : 'border-[var(--color-brand-border)] text-[var(--color-brand-muted)] opacity-60'
                        }`}
                      >
                        <div className="text-xs font-bold uppercase tracking-wider mb-1">Step {idx + 1}</div>
                        <div className="font-semibold text-xs mb-0.5">{step.label}</div>
                        <div className="text-[10px] text-[var(--color-brand-muted)]">{step.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}


            {/* Order Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 mb-8 sm:mb-10">
              {/* Customer & Delivery */}
              <div className="bg-[var(--color-brand-surface-elevated)] rounded-xl p-5 border border-[var(--color-brand-border)]">
                <h3 className="font-heading text-lg font-bold text-[var(--color-brand-chocolate)] mb-4 flex items-center gap-2">
                  {order.fulfillment === 'delivery' ? <Truck size={18} /> : <ChefHat size={18} />}
                  {order.fulfillment === 'delivery' ? 'Delivery Details' : 'Kitchen Counter Pickup Details'}
                </h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[var(--color-brand-muted)]">Recipient:</span>
                    <span className="font-medium text-[var(--color-brand-chocolate)]">{order.customer.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-brand-muted)]">Phone:</span>
                    <span className="font-medium text-[var(--color-brand-chocolate)]">{order.customer.phone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-brand-muted)]">Email:</span>
                    <span className="font-medium text-[var(--color-brand-chocolate)]">{order.customer.email}</span>
                  </div>
                  {order.fulfillment === 'delivery' ? (
                    <div className="pt-2 border-t border-[var(--color-brand-primary-light)]/20 space-y-1.5">
                      <span className="text-[var(--color-brand-muted)] block text-xs">Delivery Address:</span>
                      {order.deliveryAddressSnapshot ? (
                        <div>
                          <p className="text-sm font-semibold text-[var(--color-brand-chocolate)]">
                            {order.deliveryAddressSnapshot.addressLine1}
                            {order.deliveryAddressSnapshot.addressLine2 && `, ${order.deliveryAddressSnapshot.addressLine2}`}
                          </p>
                          <p className="text-xs text-[var(--color-brand-chocolate)]/80">
                            {order.deliveryAddressSnapshot.locality ? `${order.deliveryAddressSnapshot.locality}, ` : ''}
                            {order.deliveryAddressSnapshot.city} – {order.deliveryAddressSnapshot.postalCode}
                          </p>
                          {order.deliveryAddressSnapshot.latitude && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-gray-700 bg-white px-2 py-0.5 rounded-md border border-gray-200 shadow-2xs">
                                <MapPin size={11} className="text-[var(--color-brand-primary-dark)]" />
                                {order.deliveryAddressSnapshot.latitude.toFixed(4)}, {order.deliveryAddressSnapshot.longitude.toFixed(4)}
                              </span>
                              {typeof order.distanceKm === 'number' && (
                                <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                  {order.distanceKm} km from bakery
                                </span>
                              )}
                              <a
                                href={`https://www.google.com/maps?q=${order.deliveryAddressSnapshot.latitude},${order.deliveryAddressSnapshot.longitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-brand-primary-dark)] hover:underline"
                              >
                                <span>Open in Maps</span>
                                <ExternalLink size={11} />
                              </a>
                            </div>
                          )}
                          {order.deliveryAddressSnapshot.deliveryInstructions && (
                            <p className="text-xs italic text-[var(--color-brand-muted)] mt-1.5">
                              Instructions: "{order.deliveryAddressSnapshot.deliveryInstructions}"
                            </p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-medium text-[var(--color-brand-chocolate)]">
                            {order.customer.address}, {order.customer.city} — {order.customer.pincode}
                          </p>
                          {order.customer.instructions && (
                            <p className="text-xs italic text-[var(--color-brand-muted)] mt-1">
                              Note: "{order.customer.instructions}"
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-[var(--color-brand-primary-light)]/20 space-y-1">
                      <span className="text-[var(--color-brand-muted)] block text-xs">Pickup Shop:</span>
                      <p className="text-sm font-semibold text-[var(--color-brand-chocolate)] flex items-center gap-1.5">
                        <Store size={15} className="text-[var(--color-brand-primary-dark)]" />
                        {order.pickupLocation?.name || SHOP_NAME}
                      </p>
                      <p className="text-xs text-[var(--color-brand-muted)]">
                        {order.pickupLocation?.address || SHOP_ADDRESS}
                      </p>
                      <p className="text-xs text-[#007600] font-semibold mt-1">
                        ✓ Fresh batch ready for counter collection upon order confirmation.
                      </p>
                      <div className="pt-2 space-y-1 text-xs text-[var(--color-brand-chocolate)]">
                        <p>
                          <span className="text-[var(--color-brand-muted)]">{t.confirmPickupDateLabel} </span>
                          <strong>{order.scheduledDate || 'Today'}</strong>
                        </p>
                        <p>
                          <span className="text-[var(--color-brand-muted)]">{t.confirmPickupSlotLabel} </span>
                          <strong>{order.deliverySlot || 'Selected Pickup Slot'}</strong>
                        </p>
                      </div>
                      <div className="pt-2">
                        <a
                          href={MAP_LINK}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-brand-primary-dark)] hover:underline"
                        >
                          <ExternalLink size={13} /> {t.confirmGetDirections}
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Info */}
              <div className="bg-[var(--color-brand-surface-elevated)] rounded-xl p-5 border border-[var(--color-brand-border)]">
                <h3 className="font-heading text-lg font-bold text-[var(--color-brand-chocolate)] mb-4 flex items-center gap-2">
                  <PackageCheck size={18} /> Payment Information
                </h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[var(--color-brand-muted)]">Payment Gateway:</span>
                    <span className="font-medium text-[var(--color-brand-chocolate)]">Razorpay Secure</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-brand-muted)]">Payment Status:</span>
                    <span className="font-bold text-[var(--color-brand-success)] capitalize">{order.paymentStatus}</span>
                  </div>
                  {order.razorpayPaymentId && (
                    <div className="flex justify-between">
                      <span className="text-[var(--color-brand-muted)]">Payment Ref:</span>
                      <span className="font-mono text-xs text-[var(--color-brand-chocolate)]">{order.razorpayPaymentId}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[var(--color-brand-border)] space-y-1">
                    <div className="flex justify-between text-xs text-[var(--color-brand-muted)]">
                      <span>Subtotal</span>
                      <span>{formatPrice(order.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-[var(--color-brand-muted)]">
                      <span>Delivery Fee</span>
                      <span>{order.deliveryFee === 0 ? 'FREE' : formatPrice(order.deliveryFee)}</span>
                    </div>
                    {order.discount > 0 && (
                      <div className="flex justify-between text-xs text-[var(--color-brand-success)]">
                        <span>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</span>
                        <span>-{formatPrice(order.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-base text-[var(--color-brand-primary-dark)] pt-1">
                      <span>{t.confirmTotalLabel}</span>
                      <span>{formatPrice(order.total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Items Summary */}
            <div className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-heading text-lg font-bold text-[var(--color-brand-chocolate)]">
                  Items Ordered ({order.items.reduce((s, i) => s + i.quantity, 0)})
                </h3>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print Receipt
                </button>
              </div>
              <div className="divide-y divide-[var(--color-brand-border)] border border-[var(--color-brand-border)] rounded-xl overflow-hidden bg-[var(--color-brand-surface-elevated)]">
                {order.items.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between hover:bg-[var(--color-brand-surface)] transition-colors">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.image || getCategoryFallbackImage(item.category)}
                        alt={item.name}
                        className="w-12 h-12 rounded-lg object-cover flex-shrink-0 bg-[var(--color-brand-surface)] border border-[var(--color-brand-border)]"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = getCategoryFallbackImage(item.category);
                        }}
                      />
                      <div>
                        <h4 className="font-semibold text-sm text-[var(--color-brand-chocolate)]">{item.name}</h4>
                        <p className="text-xs text-[var(--color-brand-muted)]">{item.category} • Qty: {item.quantity}</p>
                        {item.cakeMessages && item.cakeMessages.filter((m) => m.trim()).length > 0 ? (
                          <div className="text-xs text-[var(--color-brand-primary-dark)] italic mt-0.5 space-y-0.5">
                            {item.cakeMessages.map((m, idx) =>
                              m.trim() ? (
                                <p key={idx}>
                                  {t.cakeUnitLabel} #{idx + 1}: "{m}"
                                </p>
                              ) : null
                            )}
                          </div>
                        ) : (
                          item.customMessage && (
                            <p className="text-xs text-[var(--color-brand-primary-dark)] italic mt-0.5">
                              {t.cakeUnitLabel}: "{item.customMessage}"
                            </p>
                          )
                        )}
                        {item.includeCandles && (
                          <p className="text-[11px] text-[var(--color-brand-success)] font-medium mt-0.5">
                            ✓ Complimentary knife &amp; candles included
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-sm text-[var(--color-brand-chocolate)]">
                        {formatPrice(item.price * item.quantity)}
                      </div>
                      <div className="text-xs text-[var(--color-brand-muted)]">{formatPrice(item.price)} each</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Action Toolbar: Track Fullscreen, Send Order on WhatsApp & Reorder */}
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link
                  to={`/track/${order.id}`}
                  className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center justify-center gap-2"
                >
                  <Truck size={16} /> Track on Fullscreen Map 🛵
                </Link>
                <a
                  href={buildShopWhatsAppOrderUrl(order)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center justify-center gap-2"
                >
                  <MessageCircle size={16} /> {t.confirmSendWhatsappBtn}
                </a>
                <button
                  type="button"
                  onClick={handleReorder}
                  className="py-3 px-4 rounded-xl bg-[var(--color-brand-primary-dark)] hover:bg-[var(--color-brand-chocolate)] text-white font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCw size={15} /> {t.confirmReorder}
                </button>
              </div>
              <p className="text-[11px] text-[var(--color-brand-muted)] text-center">
                {t.confirmWhatsappManualNote}
              </p>
            </div>

            {/* Support Actions */}
            <div className="bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h4 className="font-heading font-bold text-sm text-[var(--color-brand-chocolate)]">
                  Need assistance with this order?
                </h4>
                <p className="text-xs text-[var(--color-brand-muted)]">
                  Contact our bakery hotline: +91 84288 55444 / +91 63796 03744
                </p>
              </div>
              <div className="flex gap-2">
                <a href="tel:+918428855444" className="btn-secondary text-xs px-4 py-2">
                  Call Bakery
                </a>
                <Link to="/shop" className="btn-primary text-xs px-4 py-2">
                  Explore More
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
