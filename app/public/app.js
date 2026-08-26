// Shared storefront logic — intentionally client-side/localStorage only, no backend.
// Two seeded defects for the agent to find, left undocumented in this file on purpose:
// (1) a case-sensitive coupon match, (2) a missing alt attribute on one product image.

const PRODUCTS = [
  { id: "p1", name: "Trail Runner Jacket", price: 89.0, alt: "Trail Runner Jacket, teal, packable" },
  { id: "p2", name: "Canvas Tote", price: 24.0, alt: "" },
  { id: "p3", name: "Insulated Bottle", price: 32.0, alt: "Insulated steel bottle, 750ml" },
];

const COUPONS = { SAVE10: 0.1, SAVE20: 0.2 };

function getCart() {
  return JSON.parse(localStorage.getItem("argus_cart") || "[]");
}

function setCart(items) {
  localStorage.setItem("argus_cart", JSON.stringify(items));
}

function addToCart(productId) {
  const cart = getCart();
  const existing = cart.find((line) => line.productId === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ productId, qty: 1 });
  }
  setCart(cart);
}

function cartLines() {
  return getCart().map((line) => ({
    ...line,
    product: PRODUCTS.find((p) => p.id === line.productId),
  }));
}

function cartSubtotal() {
  return cartLines().reduce((sum, line) => sum + line.product.price * line.qty, 0);
}

function applyCoupon(code) {
  const discountRate = COUPONS[code] ?? 0; // exact-match only — lowercase input silently yields 0
  const subtotal = cartSubtotal();
  return { valid: discountRate > 0, discount: subtotal * discountRate };
}

window.Argus = { PRODUCTS, getCart, setCart, addToCart, cartLines, cartSubtotal, applyCoupon };
