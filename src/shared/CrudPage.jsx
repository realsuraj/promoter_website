import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Filter, Download, Eye, Pencil, Trash2, X, ChevronLeft, Warehouse, Package,
  ChevronDown, ChevronRight, RefreshCw, KeyRound, LockKeyhole, MapPin, Search,
} from 'lucide-react';
import { recordReportExport, repository, updateProductLocationStocks } from '../core/api.js';
import MasterSelect from './MasterSelect.jsx';
import useMasterList from './useMasterList.js';
import ProductPricingFields from '../features/ProductPricingFields.jsx';
import PriceSourceDialog from '../features/PriceSourceDialog.jsx';
import PromoterPasswordDialog from '../features/PromoterPasswordDialog.jsx';
import PromoterCoordinateDialog from '../features/PromoterCoordinateDialog.jsx';
import { ProductTableCell, LinkedParentsDialog } from '../features/ProductTableCells.jsx';
import { isProductAvailableAt, parentIdsFor, productRole, prepareProductPricing, productPricingValue } from '../features/productPricing.js';


const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const initialExport = () => ({
  name: 'sales-export',
  rangeType: 'days',
  fromDay: today(),
  toDay: today(),
  fromTime: '00:00',
  toTime: '23:59',
});

function recordDate(record) {
  if (record.createdAt && String(record.createdAt).length > 10) {
    const value = new Date(record.createdAt);
    if (!Number.isNaN(value.getTime())) {
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
  }
  const value = record.createdAt || record.date || '';
  return String(value).slice(0, 10);
}

function recordTime(record) {
  if (record.createdAt && String(record.createdAt).length > 10) {
    const value = new Date(record.createdAt);
    if (!Number.isNaN(value.getTime())) {
      return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
    }
    return String(record.createdAt).slice(11, 16);
  }
  if (record.time) return String(record.time).slice(0, 5);
  return '00:00';
}

function displayDate(record) {
  const value = record.createdAt && String(record.createdAt).length > 10
    ? new Date(record.createdAt)
    : null;
  return value && !Number.isNaN(value.getTime())
    ? new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: '2-digit' }).format(value)
    : recordDate(record);
}

function displayTime(record) {
  const value = record.createdAt && String(record.createdAt).length > 10
    ? new Date(record.createdAt)
    : null;
  return value && !Number.isNaN(value.getTime())
    ? new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(value)
    : recordTime(record);
}

function saleProductSummary(sale) {
  if (!Array.isArray(sale.items) || !sale.items.length) return sale.product || '';
  return sale.items.map(item => {
    const parent = `${item.productName || item.name || 'Product'} × ${item.quantity ?? 0}`;
    const children = Array.isArray(item.children) ? item.children : [];
    return children.length
      ? `${parent} (${children.map(child => `${child.productName || child.name || 'Child'} × ${child.quantity ?? 0}`).join(', ')})`
      : parent;
  }).join('; ');
}

function SalesProductThumb({ product, child = false }) {
  const imageUrl = product?.imageUrl || '';
  const [failedUrl, setFailedUrl] = useState('');
  return imageUrl && failedUrl !== imageUrl
    ? <img className={`sales-product-thumb ${child ? 'sales-child-thumb' : ''}`} src={imageUrl} alt="" loading="lazy" onError={() => setFailedUrl(imageUrl)} />
    : <span className={`sales-product-thumb sales-product-placeholder ${child ? 'sales-child-thumb' : ''}`} aria-hidden="true"><Package /></span>;
}

function SalesProductsCell({ sale, productsById }) {
  return <div className="sales-products">{sale.items.map((item, itemIndex) => {
    const parentName = item.productName || item.name || 'Product';
    const key = `${item.productId ?? 'item'}-${itemIndex}`;
    const parent = <>
      <SalesProductThumb product={productsById[item.productId]} />
      <strong>{parentName} × {item.quantity ?? 0}</strong>
    </>;
    if (!Array.isArray(item.children) || !item.children.length) {
      return <div className="sales-pack-main" key={key}>{parent}</div>;
    }
    return <details className="sales-pack" key={key}>
      <summary className="sales-pack-main">{parent}<ChevronDown className="sales-pack-chevron" aria-hidden="true" /></summary>
      <ul className="sales-child-list">{item.children.map((child, childIndex) =>
        <li key={`${child.productId ?? 'child'}-${childIndex}`}>
          <SalesProductThumb product={productsById[child.productId]} child />
          <span>{child.productName || child.name || 'Child'} × {child.quantity ?? 0}</span>
        </li>)}</ul>
    </details>;
  })}</div>;
}

export default function CrudPage({ config, onExportAccess }) {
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
  const [salesFilters, setSalesFilters] = useState({ promoter: '', product: '', fromDate: '', toDate: '', minAmount: '', maxAmount: '', amountOrder: '' });
  const [filter, setFilter] = useState(false);
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [sort, setSort] = useState(null);
  const [modal, setModal] = useState(null);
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
  const tableFields = config.resource === 'products' ? [
    { key: 'name', label: 'Product' }, { key: 'role', label: 'Kind' },
    { key: 'totalPrice', label: 'Price (₹)' }, { key: 'totalQuantity', label: 'Pack quantity' },
    { key: 'parents', label: 'Linked parents' },
    { key: 'status', label: 'Status' },
  ] : config.resource === 'promoters'
    ? config.fields.filter(field => ['employeeCode','name','locationId','mobile','status'].includes(field.key))
    : config.resource === 'attendance'
      ? config.fields.filter(field => ['recordType','promoter','location','date','verifiedMinutes','status'].includes(field.key))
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
      setRows(await repo.list());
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
    return sort
      ? result.sort((a, b) =>
          String(a[sort.key] ?? '').localeCompare(
            String(b[sort.key] ?? ''), undefined, { numeric: true },
          ) * sort.dir,
        )
      : result;
  }, [rows, query, status, sort, config.resource, salesFilters, locationFilterId]);

  function resetFilters() {
    setQuery('');
    setStatus('');
    setLocationFilterId('');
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
  }, [current, size, sort, query, status, salesFilters, locationFilterId]);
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
      setError('Select a kiosk/location or add a new one first.');
      return;
    }
    if (stockValues.some(value => !Number.isInteger(value.stock) || value.stock < 0 || value.stock > 2147483647)) {
      setError('Stock for every kiosk must be a whole number from 0 to 2,147,483,647.');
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
      const locationNames = requested.map(id => rows.find(row => row.id === id)?.name || 'this location');
      if (!window.confirm(`Deleting ${locationNames.join(', ')} will unlink promoter assignments and keep historical names. Locations with stock or sales cannot be deleted. Continue?`)) return;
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
      ? `Delete ${requested.length} sale record(s)? Confirmed sales will be removed from reports and their quantities restored to the recorded kiosk. Older sales without a recorded kiosk cannot be deleted.`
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
        return options.fromTime <= options.toTime
          ? time >= options.fromTime && time <= options.toTime
          : time >= options.fromTime || time <= options.toTime;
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
    const name = (options?.name || config.resource)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-');
    const filename = `${name || config.resource}.csv`;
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
        {field.options.map(option => <option key={option} value={option}>{field.unit ? `Every ${option} ${field.unit}` : option}</option>)}
      </select>
      : <input readOnly={readOnly || (config.resource === 'products' && field.key === 'stockByLocation')}
        required={!['mobile', 'email', 'departure', 'arrival', 'stockByLocation', 'imageUrl', 'latitude', 'longitude'].includes(field.key)} type={field.type}
        min={field.min ?? (field.type === 'number' ? 0 : undefined)} max={field.max} step={field.step ?? (field.type === 'number' ? 'any' : undefined)}
        value={config.resource === 'sales' && field.key === 'date' ? recordDate(modal.row) : config.resource === 'sales' && field.key === 'time' ? recordTime(modal.row) : modal.row[field.key] ?? ''}
        onChange={event => setModal({ ...modal, row: { ...modal.row, [field.key]: field.type === 'number' && event.target.value !== '' ? Number(event.target.value) : event.target.value } })} />}
      {config.resource === 'products' && field.key === 'imageUrl' && modal.row.imageUrl && <img className="product-image-preview" src={modal.row.imageUrl} alt={`${modal.row.name || 'Product'} preview`} />}
    </label>;
  }

  return <>
    <section className="panel table-panel">
      <div className="table-controls">
        <div className="toolbar">
          {!protectedRecord && <button className="green" onClick={() => open('new')}><Plus />New</button>}
          {config.resource === 'locations' && <label className="location-picker">Location
            <select aria-label="Select location" value={locationFilterId} disabled={busy || loading}
              onChange={event => {
                if (event.target.value === '__add_new__') { setLocationFilterId(''); open('new'); }
                else { setLocationFilterId(event.target.value); setPage(1); }
              }}>
              <option value="">All locations</option>
              {rows.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
              <option value="__add_new__">+ Add new location...</option>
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
              {[...new Set(rows.flatMap((row) => String(row.product || '').split(',').map((product) => product.trim())).filter(Boolean))].sort().map((item) => <option key={item}>{item}</option>)}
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
          <th className="selection-column"><input aria-label="Select all visible" type="checkbox" checked={visible.length > 0 && visible.every((row) => selected.includes(row.id))} onChange={(event) => setSelected(event.target.checked ? [...new Set([...selected, ...visible.map((row) => row.id)])] : selected.filter((id) => !visible.some((row) => row.id === id)))} /></th>
          <th className="row-number-column">#</th>
          {tableFields.map((field) => <th key={field.key}><button className="sort" onClick={() => { setSalesFilters((currentFilters) => ({ ...currentFilters, amountOrder: '' })); setSort({ key: field.key, dir: sort?.key === field.key ? -sort.dir : 1 }); }}>{field.label} <span>↕</span></button></th>)}
          <th className="actions-column">Actions</th>
        </tr></thead>
        <tbody>
          {visible.map((row, index) => <tr key={row.id} className={selected.includes(row.id) ? 'selected' : ''}>
            <td className="selection-column"><input aria-label={`Select row ${index + 1}`} type="checkbox" checked={selected.includes(row.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} /></td>
            <td className="row-number-column">{(current - 1) * size + index + 1}</td>
            {tableFields.map((field) => <td key={field.key} className={config.resource === 'products' ? `catalog-col-${field.key}` : config.resource === 'sales' && field.key === 'product' ? 'sales-products-cell' : undefined}>{config.resource === 'products' ? <ProductTableCell product={row} field={field.key} onShowParents={setParentDetails} /> : config.resource === 'sales' && field.key === 'product' && Array.isArray(row.items) && row.items.length ? <SalesProductsCell sale={row} productsById={productsById} /> : config.resource === 'promoters' && field.key === 'status' ? <button type="button" className={`promoter-status-toggle ${row.status === 'Active' ? 'is-active' : 'is-inactive'}`} aria-pressed={row.status === 'Active'} aria-label={`Set ${row.name} ${row.status === 'Active' ? 'inactive' : 'active'}`} title="Click to change status" disabled={busy} onClick={() => togglePromoterStatus(row)}><span className="promoter-status-knob" aria-hidden="true" />{row.status}</button> : field.key === 'status' ? <span className={`status ${String(row[field.key]).toLowerCase().replaceAll(' ', '-')}`}>{row[field.key]}</span> : config.resource === 'sales' && field.key === 'orderNumber' && String(row[field.key] ?? '').length > 13 ? <span className="short-order-id" title={String(row[field.key])} aria-label={`Order ID ${row[field.key]}`}>{String(row[field.key]).slice(0, 13)}...</span> : config.resource === 'sales' && field.key === 'date' ? displayDate(row) : config.resource === 'sales' && field.key === 'time' ? displayTime(row) : field.key === 'locationId' ? row.location || locationOptions.find(location => location.id === row.locationId)?.name || row.locationId || '—' : row[field.key] ?? '—'}</td>)}
            <td className="actions-column"><div className="actions">
              <button title="View" aria-label="View" onClick={() => open('view', row)}><Eye /></button>
              {config.resource === 'products' && <button title="Manage kiosk stock" aria-label={`Manage kiosk stock for ${row.name}`} disabled={busy || locationsLoading || !!locationError} onClick={() => openLocationStock(row)}><Warehouse /></button>}
              {onExportAccess && <button title="Export login CSV" aria-label="Export login CSV for promoter" disabled={row.status !== 'Active'} onClick={() => onExportAccess(row)}><KeyRound /></button>}
              {config.resource === 'promoters' && <button title="Set online password" aria-label={`Set online password for ${row.name}`} disabled={busy} onClick={() => setPasswordPromoter(row)}><LockKeyhole /></button>}
              {config.resource === 'promoters' && row.coordinateRequest && <button type="button" className="coordinate-review-button"
                aria-label={`Review location request for ${row.name}`} disabled={busy} onClick={() => setCoordinatePromoter(row)}><MapPin />Review location</button>}
              {!protectedRecord && <><button title="Edit" aria-label="Edit" onClick={() => open('edit', row)}><Pencil /></button><button title="Delete" aria-label="Delete" disabled={busy} onClick={() => remove([row.id])}><Trash2 /></button></>}
              {config.resource === 'sales' && protectedRecord && <button title="Delete" aria-label="Delete" disabled={busy} onClick={() => remove([row.id])}><Trash2 /></button>}
            </div></td>
          </tr>)}
          {!visible.length && <tr><td colSpan={tableFields.length + 3} className="empty">{loading ? 'Loading records…' : 'No records found'}</td></tr>}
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
    {passwordPromoter && <PromoterPasswordDialog promoter={passwordPromoter} onClose={() => setPasswordPromoter(null)} />}
    {coordinatePromoter && <PromoterCoordinateDialog promoter={coordinatePromoter} onClose={() => setCoordinatePromoter(null)} onReviewed={() => void load()} />}
    {modal && <div className="overlay" onClick={() => !busy && setModal(null)}>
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
            <p className="presence-muted">Enter both kiosk coordinates to enable GPS-verified presence.</p>}
          {locationError && <p className="error" role="alert">Unable to load kiosk locations: {locationError}</p>}
          {error && <p className="error">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setModal(null)} disabled={busy}>Close</button>{modal.mode !== 'view' && <button className="blue" disabled={busy || masterEditing || (config.resource === 'products' && creatingParent) || (config.resource === 'promoters' && (locationsLoading || !!locationError))}>{busy ? 'Saving…' : 'Save record'}</button>}</footer>
        </form>
      </section>
    </div>}
    {modal && creatingParent && <PriceSourceDialog onCreate={createParentForChild} onClose={() => setCreatingParent(false)}
      locations={locationOptions} locationsLoading={locationsLoading} locationError={locationError} />}
    {stockProduct && <div className="overlay" onClick={() => !busy && setStockProduct(null)}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={`Kiosk stock for ${stockProduct.name}`} onClick={(event) => event.stopPropagation()}>
        <header><h2>Kiosk stock · {stockProduct.name}</h2><button aria-label="Close" onClick={() => setStockProduct(null)} disabled={busy}><X /></button></header>
        <form onSubmit={saveLocationStocks}>
          <div className="formgrid">
            <MasterSelect label="Kiosk / location" singular="location" options={stockLocationOptions} value={stockLocationId}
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
            <p className="stock-selection-help">Choose a location to edit its stock. Changes for other locations are kept when you switch.</p>
          </div>
          {locationError && <p className="error" role="alert">Unable to load kiosk locations: {locationError}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <footer><button type="button" className="plain" onClick={() => setStockProduct(null)} disabled={busy}>Cancel</button><button className="blue" disabled={busy || masterEditing || locationsLoading || !!locationError || !stockValues.length}>{busy ? 'Saving…' : 'Save kiosk stock'}</button></footer>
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
