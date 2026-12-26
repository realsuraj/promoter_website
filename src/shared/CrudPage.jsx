import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Filter, Download, Eye, Pencil, Trash2, X, ChevronLeft, Warehouse,
  ChevronRight, RefreshCw, KeyRound, LockKeyhole, MapPin, Search,
} from 'lucide-react';
import { recordReportExport, repository, updateProductLocationStocks } from '../core/api.js';
import LocationCityFields from './LocationCityFields.jsx';
import { businessDateKey as today, saleDateKey as recordDate, saleDisplayDate as displayDate, saleTimeKey as recordTime } from '../core/businessTime.js';
import MasterSelect from './MasterSelect.jsx';
import { zones } from '../features/fieldCalendar.js';
import RowActions from './RowActions.jsx';
import useMasterList from './useMasterList.js';
import ProductPricingFields from '../features/ProductPricingFields.jsx';
import PriceSourceDialog from '../features/PriceSourceDialog.jsx';
import PromoterPasswordDialog from '../features/PromoterPasswordDialog.jsx';
import PromoterCoordinateDialog from '../features/PromoterCoordinateDialog.jsx';
import SaleDetailsDialog, { saleAmount, SalesProductThumb } from '../features/SaleDetailsDialog.jsx';
import { ProductTableCell, LinkedParentsDialog } from '../features/ProductTableCells.jsx';
import { childProductsFirst, isProductAvailableAt, parentIdsFor, productRole, prepareProductPricing, productPricingValue } from '../features/productPricing.js';
const SaleEditDialog = React.lazy(() => import('../features/SaleEditDialog.jsx'));


const initialExport = () => ({
  name: 'sales-export',
  rangeType: 'days',
  fromDay: today(),
  toDay: today(),
  fromTime: '00:00',
  toTime: '23:59',
});

const displayTime = row => recordTime(row) || '—';

function saleProductSummary(sale) {
  if (!Array.isArray(sale.items) || !sale.items.length) return sale.product || '';
  return sale.items.map(item => {
    const parent = `${item.productName || item.name || 'Product'} × ${item.quantity ?? 0}`;
    const children = Array.isArray(item.children) ? item.children : [];
    return children.length
      ? `(${children.map(child => `${child.productName || child.name || 'Child'} × ${child.quantity ?? 0}`).join(', ')}) ${parent}`
      : parent;
  }).join('; ');
}

const salesTableFields = [
  { key: 'image', label: 'Image' }, { key: 'date', label: 'Date (IST)' },
  { key: 'promoter', label: 'Promoter' }, { key: 'location', label: 'Store name' },
  { key: 'product', label: 'Product' }, { key: 'quantity', label: 'Qty' },
  { key: 'amount', label: 'Amount (₹)' },
];

function locationTableValue(row, field) {
  const city = row.city || '';
  const separator = city.lastIndexOf(', ');
  if (field === 'state') return separator < 0 ? '' : city.slice(separator + 2).trim();
  if (field === 'city') return (separator < 0 ? city : city.slice(0, separator)).trim();
  return row[field];
}

function saleTableValue(field, sale, productsById, showDetails) {
  switch (field) {
    case 'image': {
      const ids = [...new Set((sale.items ?? []).map(item => item.productId))];
      return <div className="sales-row-images">{ids.length ? ids.map((id, index) =>
        <SalesProductThumb key={id ?? index} product={productsById[id]} />) : <SalesProductThumb />}</div>;
    }
    case 'date': return displayDate(sale) || '—';
    case 'promoter': return sale.promoter?.trim().split(/\s+/)[0] || '—';
    case 'product': {
      const names = [...new Set((sale.items ?? []).map(item => item.productName || item.name).filter(Boolean))];
      const products = names.join(', ') || sale.product;
      return products ? <button type="button" className="sales-product-link" onClick={showDetails}>{products}</button> : '—';
    }
    case 'quantity': return sale.quantity ?? '—';
    case 'amount': return saleAmount(sale.amount ?? sale.totalAmount);
    default: return sale[field] || '—';
  }
}

export default function CrudPage({ config, onExportAccess, canEditSales = false, startCreating = false }) {
  const isSales = config.resource === 'sales';
  const repo = useMemo(
    () => repository(config.resource),
    [config],
  );
  const productsRepo = useMemo(() => repository('products'), []);
  const [rows, setRows] = useState([]);
  const [productsById, setProductsById] = useState({});
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [locationFilterId, setLocationFilterId] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [salesFilters, setSalesFilters] = useState({ promoter: '', product: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', amountOrder: '' });
  const [filter, setFilter] = useState(false);
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [sort, setSort] = useState(null);
  const [modal, setModal] = useState(null);
  const [saleToEdit, setSaleToEdit] = useState(null);
  const [passwordPromoter, setPasswordPromoter] = useState(null);
  const [coordinatePromoter, setCoordinatePromoter] = useState(null);
  const listRevision = useRef(0);
  const tableViewport = useRef(null);
  const [exportOptions, setExportOptions] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [deleteResult, setDeleteResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stockProduct, setStockProduct] = useState(null);
  const [stockValues, setStockValues] = useState([]);
  const [stockLocationId, setStockLocationId] = useState('');
  const [masterEditors, setMasterEditors] = useState({});
  const masterEditing = Object.values(masterEditors).some(Boolean);
  const setMasterEditing = useCallback((editing, id = 'master') => setMasterEditors(current =>
    current[id] === editing ? current : { ...current, [id]: editing }), []);
  const [creatingParent, setCreatingParent] = useState(false);
  const [parentDetails, setParentDetails] = useState(null);
  const tableFields = isSales ? salesTableFields : config.resource === 'products' ? [
    { key: 'name', label: 'Product' }, { key: 'role', label: 'Kind' },
    { key: 'totalPrice', label: 'Price (₹)' }, { key: 'totalQuantity', label: 'Pack quantity' },
    { key: 'parents', label: 'Linked parents' },
    { key: 'status', label: 'Status' },
  ] : config.resource === 'promoters'
    ? config.fields.filter(field => ['employeeCode','name','locationId','mobile','weekOff','status'].includes(field.key))
    : config.resource === 'attendance'
      ? config.fields.filter(field => ['recordType','promoter','location','date','verifiedMinutes','status'].includes(field.key))
      : config.resource === 'locations'
        ? [...config.fields, { key: 'state', label: 'State' }]
        : config.fields;
  const { options: locationOptions, error: locationError, loading: locationsLoading, create: createLocation } =
    useMasterList('locations', ['products', 'promoters'].includes(config.resource));
  const stockLocationOptions = stockProduct ? locationOptions.filter(location => isProductAvailableAt(stockProduct, location.id)) : [];
  const { options: categoryOptions, error: categoryError, loading: categoriesLoading, create: createCategory } =
    useMasterList('categories', config.resource === 'products');


  async function load() {
    listRevision.current++;
    setLoading(true);
    setError('');
    setDeleteResult(null);
    try {
      const records = await repo.list();
      setRows(config.resource === 'sales' ? records.map(row => ({ ...row, location: row.saleLocation ?? row.location })) : records);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function togglePromoterStatus(row) {
    if (busy || config.resource !== 'promoters') return;
    setBusy(true);
    setError('');
    try {
      await repo.save({ ...row, status: row.status === 'Active' ? 'Inactive' : 'Active' });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { load(); }, [repo]);

  useEffect(() => {
    if (config.resource !== 'promoters') return undefined;
    let active = true;
    let fetching = false;
    async function refreshCoordinateRequests() {
      if (fetching || document.hidden) return;
      const revision = listRevision.current;
      fetching = true;
      try {
        const updated = await repo.list();
        if (!active || revision !== listRevision.current) return;
        setRows(updated);
      } catch {
        // Preserve the displayed requests if the connection is briefly unavailable.
      } finally {
        fetching = false;
      }
    }
    const timer = window.setInterval(refreshCoordinateRequests, 20000);
    window.addEventListener('focus', refreshCoordinateRequests);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshCoordinateRequests);
    };
  }, [config.resource, repo]);

  useEffect(() => {
    if (config.resource !== 'sales') return undefined;
    let active = true;
    productsRepo.list().then(products => {
      if (active) setProductsById(Object.fromEntries(products.map(product => [product.id, product])));
    }).catch(() => {
      if (active) setProductsById({});
    });
    return () => { active = false; };
  }, [config.resource, productsRepo]);

  const filtered = useMemo(() => {
    const result = rows.filter((row) =>
      (config.resource !== 'locations' || !locationFilterId || row.id === locationFilterId) &&
      (config.resource !== 'locations' || !zoneFilter || (row.zone || 'Unassigned') === zoneFilter) &&
      (!status || row.status === status) &&
      (config.resource !== 'sales' || (
        (!salesFilters.promoter || row.promoter === salesFilters.promoter) &&
        (!salesFilters.product || String(row.product || '').split(',').map((product) => product.trim()).includes(salesFilters.product)) &&
        (!salesFilters.fromDate || recordDate(row) >= salesFilters.fromDate) &&
        (!salesFilters.toDate || recordDate(row) <= salesFilters.toDate) &&
        (salesFilters.minAmount === '' || Number(row.amount) >= Number(salesFilters.minAmount)) &&
        (salesFilters.maxAmount === '' || Number(row.amount) <= Number(salesFilters.maxAmount))
      )) &&
      Object.values(row).some((value) =>
        String(value).toLowerCase().includes(query.toLowerCase()),
      ),
    );
    if (config.resource === 'sales' && salesFilters.amountOrder) {
      result.sort((a, b) => (Number(a.amount) - Number(b.amount)) * (salesFilters.amountOrder === 'highest' ? -1 : 1));
      return result;
    }
    if (config.resource === 'sales' && (sort?.key === 'date' || sort?.key === 'time')) {
      const value = sort.key === 'date' ? recordDate : recordTime;
      return result.sort((a, b) => value(a).localeCompare(value(b)) * sort.dir);
    }
    if (!sort) return config.resource === 'products' ? result.sort(childProductsFirst) : result;
    const sortValue = row => config.resource === 'locations' ? locationTableValue(row, sort.key) : row[sort.key];
    return result.sort((a, b) =>
      String(sortValue(a) ?? '').localeCompare(
        String(sortValue(b) ?? ''), undefined, { numeric: true },
      ) * sort.dir,
    );
  }, [rows, query, status, sort, config.resource, salesFilters, locationFilterId, zoneFilter]);

  function resetFilters() {
    setQuery('');
    setStatus('');
    setLocationFilterId('');
    setZoneFilter('');
    setSalesFilters({ promoter: '', product: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', amountOrder: '' });
    setSort(null);
    setPage(1);
  }

  function updateSalesFilter(key, value) {
    setSalesFilters((currentFilters) => ({ ...currentFilters, [key]: value }));
    setPage(1);
  }

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  useLayoutEffect(() => {
    tableViewport.current.scrollTop = 0;
  }, [current, size, sort, query, status, salesFilters, locationFilterId, zoneFilter]);
  const visible = filtered.slice((current - 1) * size, current * size);
  const protectedRecord = ['sales', 'attendance'].includes(config.resource);

  function open(mode, row) {
    setDeleteResult(null);
    let draft = row
        ? { ...row }
        : Object.fromEntries(config.fields.map((field) => [
            field.key,
            field.key === 'targetHours' ? 8
            : field.key === 'presenceIntervalMinutes' ? 15
            : field.key === 'shiftTimezone' ? 'Asia/Kolkata'
            : field.key === 'shiftStartsAt' ? '09:00'
            : field.key === 'shiftEndsAt' ? '17:00'
            : field.type === 'select'
              ? field.options[0]
            : field.key === 'geofenceRadiusMeters' ? 10
              : field.key === 'locationId' ? (locationOptions[0]?.id || '')
              : config.resource === 'products' && field.key === 'price' ? 0
                : '',
          ]));
    if (config.resource === 'products') {
      const role = row ? productRole(row) : 'PARENT';
      draft = { ...draft, role,
        name: row?.name || '', imageUrl: row?.imageUrl || '', status: row?.status || 'Active',
        totalPrice: row ? row.totalPrice ?? row.price ?? '' : '', totalQuantity: row ? row.totalQuantity ?? 1 : '',
        parentIds: row ? [...parentIdsFor(row)] : [] };
    }
    setCreatingParent(false);
    setModal({ mode, row: draft });
    setError('');
  }

  useEffect(() => {
    if (startCreating && config.resource === 'promoters') open('new');
  }, [startCreating, config.resource]);

  async function save(event) {
    event.preventDefault();
    if (busy || masterEditing) return;
    setError('');
    setBusy(true);
    try {
      const draft = config.resource === 'products' ? prepareProductPricing(modal.row, rows) : modal.row;
      await repo.save(draft);
      setModal(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function createParentForChild(draft) {
    const prepared = prepareProductPricing({ ...draft, role: 'PARENT' }, rows);
    const saved = await repo.save(prepared);
    setRows(currentRows => [...currentRows.filter(row => row.id !== saved.id), saved]);
    setModal(current => current && ({ ...current, row: { ...current.row,
      parentIds: [...new Set([...parentIdsFor(current.row), saved.id])] } }));
    await load();
    return saved;
  }

  function openLocationStock(product) {
    const available = locationOptions.filter(location => isProductAvailableAt(product, location.id));
    setStockProduct(product);
    setStockLocationId(available[0]?.id || '');
    setStockValues(available.map(location => ({ locationId: location.id,
      stock: product.locationStocks?.find(balance => balance.locationId === location.id)?.stock ?? 0 })));
    setError('');
  }

  async function saveLocationStocks(event) {
    event.preventDefault();
    if (busy || masterEditing) return;
    if (!stockLocationId || !stockValues.length) {
      setError('Select a store or add a new one first.');
      return;
    }
    if (stockValues.some(value => !Number.isInteger(value.stock) || value.stock < 0 || value.stock > 2147483647)) {
      setError('Stock for every store must be a whole number from 0 to 2,147,483,647.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const changed = stockValues.filter(value =>
        value.stock !== (stockProduct.locationStocks?.find(item => item.locationId === value.locationId)?.stock ?? 0));
      if (changed.length) await updateProductLocationStocks(stockProduct, changed);
      setStockProduct(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(ids) {
    if (busy) return;
    const requested = [...new Set(ids)];
    if (!requested.length) return;
    if (config.resource === 'locations') {
      const locationNames = requested.map(id => rows.find(row => row.id === id)?.name || 'this store');
      if (!window.confirm(`Deleting ${locationNames.join(', ')} will unlink promoter assignments and keep historical names. Stores with stock or sales cannot be deleted. Continue?`)) return;
    }
    let productChildrenToDelink = [];
    if (config.resource === 'products') {
      const parentIds = new Set(requested.filter(id => rows.some(row => row.id === id && productRole(row) === 'PARENT')));
      productChildrenToDelink = rows.filter(row => productRole(row) === 'CHILD' && parentIdsFor(row).some(id => parentIds.has(id)));
      if (productChildrenToDelink.length) {
        const parentNames = [...parentIds].map(id => rows.find(row => row.id === id)?.name).filter(Boolean);
        if (!window.confirm(`Delink ${productChildrenToDelink.length} child product(s) from ${parentNames.join(', ')}? Their other parent links will stay.`)) return;
      }
    }
    const deletePrompt = config.resource === 'sales'
      ? `Delete ${requested.length} sale record(s)? Confirmed sales will be removed from reports and their quantities restored to the recorded store. Older sales without a recorded store cannot be deleted.`
      : `Delete ${requested.length} record(s)?`;
    if (config.resource !== 'locations' && !productChildrenToDelink.length && !window.confirm(deletePrompt)) return;
    // Delete selected children first so the parent foreign key stays valid.
    if (config.resource === 'products') requested.sort((a, b) =>
      Number(productRole(rows.find(row => row.id === b)) === 'CHILD') -
      Number(productRole(rows.find(row => row.id === a)) === 'CHILD'),
    );
    setBusy(true);
    setError('');
    setDeleteResult(null);
    const deleted = new Set();
    const failures = [];
    try {
      if (productChildrenToDelink.length && !window.confirm(deletePrompt)) return;
      for (const child of productChildrenToDelink) {
        const parentIds = parentIdsFor(child).filter(id => !requested.includes(id));
        try {
          await repo.save({ id: child.id, parentIds });
        } catch (failure) {
          const name = child.name || child.sku || child.id;
          failures.push({ id: child.id, name, reason: `Could not remove its parent links: ${failure.message}` });
        }
      }
      if (productChildrenToDelink.length) {
        if (failures.length) {
          await load();
          setDeleteResult({ total: requested.length, deleted: 0, failures });
          return;
        }
      }
      for (const id of requested) {
        try {
          await repo.remove(id);
          deleted.add(id);
        } catch (failure) {
          const row = rows.find(record => record.id === id);
          failures.push({ id, name: row?.name || row?.sku || row?.employeeCode || id, reason: failure.message });
        }
      }
      await load();
      setSelected(currentSelection => currentSelection.filter(id => !deleted.has(id)));
      if (deleted.has(locationFilterId)) setLocationFilterId('');
      setDeleteResult({ total: requested.length, deleted: deleted.size, failures });
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv(options) {
    const escape = (value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
    let exportRows = filtered;
    if (config.resource === 'sales' && options) {
      exportRows = filtered.filter((row) => {
        if (options.rangeType === 'days') {
          const date = recordDate(row);
          return date >= options.fromDay && date <= options.toDay;
        }
        const time = recordTime(row);
        return time && (options.fromTime <= options.toTime
          ? time >= options.fromTime && time <= options.toTime
          : time >= options.fromTime || time <= options.toTime);
      });
    }
    const exportFields = config.resource === 'products' ? [...config.fields, { key: 'id', label: 'Product ID' }, { key: 'parentIds', label: 'Parent IDs' }] : config.fields;
    const csv = [
      exportFields.map((field) => escape(field.label)).join(','),
      ...exportRows.map((row) =>
        exportFields.map((field) => escape(
          config.resource === 'products' ? productPricingValue(row, field.key)
            : config.resource === 'sales' && field.key === 'product' ? saleProductSummary(row)
            : config.resource === 'sales' && field.key === 'date' ? displayDate(row)
            : config.resource === 'sales' && field.key === 'time' ? displayTime(row)
              : field.key === 'locationId' ? row.location || locationOptions.find(location => location.id === row.locationId)?.name || row.locationId
                : row[field.key],
        )).join(','),
      ),
    ].join('\n');
    const name = (options?.name || (config.resource === 'locations' ? 'stores' : config.resource))
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-');
    const filename = `${name || config.title.toLowerCase()}.csv`;
    const resources = { products: 'PRODUCT', locations: 'LOCATION', promoters: 'PROMOTER', sales: 'SALES' };
    const filters = { search: query.slice(0, 200), status, locationId: locationFilterId };
    if (config.resource === 'sales') Object.assign(filters, {
      promoter: salesFilters.promoter, product: salesFilters.product.slice(0, 200),
      from: salesFilters.fromDate, to: salesFilters.toDate, minAmount: salesFilters.minAmount,
      maxAmount: salesFilters.maxAmount, amountOrder: salesFilters.amountOrder,
      ...(options?.rangeType === 'days' ? { reportFrom: options.fromDay, reportTo: options.toDay }
        : { fromTime: options?.fromTime, toTime: options?.toTime }),
    });
    setExporting(true);
    try {
      await recordReportExport(resources[config.resource], filename, exportRows.length, filters);
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportOptions(null);
    } catch (failure) {
      setError('Could not export CSV. ' + failure.message);
    } finally {
      setExporting(false);
    }
  }

  function beginExport() {
    setError('');
    if (config.resource === 'sales') setExportOptions(initialExport());
    else exportCsv();
  }

  function submitExport(event) {
    event.preventDefault();
    if (exportOptions.rangeType === 'days' && exportOptions.fromDay > exportOptions.toDay) {
      setError('The end date must be on or after the start date.');
      return;
    }
    if (!exportOptions.name.trim()) {
      setError('Enter a name for the export file.');
      return;
    }
    setError('');
    exportCsv(exportOptions);
  }

  function renderRecordField(field) {
    const readOnly = modal.mode === 'view' || busy;
    if (field.type === 'city') return <LocationCityFields key={field.key} value={modal.row.city} disabled={readOnly}
      onChange={city => setModal(current => ({ ...current, row: { ...current.row, city } }))} />;
    if (field.type === 'category' || field.type === 'location') {
      const category = field.type === 'category';
      const options = category ? categoryOptions : locationOptions;
      const selectedId = category
        ? modal.row.categoryId || categoryOptions.find(option => option.name.toLowerCase() === String(modal.row.category || '').toLowerCase())?.id || ''
        : modal.row.locationId || '';
      return <MasterSelect key={field.key} label={field.label} singular={category ? 'category' : 'location'}
        options={options} value={selectedId} disabled={readOnly}
        loading={category ? categoriesLoading : locationsLoading} error={category ? categoryError : locationError}
        required={!category} maxLength={category ? 120 : 160} onCreate={category ? createCategory : createLocation} onEditingChange={setMasterEditing}
        onChange={(id, saved) => {
          const choice = saved || options.find(option => option.id === id);
          setModal(currentModal => currentModal && ({ ...currentModal, row: { ...currentModal.row,
            ...(category ? { categoryId: id, category: choice?.name || '' } : { locationId: id, location: choice?.name || '' }),
          } }));
        }} />;
    }
    return <label key={field.key}>{field.label}{field.type === 'select'
      ? <select disabled={readOnly} value={modal.row[field.key] ?? ''} onChange={event => setModal({ ...modal, row: { ...modal.row, [field.key]: event.target.value } })}>
        {field.options.map(option => <option key={option} value={option}>{field.unit ? `Every ${option} ${field.unit}` : option || 'Unassigned'}</option>)}
      </select>
      : <input readOnly={readOnly || (config.resource === 'products' && field.key === 'stockByLocation')}
        required={!['mobile', 'email', 'departure', 'arrival', 'stockByLocation', 'imageUrl', 'latitude', 'longitude'].includes(field.key)} type={field.type}
        min={field.min ?? (field.type === 'number' ? 0 : undefined)} max={field.max} step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
        value={modal.row[field.key] ?? ''}
        onChange={event => setModal({ ...modal, row: { ...modal.row, [field.key]: field.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value } })} />}
      {config.resource === 'products' && field.key === 'imageUrl' && modal.row.imageUrl && <img className="product-image-preview" src={modal.row.imageUrl} alt={`${modal.row.name || 'Product'} preview`} />}
    </label>;
  }

  const salesProductOptions = useMemo(() => {
    if (!isSales) return [];
    const catalogByName = new Map(Object.values(productsById).map(product => [product.name, product]));
    const names = rows.flatMap(row => String(row.product || '').split(',').map(name => name.trim())).filter(Boolean);
    return [...new Set(names)].sort((left, right) =>
      childProductsFirst(catalogByName.get(left), catalogByName.get(right)) || left.localeCompare(right));
  }, [isSales, productsById, rows]);

  const selectAllHeader = <th className="selection-column"><input aria-label="Select all visible" type="checkbox"
    checked={visible.length > 0 && visible.every(row => selected.includes(row.id))}
    onChange={event => setSelected(event.target.checked
      ? [...new Set([...selected, ...visible.map(row => row.id)])]
      : selected.filter(id => !visible.some(row => row.id === id)))} /></th>;
  const selectionCell = (row, index) => <td className="selection-column"><input aria-label={`Select row ${index + 1}`} type="checkbox"
    checked={selected.includes(row.id)}
    onChange={event => setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} /></td>;

  function renderTableValue(field, row) {
    if (isSales) return saleTableValue(field, row, productsById, () => open('view', row));
    if (config.resource === 'products') return <ProductTableCell product={row} field={field} onShowParents={setParentDetails} />;
    if (config.resource === 'locations') return locationTableValue(row, field) || '—';
    if (field === 'locationId') return row.location || locationOptions.find(location => location.id === row.locationId)?.name || row.locationId || '—';
    if (field !== 'status') return row[field] ?? '—';
    if (config.resource !== 'promoters') {
      return <span className={`status ${String(row.status).toLowerCase().replaceAll(' ', '-')}`}>{row.status}</span>;
    }
    const active = row.status === 'Active';
    return <button type="button" className={`promoter-status-toggle ${active ? 'is-active' : 'is-inactive'}`}
      aria-pressed={active} aria-label={`Set ${row.name} ${active ? 'inactive' : 'active'}`} title="Click to change status"
      disabled={busy} onClick={() => togglePromoterStatus(row)}>
      <span className="promoter-status-knob" aria-hidden="true" />{row.status}
    </button>;
  }

  return <>
    <section className="panel table-panel">
      <div className="table-controls">
        <div className="toolbar">
          {!protectedRecord && <button className="green" onClick={() => open('new')}><Plus />New</button>}
          {config.resource === 'locations' && <label className="location-picker">Store name
            <select aria-label="Select store" value={locationFilterId} disabled={busy || loading}
              onChange={event => {
                if (event.target.value === '__add_new__') { setLocationFilterId(''); open('new'); }
                else { setLocationFilterId(event.target.value); setPage(1); }
              }}>
              <option value="">All stores</option>
              {rows.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
              <option value="__add_new__">+ Add new store...</option>
            </select>
          </label>}
          {config.resource === 'locations' && <label className="location-picker">Zone
            <select value={zoneFilter} onChange={event => { setZoneFilter(event.target.value); setPage(1); }}>
              <option value="">All zones</option>
              {[...zones, 'Unassigned'].map(zone => <option key={zone}>{zone}</option>)}
            </select>
          </label>}
          {selected.length > 0 && config.resource !== 'attendance' && <button className="red" disabled={busy} onClick={() => remove(selected)}><Trash2 />{selected.length} selected · Delete</button>}
          {config.resource !== 'locations' && <button className="plain" aria-expanded={!!filter} onClick={() => setFilter(!filter)}><Filter />Filter</button>}
          <button className="plain" onClick={load}><RefreshCw />Refresh</button>
          <div className="spacer" />
          <div className="search-field"><Search aria-hidden="true" /><input aria-label="Search records" placeholder="Search records…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} /></div>
          <button className={protectedRecord ? 'blue' : 'plain'} disabled={exporting || loading} onClick={beginExport}><Download />{exporting ? 'Exporting…' : 'Export'}</button>
        </div>
        {filter && <div className="filters">
          <label>Status <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {[...new Set(rows.map((row) => row.status))].filter(Boolean).map((item) => <option key={item}>{item}</option>)}
          </select></label>
          {config.resource === 'sales' && <>
            <label>Promoter <select value={salesFilters.promoter} onChange={(event) => updateSalesFilter('promoter', event.target.value)}>
              <option value="">All promoters</option>
              {[...new Set(rows.map((row) => row.promoter).filter(Boolean))].sort().map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label>Product <select value={salesFilters.product} onChange={(event) => updateSalesFilter('product', event.target.value)}>
              <option value="">All products</option>
              {salesProductOptions.map(item => <option key={item}>{item}</option>)}
            </select></label>
            <label>From date <input type="date" value={salesFilters.fromDate} onChange={(event) => updateSalesFilter('fromDate', event.target.value)} /></label>
            <label>To date <input type="date" value={salesFilters.toDate} onChange={(event) => updateSalesFilter('toDate', event.target.value)} /></label>
            <label>Min amount <input type="number" min="0" placeholder="Any" value={salesFilters.minAmount} onChange={(event) => updateSalesFilter('minAmount', event.target.value)} /></label>
            <label>Max amount <input type="number" min="0" placeholder="Any" value={salesFilters.maxAmount} onChange={(event) => updateSalesFilter('maxAmount', event.target.value)} /></label>
            <label>Sales amount <select value={salesFilters.amountOrder} onChange={(event) => updateSalesFilter('amountOrder', event.target.value)}>
              <option value="">Default order</option><option value="highest">Highest sales</option><option value="lowest">Lowest sales</option>
            </select></label>
          </>}
          <button className="plain" onClick={resetFilters}>Reset</button>
        </div>}
        {error && <div role="alert" className="error">{error}</div>}
        {deleteResult && <div className={`delete-result ${deleteResult.failures.length ? 'delete-partial' : 'delete-success'}`}
          role={deleteResult.failures.length ? 'alert' : 'status'}>
          <strong>Deleted {deleteResult.deleted} of {deleteResult.total} selected records.</strong>
          {deleteResult.failures.length > 0 && <>
            <p>{deleteResult.failures.length} could not be deleted and remain selected:</p>
            <ul>{deleteResult.failures.map(failure => <li key={failure.id}><strong>{failure.name}:</strong> {failure.reason}</li>)}</ul>
          </>}
        </div>}
      </div>
      <div ref={tableViewport} className="tablewrap" role="region" aria-label={config.title + ' table'} tabIndex={0}><table className={config.resource === 'products' ? 'catalog-table' : undefined}>
        <thead><tr>
          {!isSales && selectAllHeader}
          <th className="row-number-column">{isSales ? 'Sr. no.' : '#'}</th>
          {tableFields.map((field) => <th key={field.key}>{isSales && field.key === 'image' ? field.label :
            <button className="sort" onClick={() => { setSalesFilters((currentFilters) => ({ ...currentFilters, amountOrder: '' })); setSort({ key: field.key, dir: sort?.key === field.key ? -sort.dir : 1 }); }}>{field.label} <span>↕</span></button>}</th>)}
          <th className="actions-column">Actions</th>
        </tr></thead>
        <tbody>
          {visible.map((row, index) => <tr key={row.id} className={selected.includes(row.id) ? 'selected' : ''}>
            {!isSales && selectionCell(row, index)}
            <td className="row-number-column">{(current - 1) * size + index + 1}</td>
            {tableFields.map(({ key }) => <td key={key}
              className={config.resource === 'products' ? `catalog-col-${key}` : isSales && key === 'product' ? 'sales-products-cell' : undefined}>
              {renderTableValue(key, row)}
            </td>)}
            <td className="actions-column"><RowActions label={`More actions for ${row.name || row.orderNumber || 'row ' + ((current - 1) * size + index + 1)}`} items={[
              { label: 'View details', icon: Eye, onSelect: () => open('view', row) },
              canEditSales && config.resource === 'sales' && { label: 'Edit', icon: Pencil, disabled: busy, onSelect: () => setSaleToEdit(row) },
              !protectedRecord && { label: 'Edit', icon: Pencil, disabled: busy, onSelect: () => open('edit', row) },
              config.resource === 'products' && { label: 'Manage store stock', icon: Warehouse, disabled: busy || locationsLoading || !!locationError, onSelect: () => openLocationStock(row) },
              onExportAccess && { label: 'Export login CSV', icon: KeyRound, disabled: row.status !== 'Active', onSelect: () => onExportAccess(row) },
              config.resource === 'promoters' && { label: 'Set online password', icon: LockKeyhole, disabled: busy, onSelect: () => setPasswordPromoter(row) },
              config.resource === 'promoters' && row.coordinateRequest && { label: 'Review store coordinate request', icon: MapPin, disabled: busy, onSelect: () => setCoordinatePromoter(row) },
            ]} /></td>
          </tr>)}
          {!visible.length && <tr><td colSpan={tableFields.length + (isSales ? 2 : 3)} className="empty">{loading ? 'Loading records…' : 'No records found'}</td></tr>}
        </tbody>
      </table></div>
      <footer className="pagination">
        <span>Showing {filtered.length ? (current - 1) * size + 1 : 0} to {Math.min(current * size, filtered.length)} of {filtered.length} entries</span>
        <div><label>Show <select value={size} onChange={(event) => { setSize(+event.target.value); setPage(1); }}>{[10, 20, 50, 100].map((number) => <option key={number}>{number}</option>)}</select> entries</label>
          <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></button><b>{current}</b><button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight /></button>
        </div>
      </footer>
    </section>
    {parentDetails && <LinkedParentsDialog product={parentDetails} onClose={() => setParentDetails(null)} />}
    {canEditSales && saleToEdit && <React.Suspense fallback={<p role="status">Loading sale editor…</p>}>
      <SaleEditDialog sale={saleToEdit} onClose={() => setSaleToEdit(null)} onSaved={() => { setSaleToEdit(null); void load(); }} />
    </React.Suspense>}
    {passwordPromoter && <PromoterPasswordDialog promoter={passwordPromoter} onClose={() => setPasswordPromoter(null)} />}
    {coordinatePromoter && <PromoterCoordinateDialog promoter={coordinatePromoter} onClose={() => setCoordinatePromoter(null)} onReviewed={() => void load()} />}
    {modal && isSales && modal.mode === 'view' && <SaleDetailsDialog sale={modal.row} productsById={productsById} onClose={() => setModal(null)} />}
    {modal && !(isSales && modal.mode === 'view') && <div className="overlay" onClick={() => !busy && setModal(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={config.singular} onClick={(event) => event.stopPropagation()}>
        <header><h2>{modal.mode === 'new' ? 'New' : modal.mode === 'edit' ? 'Edit' : 'View'} {config.singular}</h2><button aria-label="Close" onClick={() => setModal(null)} disabled={busy}><X /></button></header>
        <form onSubmit={save}>
          {config.resource === 'products' ? <>
            <ProductPricingFields product={modal.row} products={rows} readOnly={modal.mode === 'view' || busy} creating={modal.mode === 'new'}
              locations={locationOptions} locationsLoading={locationsLoading} locationError={locationError}
              onCreateParent={() => setCreatingParent(true)} onChange={row => setModal(current => current && ({ ...current, row }))} />
            <details className="product-admin-options"><summary>Category and administrative options</summary>
              <div className="formgrid">{renderRecordField({ key: 'category', label: 'Category (optional)', type: 'category' })}
                {renderRecordField({ key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] })}
                {modal.row.sku && <label>SKU<input readOnly value={modal.row.sku} /></label>}
              </div>
            </details>
          </> : <div className="formgrid">{config.fields.map(renderRecordField)}
            {config.resource === 'promoters' && modal.mode === 'new' &&
              <label>Online password<input type="password" autoComplete="new-password" required minLength={8} maxLength={72}
                placeholder="At least 8 characters" value={modal.row.initialPassword || ''}
                onChange={event => setModal({ ...modal, row: { ...modal.row, initialPassword: event.target.value } })} /></label>}
          </div>}

          {config.resource === 'promoters' && (modal.row.latitude == null || modal.row.latitude === '' ||
            modal.row.longitude == null || modal.row.longitude === '') &&
            <p className="presence-muted">Enter both store coordinates to enable GPS-verified presence.</p>}
          {locationError && <p className="error" role="alert">Unable to load stores: {locationError}</p>}
          {error && <p className="error">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setModal(null)} disabled={busy}>Close</button>{modal.mode !== 'view' && <button className="blue" disabled={busy || masterEditing || (config.resource === 'products' && creatingParent) || (config.resource === 'promoters' && (locationsLoading || !!locationError))}>{busy ? 'Saving…' : 'Save record'}</button>}</footer>
        </form>
      </section>
    </div>}
    {modal && creatingParent && <PriceSourceDialog onCreate={createParentForChild} onClose={() => setCreatingParent(false)}
      locations={locationOptions} locationsLoading={locationsLoading} locationError={locationError} />}
    {stockProduct && <div className="overlay" onClick={() => !busy && setStockProduct(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={`Store stock for ${stockProduct.name}`} onClick={(event) => event.stopPropagation()}>
        <header><h2>Store stock · {stockProduct.name}</h2><button aria-label="Close" onClick={() => setStockProduct(null)} disabled={busy}><X /></button></header>
        <form onSubmit={saveLocationStocks}>
          <div className="formgrid">
            <MasterSelect label="Store name" singular="location" options={stockLocationOptions} value={stockLocationId}
              loading={locationsLoading} disabled={busy} error={locationError}
              onCreate={stockProduct.locationIds == null ? createLocation : undefined} onEditingChange={setMasterEditing}
              onChange={id => {
                setStockLocationId(id);
                if (id) setStockValues(values => values.some(value => value.locationId === id) ? values : [
                  ...values, { locationId: id, stock: stockProduct.locationStocks?.find(location => location.locationId === id)?.stock ?? 0 },
                ]);
              }} />
            <label>Available stock
              <input required type="number" min="0" max="2147483647" step="1" disabled={busy || !stockLocationId}
                value={stockValues.find(value => value.locationId === stockLocationId)?.stock ?? 0}
                onChange={event => {
                  const stock = event.target.value === '' ? '' : Number(event.target.value);
                  setStockValues(values => values.some(value => value.locationId === stockLocationId)
                    ? values.map(value => value.locationId === stockLocationId ? { ...value, stock } : value)
                    : [...values, { locationId: stockLocationId, stock }]);
                }} />
            </label>
            <p className="stock-selection-help">Choose a store to edit its stock. Changes for other stores are kept when you switch.</p>
          </div>
          {locationError && <p className="error" role="alert">Unable to load stores: {locationError}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setStockProduct(null)} disabled={busy}>Cancel</button><button className="blue" disabled={busy || masterEditing || locationsLoading || !!locationError || !stockValues.length}>{busy ? 'Saving…' : 'Save store stock'}</button></footer>
        </form>
      </section>
    </div>}
    {exportOptions && <div className="overlay" onClick={() => setExportOptions(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label="Export sales" onClick={(event) => event.stopPropagation()}>
        <header><h2>Export sales</h2><button aria-label="Close" onClick={() => setExportOptions(null)}><X /></button></header>
        <form onSubmit={submitExport}>
          <div className="formgrid">
            <label className="export-wide">Export name<input autoFocus required value={exportOptions.name} onChange={(event) => setExportOptions({ ...exportOptions, name: event.target.value })} placeholder="Enter a name for this export" /></label>
            <fieldset className="export-wide export-period"><legend>Choose period</legend>
              <label><input type="radio" name="rangeType" value="days" checked={exportOptions.rangeType === 'days'} onChange={() => setExportOptions({ ...exportOptions, rangeType: 'days' })} /> Day to day</label>
              <label><input type="radio" name="rangeType" value="times" checked={exportOptions.rangeType === 'times'} onChange={() => setExportOptions({ ...exportOptions, rangeType: 'times' })} /> Time to time</label>
            </fieldset>
            {exportOptions.rangeType === 'days' ? <>
              <label>From day<input type="date" required value={exportOptions.fromDay} onChange={(event) => setExportOptions({ ...exportOptions, fromDay: event.target.value })} /></label>
              <label>To day<input type="date" required value={exportOptions.toDay} onChange={(event) => setExportOptions({ ...exportOptions, toDay: event.target.value })} /></label>
            </> : <>
              <label>From time<input type="time" required value={exportOptions.fromTime} onChange={(event) => setExportOptions({ ...exportOptions, fromTime: event.target.value })} /></label>
              <label>To time<input type="time" required value={exportOptions.toTime} onChange={(event) => setExportOptions({ ...exportOptions, toTime: event.target.value })} /></label>
            </>}
          </div>
          {error && <p className="error">{error}</p>}
          <footer><button type="button" className="plain" disabled={exporting} onClick={() => setExportOptions(null)}>Cancel</button><button className="blue" disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</button></footer>
        </form>
      </section>
    </div>}
  </>;
}
