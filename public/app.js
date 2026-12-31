const CART_KEY = 'luma-studio-cart-v1';
const PAGE_SIZE = 8;
const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN'
});

const state = {
  category: '',
  page: 1,
  search: '',
  sort: '',
  products: [],
  cart: loadCart(),
  toastTimer: null
};

const elements = {
  grid: document.querySelector('#product-grid'),
  pagination: document.querySelector('#pagination'),
  results: document.querySelector('#results-label'),
  cartCount: document.querySelector('#cart-count'),
  cartDialog: document.querySelector('#cart-dialog'),
  cartItems: document.querySelector('#cart-items'),
  cartEmpty: document.querySelector('#cart-empty'),
  cartSummary: document.querySelector('#cart-summary'),
  cartSubtotal: document.querySelector('#cart-subtotal'),
  cartTitleCount: document.querySelector('#cart-title-count'),
  checkoutButton: document.querySelector('#checkout-button'),
  checkoutMessage: document.querySelector('#checkout-message'),
  variantDialog: document.querySelector('#variant-dialog'),
  variantContent: document.querySelector('#variant-content'),
  toast: document.querySelector('#toast')
};

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(saved)) throw new TypeError('El formato guardado no es una lista.');

    return saved.filter((item) => (
      item
      && Number.isSafeInteger(item.varianteId)
      && item.varianteId > 0
      && Number.isSafeInteger(item.cantidad)
      && item.cantidad > 0
      && Number.isFinite(Number(item.precio))
    ));
  } catch (error) {
    console.error('No se pudo leer la bolsa guardada:', error);
    return [];
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
  } catch (error) {
    console.error('No se pudo guardar la bolsa:', error);
    showToast('No se pudo guardar la bolsa en este navegador.');
  }
}

function formatPrice(value) {
  return currencyFormatter.format(Number(value));
}

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add('is-visible');
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove('is-visible');
  }, 2800);
}

function createProductCard(product) {
  const card = document.createElement('article');
  card.className = 'product-card';

  const imageWrap = document.createElement('div');
  imageWrap.className = 'product-card__image-wrap';

  const image = document.createElement('img');
  image.className = 'product-card__image';
  image.src = safeImageUrl(product.imagen_url);
  image.alt = product.nombre;
  image.loading = 'lazy';
  image.addEventListener('error', () => {
    image.removeAttribute('src');
    image.alt = `${product.nombre} (imagen no disponible)`;
  }, { once: true });

  const category = document.createElement('span');
  category.className = 'product-card__category';
  category.textContent = product.categoria;
  imageWrap.append(image, category);

  const info = document.createElement('div');
  info.className = 'product-card__info';
  const details = document.createElement('div');
  const name = document.createElement('h3');
  name.textContent = product.nombre;
  const price = document.createElement('p');
  price.className = 'product-card__price';
  price.textContent = formatPrice(product.precio);
  details.append(name, price);

  const addButton = document.createElement('button');
  addButton.className = 'product-card__add';
  addButton.type = 'button';
  addButton.dataset.productId = String(product.id);
  addButton.textContent = 'Elegir talla +';
  addButton.setAttribute('aria-label', `Elegir talla de ${product.nombre}`);
  info.append(details, addButton);

  card.append(imageWrap, info);
  return card;
}

async function loadProducts() {
  elements.grid.setAttribute('aria-busy', 'true');
  elements.grid.replaceChildren();
  elements.results.textContent = 'Cargando prendas…';

  const query = new URLSearchParams({
    page: String(state.page),
    limit: String(PAGE_SIZE)
  });
  if (state.category) query.set('categoria', state.category);
  if (state.search) query.set('q', state.search);
  if (state.sort) query.set('orden', state.sort);

  try {
    const response = await fetch(`/api/productos?${query}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'No se pudo cargar la colección.');

    state.products = result.productos;
    elements.results.textContent = `${result.paginacion.total} ${result.paginacion.total === 1 ? 'prenda' : 'prendas'}`;

    if (state.products.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-results';
      empty.textContent = 'No encontramos prendas con esos filtros. Prueba otra búsqueda.';
      elements.grid.append(empty);
    } else {
      elements.grid.replaceChildren(...state.products.map(createProductCard));
    }
    renderPagination(result.paginacion);
  } catch (error) {
    console.error('Error al cargar el catálogo:', error);
    elements.results.textContent = 'No pudimos cargar la colección.';
    const retry = document.createElement('button');
    retry.className = 'text-link';
    retry.type = 'button';
    retry.textContent = 'Reintentar';
    retry.addEventListener('click', loadProducts);
    elements.grid.replaceChildren(retry);
    elements.pagination.replaceChildren();
  } finally {
    elements.grid.setAttribute('aria-busy', 'false');
  }
}

function renderPagination(pagination) {
  elements.pagination.replaceChildren();
  if (pagination.paginas <= 1) return;

  const previous = document.createElement('button');
  previous.type = 'button';
  previous.textContent = '‹';
  previous.setAttribute('aria-label', 'Página anterior');
  previous.disabled = pagination.page <= 1;
  previous.addEventListener('click', () => changePage(pagination.page - 1));
  elements.pagination.append(previous);

  for (let page = 1; page <= pagination.paginas; page += 1) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(page);
    if (page === pagination.page) button.setAttribute('aria-current', 'page');
    button.setAttribute('aria-label', `Página ${page}`);
    button.addEventListener('click', () => changePage(page));
    elements.pagination.append(button);
  }

  const next = document.createElement('button');
  next.type = 'button';
  next.textContent = '›';
  next.setAttribute('aria-label', 'Página siguiente');
  next.disabled = pagination.page >= pagination.paginas;
  next.addEventListener('click', () => changePage(pagination.page + 1));
  elements.pagination.append(next);
}

function changePage(page) {
  state.page = page;
  loadProducts();
  document.querySelector('#productos').scrollIntoView({ behavior: 'smooth' });
}

function makeField(labelText, id, options) {
  const label = document.createElement('label');
  label.htmlFor = id;
  label.append(document.createTextNode(labelText));
  const select = document.createElement('select');
  select.id = id;
  for (const value of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    select.append(option);
  }
  label.append(select);
  return { label, select };
}

async function openVariantDialog(productId) {
  const content = elements.variantContent;
  content.replaceChildren();
  const loading = document.createElement('p');
  loading.textContent = 'Cargando opciones…';
  content.append(loading);
  elements.variantDialog.showModal();

  try {
    const response = await fetch(`/api/productos/${encodeURIComponent(productId)}`);
    const product = await response.json();
    if (!response.ok) throw new Error(product.error || 'No se pudo cargar el producto.');
    content.replaceChildren();

    const image = document.createElement('img');
    image.className = 'variant-dialog__image';
    image.src = safeImageUrl(product.imagen_url);
    image.alt = product.nombre;
    image.addEventListener('error', () => image.removeAttribute('src'), { once: true });

    const title = document.createElement('h2');
    title.id = 'variant-title';
    title.textContent = product.nombre;
    const description = document.createElement('p');
    description.className = 'variant-dialog__description';
    description.textContent = product.descripcion;
    const price = document.createElement('p');
    price.className = 'variant-dialog__price';
    price.textContent = formatPrice(product.precio);
    content.append(image, title, description, price);

    const available = product.variantes.filter((variant) => variant.stock > 0);
    if (available.length === 0) {
      const unavailable = document.createElement('p');
      unavailable.className = 'variant-empty';
      unavailable.textContent = 'Por ahora no hay tallas disponibles.';
      content.append(unavailable);
      return;
    }

    const fields = document.createElement('div');
    fields.className = 'variant-fields';
    const sizes = [...new Set(available.map((variant) => variant.talla))];
    const sizeField = makeField('Talla', 'variant-size', sizes);
    const colorField = makeField('Color', 'variant-color', []);
    fields.append(sizeField.label, colorField.label);

    const stock = document.createElement('p');
    stock.className = 'variant-stock';
    const addButton = document.createElement('button');
    addButton.className = 'button button--dark variant-add';
    addButton.type = 'button';
    addButton.textContent = 'Agregar a la bolsa';

    function updateColors() {
      const matching = available.filter((variant) => variant.talla === sizeField.select.value);
      const colors = [...new Set(matching.map((variant) => variant.color))];
      colorField.select.replaceChildren(...colors.map((color) => {
        const option = document.createElement('option');
        option.value = color;
        option.textContent = color;
        return option;
      }));
      updateStock();
    }

    function selectedVariant() {
      return available.find((variant) => (
        variant.talla === sizeField.select.value && variant.color === colorField.select.value
      ));
    }

    function updateStock() {
      const variant = selectedVariant();
      stock.textContent = variant ? `${variant.stock} disponibles` : '';
      addButton.disabled = !variant;
    }

    sizeField.select.addEventListener('change', updateColors);
    colorField.select.addEventListener('change', updateStock);
    addButton.addEventListener('click', () => {
      const variant = selectedVariant();
      if (variant) addToCart(product, variant);
    });

    content.append(fields, stock, addButton);
    updateColors();
  } catch (error) {
    console.error('Error al consultar el producto:', error);
    content.replaceChildren();
    const message = document.createElement('p');
    message.className = 'variant-empty';
    message.textContent = error.message;
    content.append(message);
  }
}

function addToCart(product, variant) {
  const item = state.cart.find((entry) => entry.varianteId === variant.id);
  if (item) {
    if (item.cantidad >= variant.stock) {
      showToast('Ya agregaste todas las unidades disponibles de esta variante.');
      return;
    }
    item.cantidad += 1;
    item.stock = variant.stock;
  } else {
    state.cart.push({
      varianteId: variant.id,
      nombre: product.nombre,
      talla: variant.talla,
      color: variant.color,
      imagen: safeImageUrl(product.imagen_url),
      precio: Number(product.precio),
      cantidad: 1,
      stock: variant.stock
    });
  }

  saveCart();
  renderCart();
  elements.variantDialog.close();
  showToast(`${product.nombre} se agregó a tu bolsa.`);
}

function renderCart() {
  elements.cartItems.replaceChildren();
  const itemCount = state.cart.reduce((total, item) => total + item.cantidad, 0);
  const itemCountLabel = itemCount > 99 ? '99+' : String(itemCount);
  elements.cartCount.textContent = itemCountLabel;
  elements.cartCount.setAttribute('aria-label', `${itemCount} artículos`);
  elements.cartTitleCount.textContent = `(${itemCount})`;
  elements.cartEmpty.classList.toggle('is-visible', state.cart.length === 0);
  elements.cartSummary.classList.toggle('is-hidden', state.cart.length === 0);
  elements.cartItems.hidden = state.cart.length === 0;

  let subtotal = 0;
  for (const item of state.cart) {
    subtotal += Number(item.precio) * item.cantidad;
    elements.cartItems.append(createCartItem(item));
  }
  elements.cartSubtotal.textContent = formatPrice(subtotal);
  elements.checkoutMessage.textContent = '';
}

function createCartItem(item) {
  const row = document.createElement('article');
  row.className = 'cart-item';
  const image = document.createElement('img');
  image.className = 'cart-item__image';
  image.src = item.imagen || '';
  image.alt = item.nombre;
  image.addEventListener('error', () => image.removeAttribute('src'), { once: true });

  const details = document.createElement('div');
  details.className = 'cart-item__details';
  const name = document.createElement('h3');
  name.className = 'cart-item__name';
  name.textContent = item.nombre;
  const variant = document.createElement('p');
  variant.className = 'cart-item__variant';
  variant.textContent = `Talla ${item.talla} · ${item.color}`;
  const price = document.createElement('p');
  price.className = 'cart-item__price';
  price.textContent = formatPrice(item.precio);
  const quantity = document.createElement('div');
  quantity.className = 'quantity-control';

  const decrease = document.createElement('button');
  decrease.type = 'button';
  decrease.textContent = '−';
  decrease.dataset.cartAction = 'decrease';
  decrease.dataset.variantId = String(item.varianteId);
  decrease.setAttribute('aria-label', `Reducir cantidad de ${item.nombre}`);
  decrease.disabled = item.cantidad <= 1;
  const count = document.createElement('span');
  count.textContent = String(item.cantidad);
  const increase = document.createElement('button');
  increase.type = 'button';
  increase.textContent = '+';
  increase.dataset.cartAction = 'increase';
  increase.dataset.variantId = String(item.varianteId);
  increase.setAttribute('aria-label', `Aumentar cantidad de ${item.nombre}`);
  increase.disabled = item.cantidad >= Number(item.stock || 0);
  quantity.append(decrease, count, increase);
  details.append(name, variant, price, quantity);

  const remove = document.createElement('button');
  remove.className = 'cart-item__remove';
  remove.type = 'button';
  remove.textContent = 'Quitar';
  remove.dataset.cartAction = 'remove';
  remove.dataset.variantId = String(item.varianteId);
  remove.setAttribute('aria-label', `Quitar ${item.nombre} de la bolsa`);
  row.append(image, details, remove);
  return row;
}

async function startCheckout() {
  if (state.cart.length === 0) return;
  elements.checkoutButton.disabled = true;
  elements.checkoutMessage.textContent = 'Conectando con el pago seguro…';

  try {
    const response = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state.cart.map((item) => ({
        varianteId: item.varianteId,
        cantidad: item.cantidad
      })))
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'No fue posible iniciar el pago.');
    if (typeof result.url !== 'string') throw new Error('Stripe no devolvió una URL de pago válida.');
    window.location.assign(result.url);
  } catch (error) {
    console.error('No se pudo iniciar el checkout:', error);
    elements.checkoutMessage.textContent = error.message;
  } finally {
    elements.checkoutButton.disabled = false;
  }
}

document.querySelector('#open-cart').addEventListener('click', () => {
  renderCart();
  elements.cartDialog.showModal();
});

document.querySelector('#product-grid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-product-id]');
  if (button) openVariantDialog(button.dataset.productId);
});

document.querySelectorAll('.category-filters [data-category]').forEach((button) => {
  button.addEventListener('click', () => {
    state.category = button.dataset.category;
    state.page = 1;
    document.querySelectorAll('.category-filters [data-category]').forEach((filter) => {
      const isActive = filter === button;
      filter.classList.toggle('is-active', isActive);
      filter.setAttribute('aria-pressed', String(isActive));
    });
    loadProducts();
  });
});

document.querySelector('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  state.search = document.querySelector('#search-input').value.trim();
  state.page = 1;
  loadProducts();
});

document.querySelector('#sort-select').addEventListener('change', (event) => {
  state.sort = event.target.value;
  state.page = 1;
  loadProducts();
});

document.querySelector('#cart-items').addEventListener('click', (event) => {
  const button = event.target.closest('[data-cart-action]');
  if (!button) return;
  const variantId = Number(button.dataset.variantId);
  const itemIndex = state.cart.findIndex((item) => item.varianteId === variantId);
  if (itemIndex < 0) return;

  const item = state.cart[itemIndex];
  if (button.dataset.cartAction === 'remove') {
    state.cart.splice(itemIndex, 1);
  } else if (button.dataset.cartAction === 'increase' && item.cantidad < Number(item.stock || 0)) {
    item.cantidad += 1;
  } else if (button.dataset.cartAction === 'decrease' && item.cantidad > 1) {
    item.cantidad -= 1;
  }
  saveCart();
  renderCart();
});

document.querySelector('#checkout-button').addEventListener('click', startCheckout);
document.querySelectorAll('[data-close-dialog]').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

for (const dialog of [elements.variantDialog, elements.cartDialog]) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

window.addEventListener('storage', (event) => {
  if (event.key === CART_KEY) {
    state.cart = loadCart();
    renderCart();
  }
});

document.querySelectorAll('.category-filters [data-category]').forEach((button) => {
  button.setAttribute('aria-pressed', String(button.classList.contains('is-active')));
});

renderCart();
loadProducts();
