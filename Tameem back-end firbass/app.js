// ═══════════════════════════════════════════════════════════════
// app.js — الواجهة الأمامية | Firebase Firestore Backend
// ═══════════════════════════════════════════════════════════════

import { db } from './firebase-config.js';
import {
  collection, getDocs, addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

/* ===== Cart State ===== */
let cart = [];
window.selectedSizeByProduct = {};

/* ===== Site Settings ===== */
window.siteSettings = {
  deliveryFee: 0,
  siteLockType: null,
  siteLockUntil: null,
  deliveryLockUntil: null,
};

/* ===== Admin Reveal (10 clicks) ===== */
let adminClickCount = 0;
let adminClickTimer = null;

/* ===== DOM Ready ===== */
document.addEventListener('DOMContentLoaded', async () => {
  initSplashScreen();
  initNavbar();
  initCartDrawer();
  renderCartDrawer();
  updateCartBadge();
  window.initAdminReveal();
  window.initStarRating();
  window.initReviewForm();
  window.initOrderForm();
  window.initDeliveryToggle();
  await window.loadSettings();
  await window.loadCategories();
  window.loadProducts();
  window.loadOffers();
  window.loadReviews();
  initRouteHandler();
});

/* ===== Splash Screen ===== */
function initSplashScreen() {
  const splash = document.getElementById('splashScreen');
  if (!splash) return;
  setTimeout(() => {
    splash.classList.add('fade-out');
    setTimeout(() => { splash.style.display = 'none'; }, 600);
  }, 2500);
}

/* ===== Navbar Scroll ===== */
function initNavbar() {
  const navbar = document.getElementById('mainNavbar');
  window.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', window.scrollY > 60);
  });

  const navLinks = document.querySelectorAll('#categoryNavLinks a');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      navLinks.forEach(l => l.classList.remove('active'));
      link.classList.add('active');
      const filter = link.dataset.filter;
      if (filter) {
        e.preventDefault();
        window.location.hash = '#/products';
        filterProducts(filter);
      }
    });
  });
}

/* ===== Route Handler ===== */
function initRouteHandler() {
  window.onRouteChange = function (route) {
    const sections = document.querySelectorAll('.section[data-route]');
    sections.forEach(sec => sec.classList.remove('active'));
    let targetRoute = route || '/products';
    if (targetRoute === '/') targetRoute = '/products';
    const target = document.querySelector(`.section[data-route="${targetRoute}"]`);
    if (target) {
      target.classList.add('active');
    } else {
      const defaultSec = document.querySelector('.section[data-route="/products"]');
      if (defaultSec) defaultSec.classList.add('active');
    }
    const links = document.querySelectorAll('#categoryNavLinks a');
    links.forEach(l => l.classList.remove('active'));
    links.forEach(l => {
      if (l.getAttribute('href') === '#' + targetRoute) l.classList.add('active');
    });
    if (targetRoute === '/order') updateOrderSummary();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const hash = window.location.hash.replace('#', '') || '/products';
  window.onRouteChange(hash);
  window.addEventListener('hashchange', () => {
    const newHash = window.location.hash.replace('#', '') || '/products';
    if (window.onRouteChange) window.onRouteChange(newHash);
  });
}

/* ===== Cart Drawer ===== */
function initCartDrawer() {
  const toggleBtn = document.getElementById('cartToggleButton');
  const closeBtn = document.getElementById('cartClose');
  const drawer = document.getElementById('cartDrawer');
  toggleBtn.addEventListener('click', () => {
    drawer.classList.toggle('open');
    drawer.setAttribute('aria-hidden', !drawer.classList.contains('open'));
  });
  closeBtn.addEventListener('click', () => closeCartDrawer());
  document.addEventListener('click', (e) => {
    if (drawer.classList.contains('open') &&
      !drawer.contains(e.target) &&
      !toggleBtn.contains(e.target)) {
      closeCartDrawer();
    }
  });
}

function closeCartDrawer() {
  const drawer = document.getElementById('cartDrawer');
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
}
window.closeCartDrawer = closeCartDrawer;

/* ===== Product Size Helpers ===== */
function parseProductSizes(product) {
  const raw = typeof product.sizes === 'string' ? product.sizes : (Array.isArray(product.sizes) ? JSON.stringify(product.sizes) : '[]');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(item => String(item).toUpperCase()) : [];
  } catch { return []; }
}

function parseProductSizePrices(product) {
  const raw = typeof product.sizePrices === 'string' ? product.sizePrices : (typeof product.sizePrices === 'object' ? JSON.stringify(product.sizePrices) : '{}');
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function getSizePrice(product, size) {
  const sizePrices = parseProductSizePrices(product);
  if (size && sizePrices[String(size).toUpperCase()] !== undefined) {
    return Number(sizePrices[String(size).toUpperCase()]) || 0;
  }
  return Number(product.price) || 0;
}

function getSizeLabel(size) {
  if (size === 'S') return 'صغير';
  if (size === 'M') return 'متوسط';
  if (size === 'L') return 'كبير';
  return size;
}

window.selectProductSize = function (productId, size) {
  window.selectedSizeByProduct = { ...(window.selectedSizeByProduct || {}), [productId]: size };
  const productCard = document.querySelector(`[data-product-id="${productId}"]`);
  if (productCard) {
    const priceEl = productCard.querySelector('.product-card-price-value');
    if (priceEl) priceEl.textContent = getSizePrice(allProducts.find(item => String(item.id) === String(productId)), size);
    productCard.querySelectorAll('.product-size-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.size === size);
    });
  }
};

/* ===== Cart Logic ===== */
function addToCart(product, selectedSize = null) {
  const size = selectedSize || window.selectedSizeByProduct?.[product.id] || null;
  const price = getSizePrice(product, size);
  const existing = cart.find(item => String(item.id) === String(product.id) && item.size === size);
  if (existing) {
    existing.quantity += 1;
  } else {
    const itemName = size ? `${product.name} (${getSizeLabel(size)})` : product.name;
    cart.push({ id: product.id, name: itemName, price, image: product.image || 'logo.svg', quantity: 1, size });
  }
  renderCartDrawer();
  updateCartBadge();
  showToast(`تم إضافة "${product.name}" للسلة`);
}

function removeFromCart(productId, size = null) {
  cart = cart.filter(item => !(String(item.id) === String(productId) && item.size === size));
  renderCartDrawer();
  updateCartBadge();
}

function updateCartQuantity(productId, size, delta) {
  const item = cart.find(i => String(i.id) === String(productId) && i.size === size);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) { removeFromCart(productId, size); return; }
  renderCartDrawer();
  updateCartBadge();
}

function getCartSubtotal() {
  return cart.reduce((sum, item) => sum + (Number(item.price) * Number(item.quantity)), 0);
}

function getCartTotalCount() {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

function getCurrentDeliveryFee() {
  const deliveryRadio = document.getElementById('deliveryRadio');
  if (deliveryRadio && deliveryRadio.checked) return Number(window.siteSettings.deliveryFee) || 0;
  return 0;
}

function renderCartDrawer() {
  const body = document.getElementById('cartBody');
  const footer = document.getElementById('cartFooter');

  if (cart.length === 0) {
    body.innerHTML = '<p class="cart-empty-text">لا يوجد عناصر في السلة بعد.</p>';
    footer.classList.add('hidden');
  } else {
    footer.classList.remove('hidden');
    let html = '';
    cart.forEach(item => {
      const imgSrc = item.image || 'logo.svg';
      html += `
        <div class="cart-item">
          <img src="${imgSrc}" alt="${item.name}" class="cart-item-img" onerror="this.src='logo.svg'" />
          <div class="cart-item-info">
            <div class="cart-item-name">${item.name}</div>
            <div class="cart-item-price">${item.price} جنيه</div>
          </div>
          <div class="cart-item-controls">
            <button onclick="updateCartQuantity('${item.id}', ${item.size ? `'${item.size}'` : 'null'}, -1)" aria-label="تقليل">−</button>
            <span class="cart-item-qty">${item.quantity}</span>
            <button onclick="updateCartQuantity('${item.id}', ${item.size ? `'${item.size}'` : 'null'}, 1)" aria-label="زيادة">+</button>
            <button class="cart-item-remove" onclick="removeFromCart('${item.id}', ${item.size ? `'${item.size}'` : 'null'})" aria-label="حذف">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </div>
      `;
    });
    body.innerHTML = html;
  }

  const subtotal = Number(getCartSubtotal());
  const deliveryFee = Number(getCurrentDeliveryFee());
  const isDelivery = !!document.getElementById('deliveryRadio')?.checked;
  const total = subtotal + deliveryFee;

  document.getElementById('cartSubtotal').textContent = subtotal;
  document.getElementById('cartDelivery').textContent = deliveryFee;
  document.getElementById('cartTotal').textContent = total;

  const deliveryRow = document.getElementById('cartDeliveryRow');
  if (deliveryRow) deliveryRow.style.display = (isDelivery && deliveryFee > 0) ? '' : 'none';
}

function updateCartBadge() {
  const badge = document.getElementById('cartBadge');
  const count = getCartTotalCount();
  if (badge) {
    badge.textContent = count;
    badge.classList.toggle('hidden', count === 0);
  }
}

/* ===== Settings & Lock — Firebase ===== */
async function loadSettings() {
  try {
    const settingsRef = collection(db, 'settings');
    const snap = await getDocs(settingsRef);
    const data = {};
    snap.forEach(docSnap => { data[docSnap.id] = docSnap.data().value; });

    window.siteSettings = {
      deliveryFee: data.deliveryFee || 0,
      siteLockType: data.siteLockType || null,
      siteLockUntil: data.siteLockUntil || null,
      deliveryLockUntil: data.deliveryLockUntil || null,
    };
    checkSiteLock();
  } catch (err) {
    console.log('Could not load settings:', err.message);
  }
}

window.siteCategories = [];
async function loadCategories() {
  try {
    const snap = await getDocs(collection(db, 'categories'));
    window.siteCategories = snap.docs.map(d => d.id);
  } catch (err) {
    console.log('Could not load categories:', err.message);
  }
}

function checkSiteLock() {
  const settings = window.siteSettings || {};
  const now = new Date();
  const maintenanceScreen = document.getElementById('maintenanceScreen');
  const maintenanceMessage = document.getElementById('maintenanceMessage');
  const deliveryRadio = document.getElementById('deliveryRadio');
  const pickupRadio = document.getElementById('pickupRadio');
  const msg = document.getElementById('deliveryDisabledMsg');

  const fullLockActive = settings.siteLockType === 'full' && (!settings.siteLockUntil || new Date(settings.siteLockUntil) > now);
  const deliveryLockActive = settings.siteLockType === 'delivery' && (!settings.deliveryLockUntil || new Date(settings.deliveryLockUntil) > now);

  if (fullLockActive) {
    document.body.classList.add('site-locked');
    if (maintenanceScreen) maintenanceScreen.classList.remove('hidden');
    if (maintenanceMessage) {
      maintenanceMessage.textContent = settings.siteLockUntil
        ? 'نأسف للإزعاج، الموقع مغلق حالياً حتى ' + new Date(settings.siteLockUntil).toLocaleString('ar-EG')
        : 'نأسف للإزعاج، الموقع مغلق حالياً بطلب من الإدارة.';
    }
    return;
  }

  document.body.classList.remove('site-locked');
  if (maintenanceScreen) maintenanceScreen.classList.add('hidden');

  if (deliveryLockActive) {
    if (deliveryRadio) deliveryRadio.disabled = true;
    if (pickupRadio) pickupRadio.checked = true;
    if (msg) msg.classList.remove('hidden');
    window.handleDeliveryTypeChange?.('pickup');
    return;
  }

  if (deliveryRadio) deliveryRadio.disabled = false;
  if (pickupRadio) pickupRadio.disabled = false;
  if (msg) msg.classList.add('hidden');
  window.handleDeliveryTypeChange?.(document.querySelector('input[name="deliveryType"]:checked')?.value || 'delivery');
}

/* ===== Products — Firebase ===== */
let allProducts = [];

function normalizeCategory(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, '-');
}

async function loadProducts() {
  const grid = document.getElementById('productsGrid');
  if (grid) grid.innerHTML = '<div class="loading">جاري تحميل الأصناف...</div>';

  try {
    const snap = await getDocs(collection(db, 'products'));
    allProducts = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const cat = String(a.category || '').localeCompare(String(b.category || ''), 'ar');
        return cat !== 0 ? cat : String(a.name || '').localeCompare(String(b.name || ''), 'ar');
      });
    renderProducts(allProducts);
    buildCategoryFilters(allProducts);
  } catch (err) {
    if (grid) grid.innerHTML = '<div class="loading">تعذر تحميل الأصناف. حاول مرة أخرى.</div>';
    console.error('Products error:', err);
  }
}

function renderProducts(products) {
  const grid = document.getElementById('productsGrid');
  if (!products || products.length === 0) {
    grid.innerHTML = '<div class="loading">لا توجد أصناف حالياً.</div>';
    return;
  }
  let html = '';
  products.forEach((product, index) => {
    const imgSrc = product.image || 'logo.svg';
    const isAvailable = Number(product.available) !== 0 && product.available !== false && product.available !== '0';
    const unavailableClass = isAvailable ? '' : 'product-card-unavailable';
    const delay = index * 0.08;
    const sizeOptions = parseProductSizes(product);
    const selectedSize = window.selectedSizeByProduct?.[product.id] || sizeOptions[0] || null;
    if (sizeOptions.length && !window.selectedSizeByProduct?.[product.id]) {
      window.selectedSizeByProduct = { ...(window.selectedSizeByProduct || {}), [product.id]: selectedSize };
    }
    const priceValue = selectedSize ? getSizePrice(product, selectedSize) : Number(product.price) || 0;
    const sizePriceLabel = sizeOptions.length
      ? sizeOptions.map(size => `${getSizeLabel(size)}: ${getSizePrice(product, size)} جنيه`).join(' - ')
      : `${Number(product.price) || 0} جنيه`;

    html += `
    <div class="product-card ${unavailableClass}" data-product-id="${product.id}" style="animation-delay: ${delay}s">
      <div class="product-card-img-wrapper">
        <img src="${imgSrc}" alt="${product.name}" class="product-card-img" onerror="this.src='logo.svg'" />
      </div>
      <div class="product-card-body">
        <div class="product-card-name">${product.name}</div>
        <div class="product-card-desc">${product.description || ''}</div>
        ${sizeOptions.length ? `<div class="product-size-summary">السعر: ${sizePriceLabel}</div>` : ''}
        <div class="product-card-footer">
          <div class="product-card-price"><span class="product-card-price-value">${priceValue}</span> <span>جنيه</span></div>
          ${sizeOptions.length ? `<div class="product-size-options">${sizeOptions.map(size => `<button type="button" class="product-size-pill ${selectedSize === size ? 'active' : ''}" data-size="${size}" onclick="window.selectProductSize('${product.id}', '${size}')">${getSizeLabel(size)} · ${getSizePrice(product, size)} ج</button>`).join('')}</div>` : ''}
          <button class="add-to-cart-btn" onclick="addToCartById('${product.id}')" ${!isAvailable ? 'disabled' : ''}>
            ${isAvailable ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle; margin-left: 4px;"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg> أضف للسلة' : 'نفذت الكمية مؤقتاً ⏳'}
          </button>
        </div>
      </div>
    </div>
  `;
  });
  grid.innerHTML = html;
}

function addToCartById(id) {
  const product = allProducts.find(p => String(p.id) === String(id));
  if (product) addToCart(product, window.selectedSizeByProduct?.[product.id] || null);
}
window.addToCartById = addToCartById;

function buildCategoryFilters(products) {
  const container = document.getElementById('productFilters');
  if (!container) return;
  const labelMap = { all: 'كل الأكلات', crepes: 'كريبات', sandwiches: 'سندوتشات', drinks: 'مشروبات', desserts: 'حلويات' };
  let categoriesList = window.siteCategories && window.siteCategories.length > 0
    ? window.siteCategories
    : [...new Set(products.map(p => p.category).filter(Boolean))];
  const items = ['all', ...categoriesList.sort((a, b) => a.localeCompare(b, 'ar'))];
  let html = '';
  items.forEach(cat => {
    if (cat === 'all') { html += '<button class="active" type="button" data-filter="all" onclick="filterProducts(\'all\')">كل الأكلات</button>'; return; }
    const label = labelMap[cat] || cat;
    html += `<button type="button" data-filter="${cat}" onclick="filterProducts('${cat}')">${label}</button>`;
  });
  container.innerHTML = html;
}

function filterProducts(category) {
  const normalizedTarget = normalizeCategory(category || 'all');
  let filtered = normalizedTarget !== 'all'
    ? allProducts.filter(p => normalizeCategory(p.category) === normalizedTarget)
    : allProducts;
  renderProducts(filtered);
  document.querySelectorAll('#productFilters button').forEach(btn => {
    const btnFilter = normalizeCategory(btn.dataset.filter || btn.textContent);
    btn.classList.toggle('active', btnFilter === normalizedTarget || (normalizedTarget === 'all' && (btnFilter === 'all' || btn.textContent.includes('كل الأكلات'))));
  });
  document.querySelectorAll('#categoryNavLinks a[data-filter]').forEach(link => {
    link.classList.toggle('active', normalizeCategory(link.dataset.filter) === normalizedTarget);
  });
}
window.filterProducts = filterProducts;

/* ===== Offers — Firebase ===== */
async function loadOffers() {
  const grid = document.getElementById('offersGrid');
  try {
    const snap = await getDocs(collection(db, 'offers'));
    const offers = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(o => o.active === true || o.active === 1 || o.active === '1')
      .sort((a, b) => {
        const aTime = a.createdAt?.toDate?.() || new Date(a.createdAt || 0);
        const bTime = b.createdAt?.toDate?.() || new Date(b.createdAt || 0);
        return bTime - aTime;
      });
    renderOffers(offers);
  } catch (err) {
    if (grid) grid.innerHTML = '<div class="no-offers-msg">لا توجد عروض حالياً</div>';
    console.error('Offers error:', err);
  }
}

function renderOffers(offers) {
  const grid = document.getElementById('offersGrid');
  if (!offers || offers.length === 0) {
    grid.innerHTML = '<div class="no-offers-msg">لا توجد عروض حالياً</div>';
    return;
  }
  let html = '';
  offers.forEach((offer, index) => {
    const delay = index * 0.1;
    html += `
    <div class="offer-card" style="animation-delay: ${delay}s">
      <span class="offer-card-badge">عرض خاص</span>
      <div class="offer-card-img-wrapper">
        <img src="${offer.image || 'logo.svg'}" alt="${offer.title}" class="offer-card-img" onerror="this.src='logo.svg'" />
      </div>
      <h3>${offer.title || offer.name || 'عرض مميز'}</h3>
      <p class="offer-card-desc">${offer.description || ''}</p>
      <div class="offer-card-prices">
        ${offer.originalPrice ? `<span class="offer-original-price">${offer.originalPrice} جنيه</span>` : ''}
        <span class="offer-price">${offer.offerPrice || offer.price || ''} <span>جنيه</span></span>
      </div>
    </div>
  `;
  });
  grid.innerHTML = html;
}

/* ===== Reviews — Firebase ===== */
async function loadReviews() {
  const grid = document.getElementById('reviewsGrid');
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    const reviews = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const aTime = a.createdAt?.toDate?.() || new Date(a.createdAt || 0);
        const bTime = b.createdAt?.toDate?.() || new Date(b.createdAt || 0);
        return bTime - aTime;
      });
    renderReviews(reviews);
  } catch (err) {
    if (grid) grid.innerHTML = '<div class="no-reviews-msg">لا توجد تقييمات حالياً</div>';
    console.error('Reviews error:', err);
  }
}

function renderReviews(reviews) {
  const grid = document.getElementById('reviewsGrid');
  if (!reviews || reviews.length === 0) {
    grid.innerHTML = '<div class="no-reviews-msg">لا توجد تقييمات حالياً. كن أول من يشارك رأيه!</div>';
    return;
  }
  let html = '';
  reviews.forEach((review, index) => {
    const delay = index * 0.08;
    const rating = review.rating || 0;
    let starsHtml = '';
    for (let i = 1; i <= 5; i++) {
      starsHtml += i <= rating ? '<span class="star-filled">★</span>' : '<span class="star-empty">★</span>';
    }
    const createdAt = review.createdAt?.toDate ? review.createdAt.toDate() : (review.createdAt ? new Date(review.createdAt) : null);
    const dateStr = createdAt ? createdAt.toLocaleDateString('ar-EG') : '';
    html += `
    <div class="review-card" style="animation-delay: ${delay}s">
      <div class="review-card-header">
        <span class="review-card-name">${review.name || 'مجهول'}</span>
        <span class="review-card-date">${dateStr}</span>
      </div>
      <div class="review-card-stars">${starsHtml}</div>
      <p class="review-card-text">${review.text || review.comment || ''}</p>
    </div>
  `;
  });
  grid.innerHTML = html;
}

/* ===== Star Rating ===== */
function initStarRating() {
  const starContainer = document.getElementById('starRating');
  const ratingInput = document.getElementById('reviewRating');
  if (!starContainer || !ratingInput) return;
  const stars = starContainer.querySelectorAll('.star');
  const updateStars = (value) => {
    const safeValue = Math.max(0, Math.min(5, Number(value) || 0));
    ratingInput.value = safeValue;
    stars.forEach(star => {
      const starValue = Number(star.dataset.value) || 0;
      const active = starValue <= safeValue;
      star.classList.toggle('active', active);
      star.setAttribute('aria-pressed', active ? 'true' : 'false');
      star.style.color = '';
    });
  };
  stars.forEach(star => {
    star.setAttribute('tabindex', '0');
    star.setAttribute('role', 'button');
    const applyPreview = (value) => {
      stars.forEach(s => { s.style.color = (Number(s.dataset.value) || 0) <= value ? 'var(--accent-soft)' : ''; });
    };
    star.addEventListener('click', () => updateStars(star.dataset.value));
    star.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); updateStars(star.dataset.value); }
    });
    star.addEventListener('mouseenter', () => applyPreview(Number(star.dataset.value) || 0));
    star.addEventListener('mouseleave', () => updateStars(ratingInput.value || 0));
  });
  updateStars(ratingInput.value || 0);
}

/* ===== Review Form — Firebase ===== */
function initReviewForm() {
  const form = document.getElementById('reviewForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const messageEl = document.getElementById('reviewMessage');
    const name = document.getElementById('reviewName').value.trim();
    const rating = parseInt(document.getElementById('reviewRating').value);
    const text = document.getElementById('reviewText').value.trim();

    if (!name) { showFormMessage(messageEl, 'من فضلك أدخل اسمك', 'error'); return; }
    if (rating < 1) { showFormMessage(messageEl, 'من فضلك اختار تقييم', 'error'); return; }
    if (!text) { showFormMessage(messageEl, 'من فضلك اكتب رأيك', 'error'); return; }
    const wordCount = text.split(/\s+/).filter(w => w.length > 0).length;
    if (wordCount > 150) { showFormMessage(messageEl, 'الرأي يجب ألا يتعدى 150 كلمة', 'error'); return; }

    try {
      await addDoc(collection(db, 'reviews'), {
        name, rating, text,
        createdAt: serverTimestamp()
      });
      showFormMessage(messageEl, 'تم إرسال تقييمك بنجاح! شكراً لك', 'success');
      form.reset();
      document.querySelectorAll('#starRating .star').forEach(s => s.classList.remove('active'));
      document.getElementById('reviewRating').value = 0;
      initStarRating();
      loadReviews();
    } catch (err) {
      showFormMessage(messageEl, 'حدث خطأ. حاول مرة أخرى.', 'error');
      console.error('Review submit error:', err);
    }
  });
}

/* ===== Order Form — Firebase ===== */
function initOrderForm() {
  const form = document.getElementById('orderForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const messageEl = document.getElementById('orderMessage');
    const name = document.getElementById('orderName').value.trim();
    const phone = document.getElementById('orderPhone').value.trim();
    const address = document.getElementById('orderAddress').value.trim();
    const city = document.getElementById('orderCity')?.value.trim() || 'أبشواي';
    const notes = document.getElementById('orderNotes')?.value.trim() || '';
    const deliveryType = document.querySelector('input[name="deliveryType"]:checked').value;

    if (!name) { showFormMessage(messageEl, 'من فضلك أدخل اسمك', 'error'); return; }
    if (!phone || !/^[0-9]{10,11}$/.test(phone)) { showFormMessage(messageEl, 'من فضلك أدخل رقم تليفون صحيح (10 أو 11 رقم)', 'error'); return; }
    if (deliveryType === 'delivery' && !address) { showFormMessage(messageEl, 'من فضلك أدخل عنوان التوصيل', 'error'); return; }
    if (cart.length === 0) { showFormMessage(messageEl, 'السلة فارغة. أضف أصناف أولاً.', 'error'); return; }

    const subtotal = Number(getCartSubtotal());
    const deliveryFee = deliveryType === 'delivery' ? (Number(window.siteSettings.deliveryFee) || 0) : 0;
    const totalAmount = subtotal + deliveryFee;

    try {
      await addDoc(collection(db, 'orders'), {
        name, phone,
        address: deliveryType === 'delivery' ? address : 'استلام من المطعم',
        city, deliveryType, deliveryFee, totalAmount,
        cartItems: JSON.stringify(cart),
        notes,
        status: 'new',
        archived: false,
        createdAt: serverTimestamp(),
        archivedAt: null
      });

      showFormMessage(messageEl, 'تم إرسال طلبك بنجاح! سنتواصل معك قريباً', 'success');
      form.reset();
      cart = [];
      renderCartDrawer();
      updateCartBadge();
      showToast('سيصل طلبك خلال 40 دقيقة');
    } catch (err) {
      showFormMessage(messageEl, err.message || 'حدث خطأ في إرسال الطلب. حاول مرة أخرى.', 'error');
      console.error('Order submit error:', err);
    }
  });
}

/* ===== Delivery Toggle ===== */
function initDeliveryToggle() {
  const deliveryRadio = document.getElementById('deliveryRadio');
  const pickupRadio = document.getElementById('pickupRadio');
  if (deliveryRadio) deliveryRadio.addEventListener('change', () => handleDeliveryTypeChange('delivery'));
  if (pickupRadio) pickupRadio.addEventListener('change', () => handleDeliveryTypeChange('pickup'));
}

function handleDeliveryTypeChange(type) {
  const locationFields = document.getElementById('locationFields');
  const addressLabel = document.getElementById('addressLabel');
  const addressField = document.getElementById('orderAddress');
  const cityField = document.getElementById('orderCity');
  if (type === 'pickup') {
    if (locationFields) locationFields.classList.add('address-disabled');
    if (addressLabel) addressLabel.classList.add('address-disabled');
    if (addressField) {
      addressField.disabled = true;
      addressField.removeAttribute('required');
    }
    if (cityField) cityField.removeAttribute('required');
  } else {
    if (locationFields) locationFields.classList.remove('address-disabled');
    if (addressLabel) addressLabel.classList.remove('address-disabled');
    if (addressField) {
      addressField.disabled = false;
      addressField.setAttribute('required', '');
    }
    if (cityField) cityField.setAttribute('required', '');
  }
  updateOrderSummary();
  renderCartDrawer();
}

function updateOrderSummary() {
  const deliveryType = document.querySelector('input[name="deliveryType"]:checked');
  const type = deliveryType ? deliveryType.value : 'delivery';
  const isDelivery = type === 'delivery';
  const deliveryFee = isDelivery ? (Number(window.siteSettings.deliveryFee) || 0) : 0;
  const subtotal = Number(getCartSubtotal());
  const total = subtotal + deliveryFee;

  const orderSubtotal = document.getElementById('orderSubtotal');
  const orderDeliveryFee = document.getElementById('orderDeliveryFee');
  const orderDeliveryRow = document.getElementById('orderDeliveryRow');
  const orderTotal = document.getElementById('orderTotal');
  const orderItemsSummary = document.getElementById('orderItemsSummary');

  if (orderSubtotal) orderSubtotal.textContent = subtotal;
  if (orderDeliveryFee) orderDeliveryFee.textContent = deliveryFee;
  if (orderTotal) orderTotal.textContent = total;
  if (orderDeliveryRow) orderDeliveryRow.style.display = (isDelivery && deliveryFee > 0) ? '' : 'none';

  if (orderItemsSummary) {
    if (cart.length === 0) {
      orderItemsSummary.innerHTML = '<p style="color: var(--muted); text-align: center; padding: 12px 0;">السلة فارغة</p>';
    } else {
      let itemsHtml = '';
      cart.forEach(item => {
        itemsHtml += `<div class="order-item-row"><span>${item.name} × ${item.quantity}</span><span>${Number(item.price) * Number(item.quantity)} جنيه</span></div>`;
      });
      orderItemsSummary.innerHTML = itemsHtml;
    }
  }
}

/* ===== Admin Reveal ===== */
function initAdminReveal() {
  const cartBtn = document.getElementById('cartToggleButton');
  const adminBtn = document.getElementById('adminRevealButton');
  if (!cartBtn || !adminBtn) return;
  cartBtn.addEventListener('dblclick', (e) => { e.stopPropagation(); });
  let rapidClicks = 0;
  let rapidTimer = null;
  cartBtn.addEventListener('click', () => {
    rapidClicks++;
    clearTimeout(rapidTimer);
    rapidTimer = setTimeout(() => { rapidClicks = 0; }, 3000);
    if (rapidClicks >= 10) {
      adminBtn.classList.remove('hidden');
      showToast('تم فتح لوحة الأدمن');
      rapidClicks = 0;
    }
  });
}

/* ===== Toast Notification ===== */
function showToast(message, duration = 3000) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  requestAnimationFrame(() => { toast.classList.add('show'); });
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, duration);
}

/* ===== Form Message Helper ===== */
function showFormMessage(el, message, type) {
  if (!el) return;
  el.textContent = message;
  el.className = `form-message ${type}`;
  if (type === 'success') {
    setTimeout(() => { el.textContent = ''; el.className = 'form-message'; }, 5000);
  }
}

/* ===== Make functions globally accessible ===== */
window.addToCart = addToCart;
window.removeFromCart = removeFromCart;
window.updateCartQuantity = updateCartQuantity;
window.updateCartBadge = updateCartBadge;
window.loadSettings = loadSettings;
window.loadCategories = loadCategories;
window.checkSiteLock = checkSiteLock;
window.loadProducts = loadProducts;
window.renderProducts = renderProducts;
window.buildCategoryFilters = buildCategoryFilters;
window.filterProducts = filterProducts;
window.addToCartById = addToCartById;
window.loadOffers = loadOffers;
window.loadReviews = loadReviews;
window.initStarRating = initStarRating;
window.initReviewForm = initReviewForm;
window.initOrderForm = initOrderForm;
window.initDeliveryToggle = initDeliveryToggle;
window.initAdminReveal = initAdminReveal;
window.updateOrderSummary = updateOrderSummary;
window.handleDeliveryTypeChange = handleDeliveryTypeChange;