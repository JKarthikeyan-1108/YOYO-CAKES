import type { Language } from '@/stores/languageStore';

export const CATEGORY_LABELS: Record<string, { en: string; ta: string }> = {
  cakes: { en: 'Cakes', ta: 'கேக்குகள்' },
  'tiramisu-desserts': { en: 'Tiramisu & Desserts', ta: 'டிராமிசு & இனிப்புகள்' },
  brownies: { en: 'Brownies', ta: 'பிரௌனிகள்' },
  'tea-cakes-pies': { en: 'Tea Cakes & Pies', ta: 'டீ கேக்குகள் & பைகள்' },
  'mini-jar-cakes': { en: 'Mini Jar Cakes', ta: 'மினி ஜார் கேக்குகள்' },
};

export interface TranslationDictionary {
  // Language toggle
  langToggleLabel: string;
  langEnglish: string;
  langTamil: string;

  // Navbar
  navHome: string;
  navAllProducts: string;
  navCart: string;
  navOrders: string;
  navSearchPlaceholder: string;

  // Menu / Shop / Product Details
  menuBreadcrumbShop: string;
  menuTitle: string;
  menuSubtitle: string;
  menuAllCategories: string;
  menuCategoryHeading: string;
  menuPriceRange: string;
  menuHighlights: string;
  menuBestsellersOnly: string;
  menuClearFilters: string;
  menuShowingResults: string;
  productInStock: string;
  productOutOfStock: string;
  productFreshBake: string;
  productQuickAdd: string;
  productAddToCart: string;
  productBuyNow: string;
  productQuantity: string;
  productCakeDetailsTitle: string;
  productWeightLabel: string;
  productServingsLabel: string;
  productEggStatusLabel: string;
  productAllergensLabel: string;
  productNotSpecified: string;
  productEggless: string;
  productContainsEgg: string;
  productContainsEggsInAllergens: string;
  productViewDetails: string;

  // Cake Message (E)
  cakeMessageTitle: string;
  cakeMessageEachHint: string;
  cakeMessagePlaceholder: string;
  cakeMessageMaxChars: string;
  cakeMessagePreviewLabel: string;
  cakeMessagePreviewEmpty: string;
  cakeUnitLabel: string;
  cakeCandlesLabel: string;

  // Cart (D & E)
  cartTitle: string;
  cartEmptyTitle: string;
  cartEmptySubtitle: string;
  cartShopAllTreats: string;
  cartViewWishlist: string;
  cartStepCart: string;
  cartStepPickup: string;
  cartStepPayment: string;
  cartPickupStripTitle: string;
  cartPickupStripDesc: string;
  cartFreshBadge: string;
  cartSubtotalLabel: string;
  cartItemsTotal: string;
  cartPromoDiscount: string;
  cartPickupFeeLabel: string;
  cartFree: string;
  cartTotalToPay: string;
  cartProceedToBuy: string;
  cartApplyPromoLabel: string;
  cartOneCodePerOrder: string;
  cartPromoPlaceholder: string;
  cartApplyBtn: string;
  cartAppliedBtn: string;
  cartRemoveBtn: string;
  cartValidOffersTitle: string;
  cartDelete: string;
  cartSaveForLater: string;
  cartMoveToWishlist: string;
  cartClearAll: string;
  cartContinueShopping: string;
  cartOrderViaWhatsapp: string;

  // Checkout (A, B, E)
  checkoutBackToCart: string;
  checkoutTitle: string;
  checkoutGuestBadge: string;
  checkoutOptionalSignIn: string;
  checkoutStep1Title: string;
  checkoutStep1Subtitle: string;
  checkoutStep2Title: string;
  checkoutStep2Subtitle: string;
  checkoutCollectionDate: string;
  checkoutStep3Title: string;
  checkoutStep3Subtitle: string;
  checkoutFullName: string;
  checkoutPhoneNumber: string;
  checkoutEmailOptional: string;
  checkoutSendOtp: string;
  checkoutResendOtp: string;
  checkoutOtpPlaceholder: string;
  checkoutVerifyOtp: string;
  checkoutPhoneVerifiedBadge: string;
  checkoutOtpRequiredNotice: string;
  checkoutCakeNotesLabel: string;
  checkoutStep4Title: string;
  checkoutStep4Subtitle: string;
  checkoutPayOnline: string;
  checkoutPayOnlineDesc: string;
  checkoutPayCounter: string;
  checkoutPayCounterDesc: string;
  checkoutSummaryTitle: string;
  checkoutTermsText: string;
  checkoutConfirmPickupBtn: string;
  checkoutProcessingBtn: string;

  // Confirmation & WhatsApp (B)
  confirmBadge: string;
  confirmHeading: string;
  confirmTrackingHeading: string;
  confirmOrderNumberLabel: string;
  confirmPickupDateLabel: string;
  confirmPickupSlotLabel: string;
  confirmPaymentModeLabel: string;
  confirmSubtotalLabel: string;
  confirmDiscountLabel: string;
  confirmTotalLabel: string;
  confirmSendWhatsappBtn: string;
  confirmWhatsappManualNote: string;
  confirmGetDirections: string;
  confirmViewMyOrders: string;
  confirmBackHome: string;
  confirmReorder: string;
}

export const TRANSLATIONS: Record<Language, TranslationDictionary> = {
  en: {
    langToggleLabel: 'Switch language',
    langEnglish: 'EN',
    langTamil: 'தமிழ்',

    navHome: 'Home',
    navAllProducts: 'All Products',
    navCart: 'Cart',
    navOrders: 'Orders',
    navSearchPlaceholder: 'Search cakes, brownies, tiramisu...',

    menuBreadcrumbShop: 'Fresh Bakery Menu',
    menuTitle: 'All Handcrafted Cakes & Desserts',
    menuSubtitle: 'Artisanal collection of 27 fresh celebration treats baked daily in our patisserie kitchen.',
    menuAllCategories: 'All Categories',
    menuCategoryHeading: 'Category',
    menuPriceRange: 'Price Range',
    menuHighlights: 'Highlights',
    menuBestsellersOnly: 'Bestsellers Only',
    menuClearFilters: 'Clear all filters',
    menuShowingResults: 'Showing results',
    productInStock: 'In Stock',
    productOutOfStock: 'Out of Stock',
    productFreshBake: 'Fresh Bake',
    productQuickAdd: 'ADD',
    productAddToCart: 'Add to Cart',
    productBuyNow: 'Buy Now (Instant Checkout)',
    productQuantity: 'Select Quantity',
    productCakeDetailsTitle: 'Cake Details',
    productWeightLabel: 'Weight',
    productServingsLabel: 'Servings',
    productEggStatusLabel: 'Egg / Eggless',
    productAllergensLabel: 'Allergens',
    productNotSpecified: 'Not specified',
    productEggless: 'Eggless',
    productContainsEgg: 'Contains Egg',
    productContainsEggsInAllergens: 'Contains Eggs (per allergen data — confirm with shop)',
    productViewDetails: 'View Full Product Details & Ingredients',

    cakeMessageTitle: 'Message on Cake (Optional)',
    cakeMessageEachHint: 'Separate message for each cake (max 30 chars)',
    cakeMessagePlaceholder: 'e.g., Happy Birthday!',
    cakeMessageMaxChars: 'Max 30 chars',
    cakeMessagePreviewLabel: 'Plaque Preview',
    cakeMessagePreviewEmpty: 'Your cake plaque preview appears here',
    cakeUnitLabel: 'Cake',
    cakeCandlesLabel: 'Include complimentary wooden cake knife & birthday candle pack (FREE)',

    cartTitle: 'Shopping Cart',
    cartEmptyTitle: 'Your YOYO Cart is empty',
    cartEmptySubtitle: 'Explore our fresh artisanal 5-in-1 Torte cakes, molten brownies, and handcrafted celebration treats!',
    cartShopAllTreats: 'Shop All 27 Treats',
    cartViewWishlist: 'View Wishlist',
    cartStepCart: 'Shopping Cart',
    cartStepPickup: 'Kitchen Pickup',
    cartStepPayment: 'Payment & Review',
    cartPickupStripTitle: 'Fresh Patisserie Kitchen Pickup',
    cartPickupStripDesc: 'Handcrafted small-batch celebration treats baked fresh daily at our shop.',
    cartFreshBadge: 'Fresh Daily Small-Batch Bakes',
    cartSubtotalLabel: 'Subtotal',
    cartItemsTotal: 'Items total',
    cartPromoDiscount: 'Promo discount',
    cartPickupFeeLabel: 'Kitchen counter pickup',
    cartFree: '₹0 (Free)',
    cartTotalToPay: 'Total to Pay:',
    cartProceedToBuy: 'Proceed to Buy',
    cartApplyPromoLabel: 'Apply Promotional Code',
    cartOneCodePerOrder: 'One code per order',
    cartPromoPlaceholder: 'Enter code (e.g. YOYO10)',
    cartApplyBtn: 'Apply',
    cartAppliedBtn: 'Applied ✓',
    cartRemoveBtn: 'Remove',
    cartValidOffersTitle: 'Available Offers (Tap to Apply)',
    cartDelete: 'Delete',
    cartSaveForLater: 'Save for later',
    cartMoveToWishlist: 'Move to Wishlist',
    cartClearAll: 'Clear all items',
    cartContinueShopping: 'Continue shopping',
    cartOrderViaWhatsapp: 'Order Cart via WhatsApp',

    checkoutBackToCart: 'Back to Cart',
    checkoutTitle: 'Kitchen Pickup Checkout',
    checkoutGuestBadge: 'Guest Checkout Enabled (No Sign-In Needed)',
    checkoutOptionalSignIn: 'Already have an account? Sign in (optional)',
    checkoutStep1Title: 'Choose Kitchen Pickup Counter',
    checkoutStep1Subtitle: 'Select your shop collection counter:',
    checkoutStep2Title: 'Select Pickup Date & Time Slot',
    checkoutStep2Subtitle: 'Your order is prepared fresh in time for your chosen collection slot:',
    checkoutCollectionDate: 'Collection Date',
    checkoutStep3Title: 'Customer Details, Phone OTP & Cake Messages',
    checkoutStep3Subtitle: 'Order with your name and Firebase OTP-verified phone number (sign-in is optional):',
    checkoutFullName: 'Your Full Name *',
    checkoutPhoneNumber: 'Mobile Number *',
    checkoutEmailOptional: 'Email Address (Optional)',
    checkoutSendOtp: 'Send OTP',
    checkoutResendOtp: 'Resend OTP',
    checkoutOtpPlaceholder: 'Enter 6-digit OTP',
    checkoutVerifyOtp: 'Verify OTP',
    checkoutPhoneVerifiedBadge: 'Phone Verified via Firebase OTP',
    checkoutOtpRequiredNotice: 'Verify your phone number with Firebase OTP before placing the order.',
    checkoutCakeNotesLabel: 'Special Baking or Packaging Instructions (Optional)',
    checkoutStep4Title: 'Payment Method',
    checkoutStep4Subtitle: 'Choose how you would like to pay for your reserved treats:',
    checkoutPayOnline: 'Online Payment (UPI, Cards, NetBanking)',
    checkoutPayOnlineDesc: 'Instant payment via Google Pay, PhonePe, Paytm, Credit/Debit cards with 256-Bit SSL protection.',
    checkoutPayCounter: 'Pay at Kitchen Counter on Collection',
    checkoutPayCounterDesc: 'Reserve your treats online and pay with Cash, UPI, or Card directly at the shop counter.',
    checkoutSummaryTitle: 'Order Summary',
    checkoutTermsText: "I confirm my kitchen pickup slot and agree to YOYO CAKES' freshness & collection policy.",
    checkoutConfirmPickupBtn: 'Confirm Pickup Order',
    checkoutProcessingBtn: 'Processing Order...',

    confirmBadge: 'Order Confirmed',
    confirmHeading: 'Fresh Bakes Reserved!',
    confirmTrackingHeading: 'Order Status & Tracking',
    confirmOrderNumberLabel: 'Order Number:',
    confirmPickupDateLabel: 'Pickup Date:',
    confirmPickupSlotLabel: 'Pickup Slot:',
    confirmPaymentModeLabel: 'Payment Mode:',
    confirmSubtotalLabel: 'Items Subtotal:',
    confirmDiscountLabel: 'Promo Discount',
    confirmTotalLabel: 'Total Amount:',
    confirmSendWhatsappBtn: 'Send order on WhatsApp',
    confirmWhatsappManualNote: 'Tap above to open WhatsApp with your order summary pre-filled. No message is sent automatically.',
    confirmGetDirections: 'Get directions',
    confirmViewMyOrders: 'View in My Orders',
    confirmBackHome: 'Back to Home',
    confirmReorder: 'Reorder These Cakes',
  },
  ta: {
    langToggleLabel: 'மொழியை மாற்றுக',
    langEnglish: 'EN',
    langTamil: 'தமிழ்',

    navHome: 'முகப்பு',
    navAllProducts: 'அனைத்து இனிப்புகள்',
    navCart: 'கூடை',
    navOrders: 'ஆர்டர்கள்',
    navSearchPlaceholder: 'கேக், பிரௌனி, டிராமிசு தேடுக...',

    menuBreadcrumbShop: 'பேக்கரி பட்டியல்',
    menuTitle: 'கைவினை கேக்குகள் மற்றும் இனிப்புகள்',
    menuSubtitle: 'தினமும் புதிதாகச் சுடப்படும் 27 சுவையான பேக்கரி வகைகள்.',
    menuAllCategories: 'அனைத்து வகைகள்',
    menuCategoryHeading: 'வகை',
    menuPriceRange: 'விலை வரம்பு',
    menuHighlights: 'சிறப்பம்சங்கள்',
    menuBestsellersOnly: 'அதிகம் விற்பனையானவை மட்டும்',
    menuClearFilters: 'வடிகட்டிகளை நீக்கு',
    menuShowingResults: 'காட்டப்படும் முடிவுகள்',
    productInStock: 'கையிருப்பில் உள்ளது',
    productOutOfStock: 'கையிருப்பு இல்லை',
    productFreshBake: 'புதிய பேக்',
    productQuickAdd: 'சேர்',
    productAddToCart: 'கூடையில் சேர்',
    productBuyNow: 'உடனே வாங்கு',
    productQuantity: 'எண்ணிக்கை தேர்வு',
    productCakeDetailsTitle: 'கேக் விவரங்கள்',
    productWeightLabel: 'எடை',
    productServingsLabel: 'பரிமாறும் அளவு',
    productEggStatusLabel: 'முட்டை / முட்டையில்லாதது',
    productAllergensLabel: 'ஒவ்வாமை தகவல்கள்',
    productNotSpecified: 'குறிப்பிடப்படவில்லை',
    productEggless: 'முட்டையில்லாதது',
    productContainsEgg: 'முட்டை உள்ளது',
    productContainsEggsInAllergens: 'முட்டை உள்ளது (ஒவ்வாமை தரவுப்படி — கடையில் உறுதிசெய்யவும்)',
    productViewDetails: 'முழு விவரங்கள் & பொருட்கள் காண்க',

    cakeMessageTitle: 'கேக்கில் எழுதும் செய்தி (விருப்பம்)',
    cakeMessageEachHint: 'ஒவ்வொரு கேக்கிற்கும் தனி செய்தி (அதிகபட்சம் 30 எழுத்துகள்)',
    cakeMessagePlaceholder: 'எ.கா., பிறந்தநாள் வாழ்த்துக்கள்!',
    cakeMessageMaxChars: 'அதிகபட்சம் 30 எழுத்துகள்',
    cakeMessagePreviewLabel: 'கேக் செய்தி முன்னோட்டம்',
    cakeMessagePreviewEmpty: 'உங்கள் கேக் செய்தி முன்னோட்டம் இங்கே தோன்றும்',
    cakeUnitLabel: 'கேக்',
    cakeCandlesLabel: 'இலவச மர கத்தி மற்றும் பிறந்தநாள் மெழுகுவர்த்தி சேர்க்கவும்',

    cartTitle: 'பொருட்கள் கூடை',
    cartEmptyTitle: 'உங்கள் YOYO கூடை காலியாக உள்ளது',
    cartEmptySubtitle: 'எங்கள் புதிய 5-இன்-1 டார்ட் கேக்குகள் மற்றும் பிரௌனிகளைப் பாருங்கள்!',
    cartShopAllTreats: 'அனைத்து 27 வகைகளையும் பார்க்க',
    cartViewWishlist: 'விருப்பப் பட்டியல்',
    cartStepCart: 'பொருட்கள் கூடை',
    cartStepPickup: 'நேரில் பெறுதல்',
    cartStepPayment: 'பணம் & சரிபார்ப்பு',
    cartPickupStripTitle: 'கடையில் நேரில் பெறும் வசதி',
    cartPickupStripDesc: 'தினமும் புதிதாகத் தயாரிக்கப்படும் இனிப்புகள் கவுண்டரில் பெறத் தயாராக இருக்கும்.',
    cartFreshBadge: 'தினசரி புதிய தயாரிப்பு',
    cartSubtotalLabel: 'உப மொத்தம்',
    cartItemsTotal: 'பொருட்கள் மொத்தம்',
    cartPromoDiscount: 'தள்ளுபடி',
    cartPickupFeeLabel: 'நேரில் பெறுதல் கட்டணம்',
    cartFree: '₹0 (இலவசம்)',
    cartTotalToPay: 'செலுத்த வேண்டிய மொத்தம்:',
    cartProceedToBuy: 'வாங்க தொடரவும்',
    cartApplyPromoLabel: 'தள்ளுபடி குறியீட்டைப் பயன்படுத்துக',
    cartOneCodePerOrder: 'ஒரு ஆர்டருக்கு ஒரு குறியீடு மட்டுமே',
    cartPromoPlaceholder: 'குறியீட்டை உள்ளிடவும் (எ.கா. YOYO10)',
    cartApplyBtn: 'பயன்படுத்து',
    cartAppliedBtn: 'பயன்படுத்தப்பட்டது ✓',
    cartRemoveBtn: 'நீக்கு',
    cartValidOffersTitle: 'தற்போதைய சலுகைகள் (தொடவும்)',
    cartDelete: 'நீக்கு',
    cartSaveForLater: 'பின்னர் வாங்க சேமி',
    cartMoveToWishlist: 'விருப்பப் பட்டியலுக்கு மாற்று',
    cartClearAll: 'கூடையைக் காலி செய்',
    cartContinueShopping: 'தொடர்ந்து வாங்குக',
    cartOrderViaWhatsapp: 'வாட்ஸ்அப் வழியாக ஆர்டர் செய்க',

    checkoutBackToCart: 'கூடைக்குத் திரும்பு',
    checkoutTitle: 'நேரில் பெறும் ஆர்டர் செக்அவுட்',
    checkoutGuestBadge: 'விருந்தினர் ஆர்டர் (உள்நுழைவு தேவையில்லை)',
    checkoutOptionalSignIn: 'ஏற்கனவே கணக்கு உள்ளதா? உள்நுழையவும் (விருப்பம்)',
    checkoutStep1Title: 'நேரில் பெறும் இடத்தைத் தேர்ந்தெடுக்கவும்',
    checkoutStep1Subtitle: 'கேக் பெறும் கடையைத் தேர்ந்தெடுக்கவும்:',
    checkoutStep2Title: 'பெறும் தேதி மற்றும் நேரத்தைத் தேர்ந்தெடுக்கவும்',
    checkoutStep2Subtitle: 'நீங்கள் தேர்ந்தெடுத்த நேரத்திற்குப் புதிதாகத் தயாரிக்கப்படும்:',
    checkoutCollectionDate: 'பெறும் தேதி',
    checkoutStep3Title: 'வாடிக்கையாளர் விவரம், OTP & கேக் செய்திகள்',
    checkoutStep3Subtitle: 'பெயர் மற்றும் Firebase OTP சரிபார்க்கப்பட்ட கைபேசி எண்ணுடன் ஆர்டர் செய்க (உள்நுழைவு விருப்பம்):',
    checkoutFullName: 'உங்கள் முழு பெயர் *',
    checkoutPhoneNumber: 'கைபேசி எண் *',
    checkoutEmailOptional: 'மின்னஞ்சல் (விருப்பம்)',
    checkoutSendOtp: 'OTP அனுப்பு',
    checkoutResendOtp: 'OTP மீண்டும் அனுப்பு',
    checkoutOtpPlaceholder: '6 இலக்க OTP உள்ளிடவும்',
    checkoutVerifyOtp: 'OTP சரிபார்',
    checkoutPhoneVerifiedBadge: 'Firebase OTP மூலம் சரிபார்க்கப்பட்டது',
    checkoutOtpRequiredNotice: 'ஆர்டர் செய்வதற்கு முன் Firebase OTP மூலம் கைபேசி எண்ணைச் சரிபார்க்கவும்.',
    checkoutCakeNotesLabel: 'சிறப்பு பேக்கிங் / பேக்கிங் குறிப்புகள் (விருப்பம்)',
    checkoutStep4Title: 'பணம் செலுத்தும் முறை',
    checkoutStep4Subtitle: 'கட்டணம் செலுத்தும் முறையைத் தேர்ந்தெடுக்கவும்:',
    checkoutPayOnline: 'ஆன்லைன் கட்டணம் (UPI, கார்டுகள், நெட்பேங்கிங்)',
    checkoutPayOnlineDesc: 'Google Pay, PhonePe, Paytm மற்றும் கார்டுகள் மூலம் பாதுகாப்பான கட்டணம்.',
    checkoutPayCounter: 'கடையில் கேக் பெறும்போது செலுத்தவும்',
    checkoutPayCounterDesc: 'ஆன்லைனில் பதிவு செய்து கடையில் பணம் அல்லது UPI மூலம் செலுத்தலாம்.',
    checkoutSummaryTitle: 'ஆர்டர் சுருக்கம்',
    checkoutTermsText: 'தேர்ந்தெடுத்த நேரத்தில் கேக் பெறுவேன் மற்றும் கடையின் விதிமுறைகளை ஏற்கிறேன்.',
    checkoutConfirmPickupBtn: 'நேரில் பெறும் ஆர்டரை உறுதிசெய்',
    checkoutProcessingBtn: 'ஆர்டர் செயல்படுத்தப்படுகிறது...',

    confirmBadge: 'ஆர்டர் உறுதிசெய்யப்பட்டது',
    confirmHeading: 'உங்கள் ஆர்டர் உறுதிசெய்யப்பட்டது!',
    confirmTrackingHeading: 'ஆர்டர் நிலை & விவரங்கள்',
    confirmOrderNumberLabel: 'ஆர்டர் எண்:',
    confirmPickupDateLabel: 'பெறும் தேதி:',
    confirmPickupSlotLabel: 'பெறும் நேரம்:',
    confirmPaymentModeLabel: 'கட்டண முறை:',
    confirmSubtotalLabel: 'பொருட்கள் மொத்தம்:',
    confirmDiscountLabel: 'தள்ளுபடி',
    confirmTotalLabel: 'மொத்தத் தொகை:',
    confirmSendWhatsappBtn: 'வாட்ஸ்அப்பில் ஆர்டரை அனுப்பு',
    confirmWhatsappManualNote: 'கடைக்கு அனுப்ப உங்கள் ஆர்டர் விவரங்களுடன் வாட்ஸ்அப்பைத் திறக்க பொத்தானைத் தட்டவும். செய்தி தானாக அனுப்பப்படாது.',
    confirmGetDirections: 'வழி காட்டு',
    confirmViewMyOrders: 'என் ஆர்டர்களைப் பார்க்க',
    confirmBackHome: 'முகப்பிற்குச் செல்',
    confirmReorder: 'மீண்டும் ஆர்டர் செய்',
  },
};

export function getTranslations(language: Language): TranslationDictionary {
  return TRANSLATIONS[language] || TRANSLATIONS.en;
}

export function formatShortfallPrompt(
  language: Language,
  amountShort: number,
  code: string
): string {
  if (language === 'ta') {
    return `${code} பயன்படுத்த இன்னும் ₹${amountShort} சேர்க்கவும்`;
  }
  return `Add ₹${amountShort} more to use ${code}`;
}

export function formatPayAndConfirmLabel(
  language: Language,
  formattedTotal: string
): string {
  if (language === 'ta') {
    return `${formattedTotal} செலுத்தி உறுதிசெய்`;
  }
  return `Pay ${formattedTotal} & Confirm`;
}
