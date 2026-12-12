export const productRole = product => product.role || (product.pricingMode === 'DEPENDENT' ? 'CHILD' : 'PARENT');
export const pricingMode = product => productRole(product) === 'CHILD' ? 'DEPENDENT' : 'FIXED';
export const parentIdsFor = product => Array.isArray(product.parentIds) ? product.parentIds : (product.parents || product.pricingOptions || []).map(parent => parent.id || parent.sourceProductId);
export const formatPrice = price => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(Number(price || 0));
export const categoryForProduct = (product, categories) => categories.find(category => product.categoryId ? category.id === product.categoryId : category.name.toLowerCase() === String(product.category || '').toLowerCase());

export function decorateProductPricing(products) {
  const byId = new Map(products.map(product => [product.id, product]));
  return products.map(product => {
    const role = productRole(product);
    const ids = parentIdsFor(product);
    const parents = ids.map(id => {
      const source = byId.get(id) || product.parents?.find(parent => parent.id === id);
      const legacy = product.pricingOptions?.find(parent => parent.sourceProductId === id);
      return { id, name: source?.name || legacy?.sourceProductName || 'Missing parent', imageUrl: source?.imageUrl || '',
        totalPrice: source?.totalPrice ?? source?.price ?? legacy?.packPrice ?? 0,
        totalQuantity: source?.totalQuantity ?? legacy?.minimumQuantity ?? 1, status: source?.status || legacy?.sourceStatus || 'Inactive' };
    });
    return { ...product, role, pricingMode: pricingMode(product), parentIds: ids, parents,
      totalPrice: role === 'PARENT' ? product.totalPrice ?? product.price ?? 0 : null,
      totalQuantity: product.totalQuantity ?? 1,
      pricingOptions: parents.map(parent => ({ sourceProductId: parent.id, sourceProductName: parent.name,
        packPrice: parent.totalPrice, minimumQuantity: parent.totalQuantity, sourceStatus: parent.status })) };
  });
}

export function productPricingValue(product, field) {
  const role = productRole(product);
  if (field === 'parentIds') return JSON.stringify(parentIdsFor(product));
  if (field === 'role') return role === 'PARENT' ? 'Parent' : 'Child';
  if (field === 'price' || field === 'totalPrice') return role === 'PARENT' ? formatPrice(product.totalPrice ?? product.price) : 'From selected parent';
  if (field === 'totalQuantity') return role === 'PARENT' ? product.totalQuantity ?? 1 : '—';
  if (field === 'parents' || field === 'pricingOptions') return role === 'CHILD'
    ? (product.parents || []).map(parent => parent.name + ': ' + formatPrice(parent.totalPrice) + ' / ' + parent.totalQuantity + ' units').join('; ') || 'No parent linked'
    : '—';
  if (field === 'pricingMode') return role === 'PARENT' ? 'Parent price' : 'Parent selection';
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
  const common = { ...product, name, imageUrl, role, status, productType: product.productType || 'SALE', pricingMode: role === 'PARENT' ? 'FIXED' : 'DEPENDENT' };
  if (role === 'PARENT') {
    const totalPrice = Number(product.totalPrice ?? product.price);
    const totalQuantity = Number(product.totalQuantity);
    if (!Number.isFinite(totalPrice) || totalPrice <= 0 || totalPrice > 9999999999.99 || Math.abs(totalPrice * 100 - Math.round(totalPrice * 100)) > 0.0001)
      throw new Error('Enter a positive parent total price with up to two decimal places.');
    if (!Number.isInteger(totalQuantity) || totalQuantity < 1 || totalQuantity > 1000000) throw new Error('Parent total quantity must be a whole number from 1 to 1,000,000.');
    return { ...common, totalPrice, price: totalPrice, totalQuantity, parentIds: [], parents: [], pricingOptions: [] };
  }
  const parentIds = parentIdsFor(product);
  if (!parentIds.length) throw new Error('Create or select at least one parent product first.');
  if (new Set(parentIds).size !== parentIds.length || parentIds.includes(product.id)) throw new Error('Select different parent products. A child cannot be its own parent.');
  for (const id of parentIds) {
    const parent = products.find(candidate => candidate.id === id);
    if (!parent || productRole(parent) !== 'PARENT') throw new Error('Select existing Parent products only.');
    if (!(Number(parent.totalPrice ?? parent.price) > 0) || !(Number(parent.totalQuantity) >= 1)) throw new Error('Set total price and total quantity on ' + parent.name + ' first.');
    if (status === 'Active' && parent.status !== 'Active') throw new Error('Activate ' + parent.name + ' before linking this active child.');
  }
  return { ...common, price: 0, totalPrice: null, totalQuantity: 1, parentIds, parents: [], pricingOptions: [] };
}
