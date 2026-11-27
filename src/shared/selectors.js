/**
 * selectors.js — the ONLY place that knows what the websites look like.
 *
 * When Myntra or PhonePe change their pages, fix it here. Buttons are found by
 * their visible text wherever possible, because text changes far less often
 * than CSS class names.
 *
 * - `texts`    : visible labels, compared case-insensitively
 * - `selector` : CSS selector (lists are tried left to right)
 *
 * Myntra serves a separate mobile site to phones. Its product page has no
 * stable markup, so product details come from Myntra's JSON API (`api` below),
 * which both sites use. The bag page is shared, with "Revamp" class names on mobile.
 */
self.MGA = self.MGA || {};

MGA.SELECTORS = {
  // Myntra's own JSON endpoints, the same for the desktop and the mobile site.
  api: {
    product: (productId) => `/gateway/v2/product/${productId}`,                      // name, prices, attributes
    offers: (productId, sellerPartnerId) => `/gateway/v2/product/${productId}/offers/${sellerPartnerId}`, // best coupon price
    bag: '/gateway/v1/cart/default',                                                 // bag contents with quantities
  },

  product: {
    title: ['h1.pdp-title', 'h1.pdp-name'],                 // brand + product name
    details: ['.pdp-product-description-content', '.index-tableContainer', '.pdp-productDescriptorsContainer'],
    price: ['.pdp-price strong', '.pdp-price'],             // selling price: after Myntra's discount, before coupons
    offer: '.pdp-offers-offer',                             // first box under "BEST OFFERS"; loads after the page
    bestPrice: '.pdp-offers-price',                         // "Rs. 687" in "Best Price: Rs. 687" — only when a coupon applies
    couponCode: '.pdp-offers-boldText',                     // "SPL10" in "Coupon code: SPL10"
    sizeButtons: '.size-buttons-size-button',
    selectedSizeButton: '.size-buttons-size-button-selected',
    addToBagTexts: ['ADD TO BAG'],
    addedToBagTexts: ['GO TO BAG'],                         // the button label after adding
    similarProductButton: '[data-testid="Add to Bag"]',     // mobile: "Add to Bag" on similar-product cards — never ours
  },

  cart: {
    // One product row in the bag (desktop, mobile). Exact class names on purpose:
    // [class*="itemContainer-base-item"] also matched …-itemLeft, …-itemRight, …-itemLink.
    item: '.itemContainer-base-item, .itemContainerRevamp-base-item',
    itemLink: 'a[href*="/buy"]',                            // product link in a row; its URL holds the product id
    itemRemoveIcon: ['[data-testid="cart-item-remove"]', '[class*="itemContainer-base-closeIcon"]', '[class*="closeIcon"]'],
    moveToWishlistButton: '[data-testid="cart-item-move-to-wishlist"]', // inside the remove dialog
    moveToWishlistTexts: ['MOVE TO WISHLIST'],              // same button, by its label
    itemQuantity: '[data-testid="cart-item-qty-value"]',    // "Qty: 1" on a product row
    // Desktop: the coupon area is several sibling boxes (heading, content…), so the
    // "Apply"/"Edit" button is looked for anywhere inside any of them.
    couponSection: '[class*="coupons-base"]',
    couponOpenTexts: ['APPLY', 'EDIT'],                     // "EDIT" when a coupon is already applied
    couponWindow: ['[class*="couponsForm-base"]', '[class*="modal-base-modal"]'],
    couponRow: '[class*="coupon-base-validCouponContainer"]', // one usable coupon in the window
    couponCheckbox: '[class*="coupon-base-customCheckbox"]',  // its tick box (not an <input>)
    couponTicked: '[class*="coupon-base-labelChecked"], [class*="coupon-base-selectedCheckboxIcon"], input:checked',
    couponWindowApplyTexts: ['APPLY'],
    couponWindowClose: ['[class*="modal-base-cancelIcon"]', '[class*="cancelIcon"]', '[class*="closeIcon"]'],
    // Mobile site: recommended coupons are listed inline in the bag, each with its own button.
    mobileCouponSection: '#couponsListHeader',
    mobileCouponButton: '[class*="couponListRevamp-base-couponButton"]',
    mobileCouponApplyTexts: ['APPLY'],                      // signed out it says "Login to Avail" — never clicked
    noCouponOffersText: 'No recommended offers available',
    priceBlock: '#priceBlock',
    couponDiscountLabelTexts: ['Coupon Discount'],          // row shows "Apply Coupon" until a coupon is applied
    totalAmountLabelTexts: ['Total Amount'],
    placeOrderTexts: ['PLACE ORDER'],
  },

  address: { continueTexts: ['CONTINUE'] },                 // same on the mobile site

  payment: {
    upiOption: '#upi',                                      // "UPI (Pay via any App)", desktop and mobile
    upiTexts: ['UPI (Pay via any App)'],                    // same, by label (exact: offers also mention "UPI")
    scanAndPayTexts: ['Scan & Pay'],
    optionContainer: 'label, li, div',                      // the box around a payment option's label
    optionRadio: 'input[type="radio"]',                     // its radio button, clicked when present                        // desktop only; the mobile site has none
    payNowTexts: ['PAY NOW'],
    recommendedSection: '[data-testid="payment-recommended-section"]', // has its own "Pay Now" for a suggested app — never ours
  },

  // Verified against the live PhonePe page (mercury-t2.phonepe.com/transact/pgv3).
  gateway: {
    cardOptionTexts: ['Debit/Credit Card'],
    cardNumber: '#card-number',
    cardName: '#card-name',
    cardExpiry: '#card-validity',                           // expects MM/YY
    cardCvv: '#card-cvv',
    proceedButton: '#proceed-btn',
    totalLabelTexts: ['Total'],
  },
};
