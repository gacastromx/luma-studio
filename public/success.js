const cartStorageKey = 'luma-studio-cart-v1';

try {
  localStorage.removeItem(cartStorageKey);
} catch (error) {
  console.error('No se pudo limpiar la bolsa guardada:', error);
}
