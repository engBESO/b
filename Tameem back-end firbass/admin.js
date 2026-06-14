// ═══════════════════════════════════════════════════════════════
// admin.js — لوحة الأدمن | Firebase Firestore + Storage Backend
// ═══════════════════════════════════════════════════════════════

import { db, storage } from './firebase-config.js';
import {
  collection, getDocs, addDoc, updateDoc, deleteDoc,
  doc, setDoc, getDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  ref as storageRef, uploadString, getDownloadURL, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// ─── DOM Refs ────────────────────────────────────────────────────────────────

const loginSection = document.getElementById('loginSection');
const dashboardSection = document.getElementById('dashboardSection');
const adminLoginForm = document.getElementById('adminLoginForm');
const adminPasswordInput = document.getElementById('adminPassword');
const adminLoginMessage = document.getElementById('adminLoginMessage');
const adminLogout = document.getElementById('adminLogout');
const productForm = document.getElementById('productForm');
const productIdInput = document.getElementById('productId');
const productName = document.getElementById('productName');
const productPrice = document.getElementById('productPrice');
const productCategory = document.getElementById('productCategory');
const productImageFile = document.getElementById('productImageFile');
const sizePriceS = document.getElementById('sizePriceS');
const sizePriceM = document.getElementById('sizePriceM');
const sizePriceL = document.getElementById('sizePriceL');
const productFormMessage = document.getElementById('productFormMessage');
const productList = document.getElementById('productList');
const ordersList = document.getElementById('ordersList');
const archiveList = document.getElementById('archiveList');
const categoryForm = document.getElementById('categoryForm');
const categoryNameInput = document.getElementById('categoryName');
const categoryFormMessage = document.getElementById('categoryFormMessage');
const categoryList = document.getElementById('categoryList');
const tabButtons = document.querySelectorAll('.admin-tab-button');
const adminSections = document.querySelectorAll('.admin-section');

let isLoggedIn = false;
let orderPolling = null;
let archivePage = 1;
const archiveLimit = 10;
let lastActiveOrderCount = null;

// ─── Audio notification ───────────────────────────────────────────────────────

function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime + i * 0.3);
      osc.frequency.setValueAtTime(950, ctx.currentTime + i * 0.3 + 0.1);
      osc.frequency.setValueAtTime(800, ctx.currentTime + i * 0.3 + 0.2);
      gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.3 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.3);
      osc.stop(ctx.currentTime + i * 0.3 + 0.25);
    }
  } catch (e) { console.error('Audio play error:', e); }
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}

function showOrderNotification(count) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('طلب جديد! 🛒', { body: `لديك ${count} طلبات جديدة بانتظار التأكيد`, icon: 'logo.svg' });
  }
}

// ─── Image helpers ────────────────────────────────────────────────────────────

let productImageBase64 = '';
let offerImageBase64 = '';

async function uploadBase64Image(base64Str, path) {
  if (!base64Str || !base64Str.startsWith('data:image/')) return base64Str;
  try {
    const imageRef = storageRef(storage, path);
    await uploadString(imageRef, base64Str, 'data_url');
    return await getDownloadURL(imageRef);
  } catch (err) {
    console.error('Image upload error:', err);
    return base64Str;
  }
}

// ─── Category helpers ─────────────────────────────────────────────────────────

let adminCategories = [];

function categoryLabel(category) {
  if (category === 'crepes') return 'كريبات';
  if (category === 'sandwiches') return 'سندوتشات';
  return category;
}

async function loadAdminCategories() {
  try {
    const snap = await getDocs(collection(db, 'categories'));
    adminCategories = snap.docs.map(d => d.id);
    renderCategoryOptions();
    renderCategoryList();
  } catch (err) { console.error('Failed to load categories:', err); }
}

function renderCategoryOptions() {
  if (!productCategory) return;
  productCategory.innerHTML = adminCategories
    .map(cat => `<option value="${cat}">${categoryLabel(cat)}</option>`)
    .join('');
}

function renderCategoryList() {
  if (!categoryList) return;
  if (!adminCategories.length) {
    categoryList.innerHTML = `<div class="loading">لا توجد أصناف مسجلة.</div>`;
    return;
  }
  categoryList.innerHTML = adminCategories.map(cat => `
    <div class="order-item">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <h4 style="margin: 0;">${categoryLabel(cat)}</h4>
        <button class="button secondary" style="padding: 6px 14px; margin: 0; width: auto;" type="button" onclick="deleteCategory('${cat}')">حذف</button>
      </div>
    </div>
  `).join('');
}

window.deleteCategory = async (catName) => {
  if (!confirm(`هل أنت متأكد من حذف قسم "${categoryLabel(catName)}"؟`)) return;
  try {
    await deleteDoc(doc(db, 'categories', catName));
    await loadAdminCategories();
    if (categoryFormMessage) { categoryFormMessage.textContent = 'تم حذف الصنف بنجاح.'; setTimeout(() => { categoryFormMessage.textContent = ''; }, 3000); }
  } catch (error) { console.error('Delete category error:', error); }
};

// ─── Auth ──────────────────────────────────────────────────────────────────────

function getAuthToken() { return localStorage.getItem('adminLoggedIn'); }
function saveAuthToken() { localStorage.setItem('adminLoggedIn', 'true'); }
function clearAuthToken() { localStorage.removeItem('adminLoggedIn'); }

function showLogin() {
  if (!adminLoginForm) { dashboardSection.classList.remove('hidden'); loginSection.classList.add('hidden'); return; }
  loginSection.classList.remove('hidden');
  dashboardSection.classList.add('hidden');
  stopOrderPolling();
}

function showDashboard() {
  loginSection.classList.add('hidden');
  dashboardSection.classList.remove('hidden');
  resetProductForm();
  requestNotificationPermission();
  loadAdminCategories();
  loadAdminProducts();
  loadAdminAvailability();
  loadAdminOffers();
  loadAdminReviews();
  loadAdminSettings();
  loadOrders();
  startOrderPolling();
}

// Tab switching
tabButtons.forEach(button => {
  button.addEventListener('click', () => {
    tabButtons.forEach(btn => btn.classList.remove('active'));
    adminSections.forEach(sec => sec.classList.add('hidden-section'));
    button.classList.add('active');
    const tabId = button.getAttribute('data-tab');
    document.getElementById(`tab-${tabId}`).classList.remove('hidden-section');
  });
});

async function checkAdminSession() {
  if (getAuthToken() === 'true') {
    showDashboard();
  } else {
    showLogin();
  }
}

// Login with Firestore password check
adminLoginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  adminLoginMessage.textContent = 'جاري تسجيل الدخول...';
  const password = adminPasswordInput.value.trim();

  try {
    const settingDoc = await getDoc(doc(db, 'settings', 'adminPassword'));
    const storedPassword = settingDoc.exists() ? settingDoc.data().value : '0125';

    if (password !== storedPassword) {
      adminLoginMessage.textContent = 'كلمة السر غير صحيحة. حاول مرة أخرى.';
      return;
    }

    saveAuthToken();
    adminLoginMessage.textContent = '';
    adminPasswordInput.value = '';
    showDashboard();
  } catch (error) {
    adminLoginMessage.textContent = 'حدث خطأ في الاتصال بـ Firebase. تحقق من الإعدادات.';
    console.error('Admin login error:', error);
  }
});

adminLogout?.addEventListener('click', () => {
  stopOrderPolling();
  clearAuthToken();
  showLogin();
});

// ─── Category form ────────────────────────────────────────────────────────────

categoryForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  categoryFormMessage.textContent = '';
  const value = categoryNameInput.value.trim();
  if (!value) { categoryFormMessage.textContent = 'اكتب اسم الصنف أولاً.'; return; }
  try {
    await setDoc(doc(db, 'categories', value), { createdAt: serverTimestamp() });
    categoryNameInput.value = '';
    categoryFormMessage.textContent = 'تم إضافة الصنف بنجاح.';
    await loadAdminCategories();
    setTimeout(() => { categoryFormMessage.textContent = ''; }, 3000);
  } catch (error) {
    categoryFormMessage.textContent = 'حدث خطأ أثناء حفظ الصنف.';
    console.error('Save category error:', error);
  }
});

// ─── Settings ─────────────────────────────────────────────────────────────────

async function loadAdminSettings() {
  try {
    const snap = await getDocs(collection(db, 'settings'));
    const data = {};
    snap.forEach(d => { data[d.id] = d.data().value; });

    const feeInput = document.getElementById('deliveryFee');
    const lockTypeSelect = document.getElementById('siteLockType');
    const adminPwdInput = document.getElementById('settingsAdminPassword');

    if (feeInput && data.deliveryFee !== undefined) feeInput.value = data.deliveryFee;
    if (lockTypeSelect && data.siteLockType) lockTypeSelect.value = data.siteLockType;
    if (adminPwdInput) adminPwdInput.value = data.adminPassword || '0125';

    updateSettingsStatusDisplay(data);
  } catch (err) { console.error('Load settings error:', err); }
}

function updateSettingsStatusDisplay(settings) {
  const statusEl = document.getElementById('currentStatusText');
  if (!statusEl) return;
  const fee = settings.deliveryFee || 0;
  const lockType = settings.siteLockType || 'none';
  const lockUntil = settings.siteLockUntil;
  const deliveryLockUntil = settings.deliveryLockUntil;

  let statusHtml = `<strong>رسوم التوصيل:</strong> ${fee} جنيه<br>`;
  if (lockType === 'full' && (!lockUntil || new Date(lockUntil) > new Date())) {
    statusHtml += `<span style="color:#ff6b6b"><strong>الموقع مغلق</strong> ${lockUntil ? 'حتى ' + new Date(lockUntil).toLocaleString('ar-EG') : 'بشكل كامل (مفتوح)'}</span>`;
  } else if (lockType === 'delivery' && (!deliveryLockUntil || new Date(deliveryLockUntil) > new Date())) {
    statusHtml += `<span style="color:#ffa500"><strong>التوصيل مغلق</strong> ${deliveryLockUntil ? 'حتى ' + new Date(deliveryLockUntil).toLocaleString('ar-EG') : 'بشكل كامل (مفتوح)'}</span>`;
  } else {
    statusHtml += `<span style="color:#2ecc71"><strong>الموقع مفتوح</strong></span>`;
  }
  statusEl.innerHTML = statusHtml;
}

async function saveSetting(key, value) {
  await setDoc(doc(db, 'settings', key), { value: String(value) });
}

document.getElementById('settingsForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const msgEl = document.getElementById('settingsMessage');
  msgEl.textContent = 'جاري الحفظ...';

  const fee = Number(document.getElementById('deliveryFee')?.value) || 0;
  const lockType = document.getElementById('siteLockType')?.value || 'none';
  const lockValueNum = Number(document.getElementById('lockValue')?.value) || 0;
  const lockUnit = document.getElementById('lockUnit')?.value || 'hours';
  const adminPwd = (document.getElementById('settingsAdminPassword')?.value || '0125').trim();

  let lockUntil = '';
  let deliveryLockUntil = '';

  if (lockType !== 'none' && lockValueNum > 0) {
    const ms = lockUnit === 'days' ? lockValueNum * 24 * 60 * 60 * 1000 : lockValueNum * 60 * 60 * 1000;
    const until = new Date(Date.now() + ms).toISOString();
    if (lockType === 'full') lockUntil = until;
    if (lockType === 'delivery') deliveryLockUntil = until;
  }

  try {
    await Promise.all([
      saveSetting('deliveryFee', fee),
      saveSetting('siteLockType', lockType),
      saveSetting('siteLockUntil', lockUntil),
      saveSetting('deliveryLockUntil', deliveryLockUntil),
      saveSetting('adminPassword', adminPwd || '0125'),
    ]);
    msgEl.textContent = 'تم حفظ الإعدادات بنجاح.';
    loadAdminSettings();
    setTimeout(() => { msgEl.textContent = ''; }, 3000);
  } catch (err) {
    msgEl.textContent = 'حدث خطأ أثناء الحفظ.';
    console.error('Settings save error:', err);
  }
});

document.getElementById('unlockSite')?.addEventListener('click', async () => {
  const msgEl = document.getElementById('settingsMessage');
  try {
    await Promise.all([
      saveSetting('siteLockType', 'none'),
      saveSetting('siteLockUntil', ''),
      saveSetting('deliveryLockUntil', ''),
    ]);
    msgEl.textContent = 'تم فتح الموقع والدليفري بنجاح.';
    loadAdminSettings();
    setTimeout(() => { msgEl.textContent = ''; }, 3000);
  } catch (err) {
    msgEl.textContent = 'حدث خطأ أثناء الفتح.';
    console.error('Unlock error:', err);
  }
});

// ─── Products ──────────────────────────────────────────────────────────────────

if (productImageFile) {
  productImageFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) { productImageBase64 = ''; return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      productImageBase64 = ev.target.result;
      const preview = document.getElementById('productImagePreview');
      if (preview) preview.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

productForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  productFormMessage.textContent = 'جاري حفظ المنتج...';

  const selectedSizes = [];
  if (document.getElementById('sizeS')?.checked) selectedSizes.push('S');
  if (document.getElementById('sizeM')?.checked) selectedSizes.push('M');
  if (document.getElementById('sizeL')?.checked) selectedSizes.push('L');

  if (selectedSizes.length > 0 && selectedSizes.length < 2) {
    productFormMessage.textContent = 'اختر على الأقل حجمين من الأحجام';
    return;
  }

  const sizePrices = {};
  if (sizePriceS?.value) sizePrices.S = Number(sizePriceS.value);
  if (sizePriceM?.value) sizePrices.M = Number(sizePriceM.value);
  if (sizePriceL?.value) sizePrices.L = Number(sizePriceL.value);

  const existingImage = document.getElementById('productCurrentImage')?.value || 'logo.svg';
  let imageUrl = existingImage;

  if (productImageBase64) {
    const filename = `products/${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    imageUrl = await uploadBase64Image(productImageBase64, filename);
  }

  const productData = {
    name: productName.value.trim(),
    price: Number(productPrice.value),
    category: productCategory.value,
    image: imageUrl,
    sizes: JSON.stringify(selectedSizes),
    sizePrices: JSON.stringify(sizePrices),
    available: true,
    updatedAt: serverTimestamp(),
  };

  try {
    const editId = productIdInput.value;
    if (editId) {
      await updateDoc(doc(db, 'products', editId), productData);
    } else {
      productData.createdAt = serverTimestamp();
      await addDoc(collection(db, 'products'), productData);
    }
    productFormMessage.textContent = editId ? 'تم تحديث المنتج بنجاح.' : 'تم إضافة المنتج بنجاح.';
    resetProductForm();
    loadAdminProducts();
    loadAdminAvailability();
  } catch (error) {
    productFormMessage.textContent = 'حدث خطأ أثناء حفظ المنتج.';
    console.error('Product save error:', error);
  }
});

function resetProductForm() {
  productIdInput.value = '';
  productName.value = '';
  productPrice.value = '';
  if (productCategory) productCategory.value = adminCategories[0] || 'crepes';
  if (productImageFile) productImageFile.value = '';
  productImageBase64 = '';
  const preview = document.getElementById('productImagePreview');
  if (preview) preview.src = '';
  const currentImg = document.getElementById('productCurrentImage');
  if (currentImg) currentImg.value = '';
  if (document.getElementById('sizeS')) document.getElementById('sizeS').checked = false;
  if (document.getElementById('sizeM')) document.getElementById('sizeM').checked = false;
  if (document.getElementById('sizeL')) document.getElementById('sizeL').checked = false;
  if (sizePriceS) sizePriceS.value = '';
  if (sizePriceM) sizePriceM.value = '';
  if (sizePriceL) sizePriceL.value = '';
  productFormMessage.textContent = '';
}

document.getElementById('clearProduct')?.addEventListener('click', resetProductForm);

function sortProducts(products) {
  return products.sort((a, b) => {
    const cat = String(a.category || '').localeCompare(String(b.category || ''), 'ar');
    return cat !== 0 ? cat : String(a.name || '').localeCompare(String(b.name || ''), 'ar');
  });
}

function sortByCreatedAtDesc(items) {
  return items.sort((a, b) => {
    const aTime = a.createdAt?.toDate?.() || new Date(a.createdAt || 0);
    const bTime = b.createdAt?.toDate?.() || new Date(b.createdAt || 0);
    return bTime - aTime;
  });
}

async function loadAdminProducts() {
  try {
    const snap = await getDocs(collection(db, 'products'));
    const products = sortProducts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    renderAdminProductList(products);
  } catch (error) {
    productList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل المنتجات.</div>`;
    console.error('Load products error:', error);
  }
}

function renderAdminProductList(products) {
  if (!products.length) { productList.innerHTML = `<div class="loading">لا توجد منتجات مسجلة حالياً.</div>`; return; }
  productList.innerHTML = products.map(product => `
    <div class="order-item">
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
        <img src="${product.image || 'logo.svg'}" alt="${product.name}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;" onerror="this.src='logo.svg'" />
        <div>
          <h4 style="margin:0;">${product.name}</h4>
          <p style="margin:2px 0;font-size:0.85rem;opacity:0.7;">${categoryLabel(product.category)} — ${product.price} جنيه</p>
        </div>
      </div>
      <div class="form-actions">
        <button class="button secondary" type="button" onclick="editProduct('${product.id}')">تعديل</button>
        <button class="button secondary danger-btn" type="button" onclick="deleteProduct('${product.id}')">حذف</button>
      </div>
    </div>
  `).join('');
}

window.editProduct = async (productId) => {
  try {
    const docSnap = await getDoc(doc(db, 'products', productId));
    if (!docSnap.exists()) return;
    const product = { id: docSnap.id, ...docSnap.data() };
    productIdInput.value = product.id;
    productName.value = product.name;
    productPrice.value = product.price;
    if (productCategory) productCategory.value = product.category;
    const currentImg = document.getElementById('productCurrentImage');
    if (currentImg) currentImg.value = product.image || 'logo.svg';
    productImageBase64 = '';
    if (productImageFile) productImageFile.value = '';
    const preview = document.getElementById('productImagePreview');
    if (preview) preview.src = product.image || 'logo.svg';
    if (product.sizes) {
      try {
        const sizes = JSON.parse(product.sizes);
        document.getElementById('sizeS').checked = sizes.includes('S');
        document.getElementById('sizeM').checked = sizes.includes('M');
        document.getElementById('sizeL').checked = sizes.includes('L');
      } catch (e) { }
    } else {
      document.getElementById('sizeS').checked = false;
      document.getElementById('sizeM').checked = false;
      document.getElementById('sizeL').checked = false;
    }
    try {
      const sp = typeof product.sizePrices === 'string' ? JSON.parse(product.sizePrices) : (product.sizePrices || {});
      if (sizePriceS) sizePriceS.value = sp.S || '';
      if (sizePriceM) sizePriceM.value = sp.M || '';
      if (sizePriceL) sizePriceL.value = sp.L || '';
    } catch (e) {
      if (sizePriceS) sizePriceS.value = '';
      if (sizePriceM) sizePriceM.value = '';
      if (sizePriceL) sizePriceL.value = '';
    }
    productFormMessage.textContent = 'يمكنك تعديل البيانات ثم حفظ.';
    productForm.scrollIntoView({ behavior: 'smooth' });
  } catch (error) { console.error('Edit product error:', error); }
};

window.deleteProduct = async (productId) => {
  if (!confirm('هل تريد حذف هذا المنتج نهائياً؟')) return;
  try {
    await deleteDoc(doc(db, 'products', productId));
    loadAdminProducts();
    loadAdminAvailability();
  } catch (error) { console.error('Delete product error:', error); }
};

// ─── Orders ────────────────────────────────────────────────────────────────────

async function loadOrders() {
  try {
    const snap = await getDocs(collection(db, 'orders'));
    const allOrders = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const activeOrders = sortByCreatedAtDesc(allOrders.filter(o => !o.archived));

    if (lastActiveOrderCount !== null && activeOrders.length > lastActiveOrderCount) {
      playNotificationSound();
      showOrderNotification(activeOrders.length - lastActiveOrderCount);
    }
    lastActiveOrderCount = activeOrders.length;
    renderOrders(activeOrders);

    const archivedOrders = sortByCreatedAtDesc(allOrders.filter(o => o.archived));
    const start = (archivePage - 1) * archiveLimit;
    const paginatedArchive = archivedOrders.slice(start, start + archiveLimit);
    renderArchive(paginatedArchive);

    const prevBtn = document.getElementById('archivePrevBtn');
    const nextBtn = document.getElementById('archiveNextBtn');
    const pageNum = document.getElementById('archivePageNum');
    if (prevBtn && nextBtn && pageNum) {
      pageNum.textContent = `صفحة ${archivePage}`;
      prevBtn.disabled = archivePage === 1;
      nextBtn.disabled = start + archiveLimit >= archivedOrders.length;
    }
  } catch (error) {
    ordersList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل الطلبات.</div>`;
    archiveList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل الأرشيف.</div>`;
    console.error('Load orders error:', error);
  }
}

function formatOrderItems(cartItemsJson) {
  try {
    const items = typeof cartItemsJson === 'string' ? JSON.parse(cartItemsJson) : cartItemsJson;
    if (!Array.isArray(items) || items.length === 0) return '';
    return '<ul style="margin:4px 0 0;padding-right:16px;font-size:0.85rem;opacity:0.85;">' +
      items.map(i => `<li>${i.name} × ${i.quantity} — ${Number(i.price) * Number(i.quantity)} جنيه</li>`).join('') +
      '</ul>';
  } catch { return ''; }
}

function formatTimestamp(ts) {
  if (!ts) return '';
  if (ts.toDate) return ts.toDate().toLocaleString('ar-EG');
  return new Date(ts).toLocaleString('ar-EG');
}

function renderOrders(orders) {
  if (!orders.length) { ordersList.innerHTML = `<div class="loading">لا توجد طلبات جديدة حالياً.</div>`; return; }
  ordersList.innerHTML = orders.map(order => `
    <div class="order-item">
      <h4>${order.name}</h4>
      <p>رقم الهاتف: ${order.phone}</p>
      <p>المدينة: ${order.city || 'أبشواي'}</p>
      <p>العنوان: ${order.address}</p>
      <p>نوع الطلب: ${order.deliveryType === 'delivery' ? 'توصيل' : 'استلام من المطعم'}</p>
      <p>رسوم التوصيل: ${Number(order.deliveryFee)} جنيه | الإجمالي: <strong>${Number(order.totalAmount)} جنيه</strong></p>
      ${formatOrderItems(order.cartItems)}
      ${order.notes ? `<p><strong>الملاحظات:</strong> ${order.notes}</p>` : ''}
      <p style="font-size:0.8rem;opacity:0.6;">الحالة: ${order.status} — ${formatTimestamp(order.createdAt)}</p>
      <div class="form-actions" style="margin-top:10px; display:flex; flex-wrap:wrap; gap:8px;">
        <button class="button secondary" type="button" onclick="updateOrderStatus('${order.id}', 'تم التأكيد')" title="تعديل الحالة">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/></svg>
          تعديل
        </button>
        <button class="button secondary" type="button" onclick="archiveOrder('${order.id}')">✓ تأكيد</button>
        <button class="button secondary danger-btn" type="button" onclick="deleteOrder('${order.id}')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          إلغاء
        </button>
      </div>
    </div>
  `).join('');
}

function renderArchive(orders) {
  if (!orders.length) { archiveList.innerHTML = `<div class="loading">لا يوجد طلبات مؤرشفة بعد.</div>`; return; }
  archiveList.innerHTML = orders.map(order => `
    <div class="order-item">
      <h4>${order.name}</h4>
      <p>رقم الهاتف: ${order.phone}</p>
      <p>المدينة: ${order.city || 'أبشواي'}</p>
      <p>العنوان: ${order.address}</p>
      <p>نوع الطلب: ${order.deliveryType === 'delivery' ? 'توصيل' : 'استلام من المطعم'}</p>
      <p>الإجمالي: <strong>${Number(order.totalAmount)} جنيه</strong></p>
      ${formatOrderItems(order.cartItems)}
      ${order.notes ? `<p><strong>الملاحظات:</strong> ${order.notes}</p>` : ''}
      <p style="font-size:0.8rem;opacity:0.6;">تم أرشفته: ${formatTimestamp(order.archivedAt) || '—'}</p>
      <div class="form-actions" style="margin-top:10px;">
        <button class="button secondary danger-btn" type="button" onclick="deleteOrder('${order.id}')">حذف الطلب</button>
      </div>
    </div>
  `).join('');
}

window.updateOrderStatus = async (orderId, status = 'تم التأكيد') => {
  try {
    await updateDoc(doc(db, 'orders', orderId), { status });
    loadOrders();
  } catch (error) { console.error('Update order status error:', error); }
};

window.archiveOrder = async (orderId) => {
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      archived: true,
      status: 'confirmed',
      archivedAt: serverTimestamp()
    });
    loadOrders();
  } catch (error) { console.error('Archive order error:', error); }
};

window.deleteOrder = async (orderId) => {
  try {
    await deleteDoc(doc(db, 'orders', orderId));
    loadOrders();
  } catch (error) { console.error('Delete order error:', error); }
};

function startOrderPolling() {
  stopOrderPolling();
  loadOrders();
  orderPolling = setInterval(loadOrders, 5000);
}

function stopOrderPolling() {
  if (orderPolling) { clearInterval(orderPolling); orderPolling = null; }
}

// Archive pagination
document.getElementById('archivePrevBtn')?.addEventListener('click', () => {
  if (archivePage > 1) { archivePage--; loadOrders(); }
});
document.getElementById('archiveNextBtn')?.addEventListener('click', () => {
  archivePage++;
  loadOrders();
});

// ─── Offers ────────────────────────────────────────────────────────────────────

const offerForm = document.getElementById('offerForm');
const offerIdInput = document.getElementById('offerId');
const offerTitle = document.getElementById('offerTitle');
const offerDescription = document.getElementById('offerDescription');
const offerImageFile = document.getElementById('offerImageFile');
const offerOriginalPrice = document.getElementById('offerOriginalPrice');
const offerPrice = document.getElementById('offerPrice');
const offerFormMessage = document.getElementById('offerFormMessage');
const offerList = document.getElementById('offerList');

if (offerImageFile) {
  offerImageFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) { offerImageBase64 = ''; return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      offerImageBase64 = ev.target.result;
      const preview = document.getElementById('offerImagePreview');
      if (preview) preview.src = offerImageBase64;
    };
    reader.readAsDataURL(file);
  });
}

offerForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (offerFormMessage) offerFormMessage.textContent = 'جاري حفظ العرض...';

  const existingImage = document.getElementById('offerCurrentImage')?.value || 'logo.svg';
  let imageUrl = existingImage;
  if (offerImageBase64) {
    const filename = `offers/${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    imageUrl = await uploadBase64Image(offerImageBase64, filename);
  }

  const offerData = {
    title: offerTitle.value.trim(),
    description: offerDescription.value.trim() || null,
    image: imageUrl,
    originalPrice: offerOriginalPrice.value ? Number(offerOriginalPrice.value) : null,
    offerPrice: Number(offerPrice.value),
    active: true,
  };

  if (!offerData.title || !offerData.offerPrice) {
    if (offerFormMessage) offerFormMessage.textContent = 'يرجى ملء عنوان العرض وسعر العرض.';
    return;
  }

  try {
    const editId = offerIdInput.value;
    if (editId) {
      await updateDoc(doc(db, 'offers', editId), offerData);
    } else {
      offerData.createdAt = serverTimestamp();
      await addDoc(collection(db, 'offers'), offerData);
    }
    if (offerFormMessage) offerFormMessage.textContent = editId ? 'تم تحديث العرض بنجاح.' : 'تم إضافة العرض بنجاح.';
    resetOfferForm();
    loadAdminOffers();
  } catch (error) {
    if (offerFormMessage) offerFormMessage.textContent = 'حدث خطأ أثناء حفظ العرض.';
    console.error('Offer save error:', error);
  }
});

function resetOfferForm() {
  if (offerIdInput) offerIdInput.value = '';
  if (offerTitle) offerTitle.value = '';
  if (offerDescription) offerDescription.value = '';
  if (offerImageFile) offerImageFile.value = '';
  offerImageBase64 = '';
  const preview = document.getElementById('offerImagePreview');
  if (preview) preview.src = '';
  const currentImg = document.getElementById('offerCurrentImage');
  if (currentImg) currentImg.value = '';
  if (offerOriginalPrice) offerOriginalPrice.value = '';
  if (offerPrice) offerPrice.value = '';
}

document.getElementById('clearOffer')?.addEventListener('click', resetOfferForm);

async function loadAdminOffers() {
  if (!offerList) return;
  try {
    const snap = await getDocs(collection(db, 'offers'));
    const offers = sortByCreatedAtDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    renderAdminOfferList(offers);
  } catch (error) {
    if (offerList) offerList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل العروض.</div>`;
    console.error('Load offers error:', error);
  }
}

function renderAdminOfferList(offers) {
  if (!offerList) return;
  if (!offers.length) { offerList.innerHTML = `<div class="loading">لا توجد عروض حالياً.</div>`; return; }
  offerList.innerHTML = offers.map(offer => `
    <div class="order-item">
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
        <img src="${offer.image || 'logo.svg'}" alt="${offer.title}" style="width:56px;height:56px;border-radius:8px;object-fit:cover;" onerror="this.src='logo.svg'" />
        <div>
          <h4 style="margin:0;">${offer.title}</h4>
          ${offer.description ? `<p style="margin:2px 0;font-size:0.85rem;opacity:0.7;">${offer.description}</p>` : ''}
          <p style="margin:2px 0;font-size:0.85rem;">
            ${offer.originalPrice ? `<s style="opacity:0.5;">${offer.originalPrice} جنيه</s> ← ` : ''}
            <strong>${offer.offerPrice} جنيه</strong>
          </p>
        </div>
      </div>
      <div class="form-actions">
        <button class="button secondary" type="button" onclick="editOffer('${offer.id}')">تعديل</button>
        <button class="button secondary danger-btn" type="button" onclick="deleteOffer('${offer.id}')">حذف</button>
      </div>
    </div>
  `).join('');
}

window.editOffer = async (offerId) => {
  try {
    const docSnap = await getDoc(doc(db, 'offers', offerId));
    if (!docSnap.exists()) return;
    const offer = { id: docSnap.id, ...docSnap.data() };
    if (offerIdInput) offerIdInput.value = offer.id;
    if (offerTitle) offerTitle.value = offer.title;
    if (offerDescription) offerDescription.value = offer.description || '';
    if (offerOriginalPrice) offerOriginalPrice.value = offer.originalPrice || '';
    if (offerPrice) offerPrice.value = offer.offerPrice;
    offerImageBase64 = '';
    if (offerImageFile) offerImageFile.value = '';
    const currentImg = document.getElementById('offerCurrentImage');
    if (currentImg) currentImg.value = offer.image || 'logo.svg';
    const preview = document.getElementById('offerImagePreview');
    if (preview) preview.src = offer.image || 'logo.svg';
    if (offerFormMessage) offerFormMessage.textContent = 'يمكنك تعديل البيانات ثم حفظ.';
    offerForm?.scrollIntoView({ behavior: 'smooth' });
  } catch (error) { console.error('Edit offer error:', error); }
};

window.deleteOffer = async (offerId) => {
  if (!confirm('هل تريد حذف هذا العرض؟')) return;
  try {
    await deleteDoc(doc(db, 'offers', offerId));
    loadAdminOffers();
  } catch (error) { console.error('Delete offer error:', error); }
};

// ─── Reviews ───────────────────────────────────────────────────────────────────

async function loadAdminReviews() {
  const reviewList = document.getElementById('reviewList');
  if (!reviewList) return;
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    const reviews = sortByCreatedAtDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    renderAdminReviewList(reviews);
  } catch (error) {
    reviewList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل التقييمات.</div>`;
    console.error('Load reviews error:', error);
  }
}

function renderAdminReviewList(reviews) {
  const reviewList = document.getElementById('reviewList');
  if (!reviewList) return;
  if (!reviews.length) { reviewList.innerHTML = `<div class="loading">لا توجد تقييمات حالياً.</div>`; return; }
  const stars = (rating) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
  reviewList.innerHTML = reviews.map(review => `
    <div class="order-item">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;">
        <div>
          <h4 style="margin:0 0 4px;">${review.name}</h4>
          <span style="color:#ffd700;font-size:1rem;">${stars(review.rating)}</span>
          <p style="margin:6px 0 4px;">${review.text}</p>
          <p style="font-size:0.75rem;opacity:0.5;">${formatTimestamp(review.createdAt)}</p>
        </div>
        <button class="button secondary danger-btn" style="padding:6px 12px;margin:0;width:auto;flex-shrink:0;" type="button" onclick="deleteReview('${review.id}')">حذف</button>
      </div>
    </div>
  `).join('');
}

window.deleteReview = async (reviewId) => {
  if (!confirm('هل تريد حذف هذا التقييم نهائياً؟')) return;
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
    loadAdminReviews();
  } catch (error) { console.error('Delete review error:', error); }
};

// ─── Availability ──────────────────────────────────────────────────────────────

async function loadAdminAvailability() {
  const availabilityList = document.getElementById('availabilityList');
  if (!availabilityList) return;
  try {
    const snap = await getDocs(collection(db, 'products'));
    const products = sortProducts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    renderAdminAvailabilityList(products);
  } catch (error) {
    availabilityList.innerHTML = `<div class="loading">حدث خطأ أثناء تحميل المنتجات.</div>`;
    console.error('Load availability error:', error);
  }
}
window.loadAdminAvailability = loadAdminAvailability;

function renderAdminAvailabilityList(products) {
  const availabilityList = document.getElementById('availabilityList');
  if (!availabilityList) return;
  if (!products.length) { availabilityList.innerHTML = `<div class="loading">لا توجد منتجات مسجلة حالياً.</div>`; return; }
  availabilityList.innerHTML = products.map(product => {
    const isAvailable = product.available !== false && product.available !== 0 && product.available !== '0';
    const statusText = isAvailable ? 'متوفر 🟢' : 'غير متوفر 🔴';
    const buttonText = isAvailable ? 'تعطيل التوفر 🚫' : 'تفعيل التوفر 🟢';
    const buttonClass = isAvailable ? 'button secondary danger-btn' : 'button primary';
    return `
      <div class="order-item">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;gap:10px;align-items:center;">
            <img src="${product.image || 'logo.svg'}" alt="${product.name}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;" onerror="this.src='logo.svg'" />
            <div>
              <h4 style="margin:0;">${product.name}</h4>
              <p style="margin:2px 0;font-size:0.85rem;opacity:0.7;">الحالة الحالية: <strong>${statusText}</strong></p>
            </div>
          </div>
          <button class="${buttonClass}" style="padding:6px 14px;margin:0;width:auto;" type="button" onclick="toggleAvailability('${product.id}', ${!isAvailable})">
            ${buttonText}
          </button>
        </div>
      </div>
    `;
  }).join('');
}
window.renderAdminAvailabilityList = renderAdminAvailabilityList;

window.toggleAvailability = async (productId, newStatus) => {
  try {
    await updateDoc(doc(db, 'products', productId), { available: newStatus });
    loadAdminAvailability();
    loadAdminProducts();
  } catch (error) { console.error('Toggle availability error:', error); }
};

// ─── Init ─────────────────────────────────────────────────────────────────────

checkAdminSession();
