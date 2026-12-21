export const productRole = product => product?.role || 'PARENT';
export const childProductsFirst = (left, right) =>
  Number(productRole(right) === 'CHILD') - Number(productRole(left) === 'CHILD');
export const parentIdsFor = product => product.parentIds || [];
export const isProductAvailableAt = (product, locationId) => product.locationIds == null || product.locationIds.includes(locationId);
export const MAX_UNITS_PER_BOX = 2147483647;
export const formatPrice = price => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(Number(price || 0));

export function productPricingValue(product, field) {
  const role = productRole(product);
  if (field === 'parentIds') return JSON.stringify(parentIdsFor(product));
  if (field === 'role') return role === 'PARENT' ? 'Parent' : 'Child';
  if (field === 'price' || field === 'totalPrice') return role === 'PARENT' ? formatPrice(product.totalPrice ?? product.price) : 'From selected parent';
  if (field === 'totalQuantity') return role === 'PARENT' ? product.totalQuantity ?? 1 : '—';
  if (field === 'parents') return role === 'CHILD'
    ? (product.parents || []).map(parent => parent.name + ': ' + formatPrice(parent.totalPrice) + ' / ' + parent.totalQuantity + ' units').join('; ') || 'No parent linked'
    : '—';
  return product[field];
}

export function prepareProductPricing(product, products) {
  const role = productRole(product);
  if (!['PARENT', 'CHILD'].includes(role)) throw new Error('Choose Parent or Child.');
  const name = String(product.name || '').trim();
  if (!name || name.length > 160) throw new Error('Enter a product name of up to 160 characters.');
  const imageUrl = String(product.imageUrl || '').trim();
  if (imageUrl) {
    try { if (!['https:', 'http:'].includes(new URL(imageUrl).protocol)) throw new Error(); }
    catch { throw new Error('Use a valid HTTPS image URL.'); }
  }
  const children = products.filter(candidate => parentIdsFor(candidate).includes(product.id));
  if (role === 'CHILD' && children.length) throw new Error('This parent has linked children. Remove their links before converting it to a child.');
  const status = product.status || 'Active';
  if (status !== 'Active' && children.some(child => child.status === 'Active')) throw new Error('This parent has active children. Keep it active or deactivate those children first.');
  const common = { id: product.id, sku: product.sku, categoryId: product.categoryId || null, name, imageUrl, role, status, productType: product.productType || 'SALE' };
  if (!product.id && product.locationIds != null) {
    if (!product.locationIds.length) throw new Error('Choose at least one location for this product.');
    common.locationIds = product.locationIds;
  }
  if (product.hasBox) {
    const unitsPerBox = Number(product.boxSizeDraft);
    if (!Number.isInteger(unitsPerBox) || unitsPerBox < 1 || unitsPerBox > MAX_UNITS_PER_BOX)
      throw new Error('Units per carton must be a whole number from 1 to 2,147,483,647.');
    common.unitsPerBox = unitsPerBox;
  }
  if (role === 'PARENT') {
    const totalPrice = Number(product.totalPrice ?? product.price);
    const totalQuantity = Number(product.totalQuantity);
    if (!Number.isFinite(totalPrice) || totalPrice <= 0 || totalPrice > 9999999999.99 || Math.abs(totalPrice * 100 - Math.round(totalPrice * 100)) > 0.0001)
      throw new Error('Enter a positive parent total price with up to two decimal places.');
    if (!Number.isInteger(totalQuantity) || totalQuantity < 1 || totalQuantity > 1000000) throw new Error('Parent total quantity must be a whole number from 1 to 1,000,000.');
    return { ...common, totalPrice, price: totalPrice, totalQuantity, parentIds: [] };
  }
  const parentIds = parentIdsFor(product);
  if (new Set(parentIds).size !== parentIds.length || parentIds.includes(product.id)) throw new Error('Select different parent products. A child cannot be its own parent.');
  for (const id of parentIds) {
    const parent = products.find(candidate => candidate.id === id);
    if (!parent || productRole(parent) !== 'PARENT') throw new Error('Select existing Parent products only.');
    if (!(Number(parent.totalPrice ?? parent.price) > 0) || !(Number(parent.totalQuantity) >= 1)) throw new Error('Set total price and total quantity on ' + parent.name + ' first.');
    if (status === 'Active' && parent.status !== 'Active') throw new Error('Activate ' + parent.name + ' before linking this active child.');
  }
  return { ...common, price: 0, totalPrice: null, totalQuantity: 1, parentIds };
}
