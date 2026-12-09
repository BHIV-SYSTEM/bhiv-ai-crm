import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Package,
  Plus,
  Search,
  Edit2,
  Trash2,
  Grid,
  List,
  ClipboardList,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  Tag,
  Building2,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Input from '@/components/common/forms/Input';
import Badge from '@/components/common/ui/Badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import { Modal } from '@/components/common/ui/Modal';
import { productAPI } from '@/services/api/productAPI';
import apiClient from '@/services/api/baseAPI';
import { cn } from '@/utils/helpers';

const POLL_INTERVAL = 15000;

const DEFAULT_CATEGORIES = [
  'Electronics',
  'Grains',
  'Oils',
  'Spices',
  'Beverages',
  'Pulses',
  'Condiments',
  'Sweeteners',
  'Hardware & Tools',
  'Other',
];

const UNIT_OPTIONS = ['pieces', 'boxes', 'kg', 'liters', 'packs', 'cartons', 'units'];

const DEFAULT_PRODUCT_IMAGES = {
  coffee: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=400&auto=format&fit=crop&q=80',
  tea: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=400&auto=format&fit=crop&q=80',
  sugar: 'https://images.unsplash.com/photo-1581441363689-1f3c3c414635?w=400&auto=format&fit=crop&q=80',
  groceries: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=400&auto=format&fit=crop&q=80',
  tools: 'https://images.unsplash.com/photo-1530124566582-a618bc2615dc?w=400&auto=format&fit=crop&q=80',
  electrical: 'https://images.unsplash.com/photo-1555680202-c86f0e12f086?w=400&auto=format&fit=crop&q=80',
  default: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=400&auto=format&fit=crop&q=80',
};

const INITIAL_FORM_DATA = {
  sku: '',
  name: '',
  category: '',
  description: '',
  costPrice: '',
  sellingPrice: '',
  stockQuantity: 50,
  minThreshold: 10,
  unit: 'pieces',
  supplierName: '',
  isActive: true,
};

const getProductImage = (product) => {
  if (product?.image && !product.image.includes('placeholder') && !product.image.includes('via.')) {
    return product.image;
  }
  if (
    product?.primary_image_url &&
    !product.primary_image_url.includes('placeholder') &&
    !product.primary_image_url.includes('via.')
  ) {
    return product.primary_image_url;
  }

  const name = String(product?.name || '').toLowerCase();
  const category = String(product?.category || '').toLowerCase();

  if (name.includes('coffee') || category.includes('coffee')) return DEFAULT_PRODUCT_IMAGES.coffee;
  if (name.includes('tea') || category.includes('tea')) return DEFAULT_PRODUCT_IMAGES.tea;
  if (name.includes('sugar') || category.includes('sugar')) return DEFAULT_PRODUCT_IMAGES.sugar;
  if (name.includes('tool') || category.includes('tool') || category.includes('hardware')) {
    return DEFAULT_PRODUCT_IMAGES.tools;
  }
  if (name.includes('electr') || category.includes('electr')) return DEFAULT_PRODUCT_IMAGES.electrical;
  if (name.includes('groc') || category.includes('groc')) return DEFAULT_PRODUCT_IMAGES.groceries;

  return DEFAULT_PRODUCT_IMAGES.default;
};

const getProductStatus = (product) => {
  if (product?.isActive === false) return 'Inactive';
  const qty = Number(product?.stockQuantity ?? product?.CurrentStock ?? 0);
  const threshold = Number(product?.minThreshold ?? 10);
  if (qty <= 0) return 'Out of Stock';
  if (qty < threshold) return 'Low Stock';
  return 'In Stock';
};

const getStatusVariant = (statusLabel) => {
  const s = String(statusLabel || '').toLowerCase();
  if (s.includes('out')) return 'destructive';
  if (s.includes('inactive')) return 'secondary';
  if (s.includes('low')) return 'warning';
  return 'success';
};

const formatINR = (value) => {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
};

const ProductFormFields = ({
  data,
  setData,
  categories,
  suppliers,
  isEdit = false,
}) => (
  <div className="space-y-4">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Input
        label="SKU / Product Code *"
        placeholder="e.g., PROD-001"
        value={data.sku}
        onChange={(e) => setData({ ...data, sku: e.target.value.toUpperCase() })}
        disabled={isEdit}
        required
      />
      <Input
        label="Product Name *"
        placeholder="e.g., Premium Arabica Roast 500g"
        value={data.name}
        onChange={(e) => setData({ ...data, name: e.target.value })}
        required
      />

      <div className="w-full">
        <label className="block text-sm font-medium mb-2 text-foreground">Category *</label>
        <input
          type="text"
          list="product-category-options"
          placeholder="Select or type category..."
          value={data.category}
          onChange={(e) => setData({ ...data, category: e.target.value })}
          required
          className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <datalist id="product-category-options">
          {categories.map((cat) => (
            <option key={cat} value={cat} />
          ))}
        </datalist>
      </div>

      <div className="w-full">
        <label className="block text-sm font-medium mb-2 text-foreground">Unit</label>
        <div className="relative">
          <select
            value={data.unit}
            onChange={(e) => setData({ ...data, unit: e.target.value })}
            className="flex h-10 w-full rounded-lg border border-input bg-background pl-3 pr-9 py-2 text-sm text-foreground appearance-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {UNIT_OPTIONS.map((unit) => (
              <option key={unit} value={unit}>
                {unit.charAt(0).toUpperCase() + unit.slice(1)}
              </option>
            ))}
          </select>
          <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      <Input
        label="Selling Price (INR) *"
        type="number"
        min={0}
        step="0.01"
        placeholder="0.00"
        value={data.sellingPrice}
        onChange={(e) => setData({ ...data, sellingPrice: e.target.value })}
        required
      />
      <Input
        label="Cost Price (INR)"
        type="number"
        min={0}
        step="0.01"
        placeholder="Defaults to selling price if empty"
        value={data.costPrice}
        onChange={(e) => setData({ ...data, costPrice: e.target.value })}
      />

      <Input
        label="Stock Quantity *"
        type="number"
        min={0}
        placeholder="50"
        value={data.stockQuantity}
        onChange={(e) => setData({ ...data, stockQuantity: e.target.value })}
        required
      />
      <Input
        label="Low Stock Threshold"
        type="number"
        min={0}
        placeholder="10"
        value={data.minThreshold}
        onChange={(e) => setData({ ...data, minThreshold: e.target.value })}
      />
    </div>

    <div className="w-full">
      <label className="block text-sm font-medium mb-2 text-foreground">
        Supplier (Optional)
      </label>
      <input
        type="text"
        list="product-supplier-options"
        placeholder="Pick a registered supplier or type supplier name..."
        value={data.supplierName}
        onChange={(e) => setData({ ...data, supplierName: e.target.value })}
        className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <datalist id="product-supplier-options">
        {suppliers.map((s) => (
          <option key={s.id || s._id || s.name} value={s.name} />
        ))}
      </datalist>
    </div>

    <div>
      <label className="block text-sm font-medium mb-2 text-foreground">Description</label>
      <textarea
        placeholder="Short specification, packaging details, or SKU notes..."
        value={data.description}
        onChange={(e) => setData({ ...data, description: e.target.value })}
        rows={3}
        className="flex min-h-[76px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>

    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none pt-1">
      <input
        type="checkbox"
        checked={data.isActive}
        onChange={(e) => setData({ ...data, isActive: e.target.checked })}
        className="w-4 h-4 rounded border-input accent-primary"
      />
      <span className="text-sm font-medium text-foreground">
        Active in catalog
      </span>
    </label>
  </div>
);

export const Products = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [metrics, setMetrics] = useState({
    totalProducts: 0,
    inStock: 0,
    lowStock: 0,
    outOfStock: 0,
  });

  const [activeTab, setActiveTab] = useState('catalog');
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [productToDelete, setProductToDelete] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const [isConnected, setIsConnected] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(null);
  const isMountedRef = useRef(true);

  const fetchCatalogData = useCallback(async ({ showSpinner = false, manual = false } = {}) => {
    if (showSpinner) setLoading(true);
    if (manual) setRefreshing(true);

    try {
      const [productsRes, suppliersRes] = await Promise.allSettled([
        productAPI.getProducts({ limit: 1000, bustCache: true }),
        apiClient.get('/api/suppliers'),
      ]);

      if (!isMountedRef.current) return;

      if (productsRes.status === 'fulfilled') {
        const list = productsRes.value?.data?.data?.products || [];
        setProducts(list);
        setIsConnected(true);
        setLastUpdate(new Date());

        let inStock = 0;
        let lowStock = 0;
        let outOfStock = 0;
        list.forEach((p) => {
          const qty = Number(p.stockQuantity ?? 0);
          const threshold = Number(p.minThreshold ?? 10);
          if (qty <= 0) {
            outOfStock += 1;
          } else if (qty < threshold) {
            lowStock += 1;
          } else {
            inStock += 1;
          }
        });
        setMetrics({
          totalProducts: list.length,
          inStock,
          lowStock,
          outOfStock,
        });
      } else {
        setIsConnected(false);
        if (manual || showSpinner) {
          toast.error(
            productsRes.reason?.response?.data?.message ||
              productsRes.reason?.message ||
              'Failed to load products'
          );
        }
      }

      if (suppliersRes.status === 'fulfilled') {
        const supplierList = suppliersRes.value?.data?.data?.suppliers || [];
        setSuppliers(supplierList);
      }

      if (manual && productsRes.status === 'fulfilled') {
        toast.success('Product catalog synced');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    fetchCatalogData({ showSpinner: true });

    const interval = setInterval(() => {
      if (isMountedRef.current) {
        fetchCatalogData({ showSpinner: false });
      }
    }, POLL_INTERVAL);

    return () => {
      isMountedRef.current = false;
      clearInterval(interval);
    };
  }, [fetchCatalogData]);

  const categories = useMemo(() => {
    const existing = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
    if (existing.length === 0) return DEFAULT_CATEGORIES;
    return Array.from(new Set([...existing, ...DEFAULT_CATEGORIES]));
  }, [products]);

  const filterCategories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))),
    [products]
  );

  const openAddModal = () => {
    setFormData(INITIAL_FORM_DATA);
    setShowAddModal(true);
  };

  const openEditModal = (product) => {
    setSelectedProduct(product);
    setFormData({
      sku: product.sku || '',
      name: product.name || '',
      category: product.category || '',
      description: product.description || '',
      costPrice: product.costPrice ?? '',
      sellingPrice: product.sellingPrice ?? '',
      stockQuantity: product.stockQuantity ?? 0,
      minThreshold: product.minThreshold ?? 10,
      unit: product.unit || 'pieces',
      supplierName: product.supplier?.name || '',
      isActive: product.isActive !== undefined ? Boolean(product.isActive) : true,
    });
    setShowEditModal(true);
  };

  const resolveSupplierPayload = (supplierName) => {
    const trimmed = supplierName?.trim();
    if (!trimmed) return undefined;
    const matched = suppliers.find(
      (s) => s.name?.toLowerCase() === trimmed.toLowerCase()
    );
    return {
      name: matched?.name || trimmed,
      ...(matched?.email ? { email: matched.email } : {}),
      ...(matched?.phone ? { phone: matched.phone } : {}),
      ...(matched?.address ? { address: matched.address } : {}),
    };
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!formData.sku.trim() || !formData.name.trim()) {
      toast.error('SKU and Product Name are required');
      return;
    }

    const sellingPrice = parseFloat(formData.sellingPrice);
    if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
      toast.error('Please enter a valid selling price');
      return;
    }

    const costPriceRaw = parseFloat(formData.costPrice);
    const costPrice = !Number.isNaN(costPriceRaw) && costPriceRaw >= 0 ? costPriceRaw : sellingPrice;

    try {
      setSubmitting(true);
      const supplierPayload = resolveSupplierPayload(formData.supplierName);
      await productAPI.createProduct({
        sku: formData.sku.toUpperCase().trim(),
        name: formData.name.trim(),
        category: formData.category.trim() || 'Other',
        description: formData.description.trim(),
        costPrice,
        sellingPrice,
        stockQuantity: Math.max(0, parseInt(formData.stockQuantity, 10) || 0),
        minThreshold: Math.max(0, parseInt(formData.minThreshold, 10) || 10),
        unit: formData.unit || 'pieces',
        isActive: formData.isActive,
        ...(supplierPayload ? { supplier: supplierPayload } : {}),
      });

      toast.success(`Product "${formData.name.trim()}" added`);
      setShowAddModal(false);
      setFormData(INITIAL_FORM_DATA);
      await fetchCatalogData({ showSpinner: false });
    } catch (err) {
      if (err.response?.status === 409) {
        toast.error(`SKU "${formData.sku.toUpperCase().trim()}" already exists in this company`);
      } else {
        toast.error(err.response?.data?.message || err.message || 'Failed to create product');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateProduct = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;

    const sellingPrice = parseFloat(formData.sellingPrice);
    if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
      toast.error('Please enter a valid selling price');
      return;
    }

    const costPriceRaw = parseFloat(formData.costPrice);
    const costPrice = !Number.isNaN(costPriceRaw) && costPriceRaw >= 0 ? costPriceRaw : sellingPrice;

    try {
      setSubmitting(true);
      const supplierPayload = resolveSupplierPayload(formData.supplierName);
      await productAPI.updateProduct(selectedProduct._id || selectedProduct.id, {
        name: formData.name.trim(),
        category: formData.category.trim() || 'Other',
        description: formData.description.trim(),
        costPrice,
        sellingPrice,
        stockQuantity: Math.max(0, parseInt(formData.stockQuantity, 10) || 0),
        minThreshold: Math.max(0, parseInt(formData.minThreshold, 10) || 10),
        unit: formData.unit || 'pieces',
        isActive: formData.isActive,
        ...(supplierPayload ? { supplier: supplierPayload } : {}),
      });

      toast.success(`Product "${formData.name.trim()}" updated`);
      setShowEditModal(false);
      setSelectedProduct(null);
      setFormData(INITIAL_FORM_DATA);
      await fetchCatalogData({ showSpinner: false });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to update product');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!productToDelete) return;
    try {
      setDeleting(true);
      await productAPI.deleteProduct(productToDelete._id || productToDelete.id);
      toast.success(`Product "${productToDelete.name}" deleted`);
      setProductToDelete(null);
      await fetchCatalogData({ showSpinner: false });
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to delete product');
    } finally {
      setDeleting(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (activeTab === 'catalog' && product.isActive === false) return false;
      if (categoryFilter !== 'all' && product.category !== categoryFilter) return false;

      const status = getProductStatus(product);
      if (statusFilter === 'in_stock' && status !== 'In Stock') return false;
      if (statusFilter === 'low_stock' && status !== 'Low Stock') return false;
      if (statusFilter === 'out_of_stock' && status !== 'Out of Stock') return false;

      if (!q) return true;
      return (
        product.name?.toLowerCase().includes(q) ||
        product.sku?.toLowerCase().includes(q) ||
        product.category?.toLowerCase().includes(q) ||
        product.supplier?.name?.toLowerCase().includes(q)
      );
    });
  }, [products, activeTab, categoryFilter, statusFilter, searchQuery]);

  const tabs = [
    { id: 'catalog', label: 'Catalog View', icon: Grid },
    { id: 'manage', label: `Manage Inventory (${products.length})`, icon: ClipboardList },
  ];

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Product Catalog
            </h1>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border',
                isConnected
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-500 border-rose-500/20'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full',
                  isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                )}
              />
              {isConnected
                ? `Live Sync${lastUpdate ? ` • ${lastUpdate.toLocaleTimeString()}` : ''}`
                : 'Reconnecting'}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Browse SKUs, stock thresholds, pricing, and supplier mappings across your warehouse.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchCatalogData({ manual: true })}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button size="sm" onClick={openAddModal} className="gap-2">
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Unified Tab Bar */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Cards */}
      {loading && products.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <MetricCard
              title="Total Products"
              value={metrics.totalProducts.toLocaleString()}
              icon={Package}
              variant="primary"
            />
            <MetricCard
              title="In Stock"
              value={metrics.inStock.toLocaleString()}
              icon={CheckCircle2}
              variant="success"
            />
            <MetricCard
              title="Low Stock"
              value={metrics.lowStock.toLocaleString()}
              icon={AlertTriangle}
              variant="accent"
            />
            <MetricCard
              title="Out of Stock"
              value={metrics.outOfStock.toLocaleString()}
              icon={XCircle}
              variant="rose"
            />
          </div>

          {/* Search & Filter Toolbar */}
          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by product name, SKU, category, or supplier..."
                    className="w-full h-10 pl-9 pr-4 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                  <div className="relative w-full sm:w-44">
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="all">All Categories</option>
                      {filterCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  <div className="relative w-full sm:w-40">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="all">All Stock Levels</option>
                      <option value="in_stock">In Stock</option>
                      <option value="low_stock">Low Stock</option>
                      <option value="out_of_stock">Out of Stock</option>
                    </select>
                    <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>

                  {activeTab === 'catalog' && (
                    <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={cn(
                          'p-1.5 rounded-md transition-colors',
                          viewMode === 'grid'
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                        aria-label="Grid view"
                      >
                        <Grid className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        className={cn(
                          'p-1.5 rounded-md transition-colors',
                          viewMode === 'list'
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                        aria-label="List view"
                      >
                        <List className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <span className="text-xs text-muted-foreground whitespace-nowrap px-1">
                    {filteredProducts.length} of {products.length}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Empty State */}
          {filteredProducts.length === 0 ? (
            <Card>
              <CardContent className="py-14 flex flex-col items-center justify-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-4">
                  <Package className="h-7 w-7" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">
                  {products.length === 0 ? 'No products in catalog yet' : 'No matching products'}
                </h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-md">
                  {products.length === 0
                    ? 'Add your first product SKU with pricing, stock thresholds, and supplier mapping.'
                    : 'Try clearing your search query or switching the category/stock filters.'}
                </p>
                <div className="mt-5 flex items-center gap-2.5">
                  {products.length === 0 ? (
                    <Button onClick={openAddModal} className="gap-2">
                      <Plus className="h-4 w-4" />
                      Add First Product
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={resetFilters}>
                      Clear Filters
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : activeTab === 'catalog' && viewMode === 'grid' ? (
            /* Catalog Grid View */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredProducts.map((product) => {
                const statusLabel = getProductStatus(product);
                const qty = Number(product.stockQuantity ?? 0);
                const threshold = Number(product.minThreshold ?? 10);

                return (
                  <Card
                    key={product._id || product.id}
                    className="overflow-hidden border-border/80 hover:border-primary/40 transition-all duration-200 flex flex-col justify-between group"
                  >
                    <div>
                      <div className="relative h-44 bg-muted overflow-hidden">
                        <img
                          src={getProductImage(product)}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          onError={(e) => {
                            e.currentTarget.src = DEFAULT_PRODUCT_IMAGES.default;
                          }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                        {product.category && (
                          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-md text-white px-2.5 py-0.5 text-[11px] font-medium border border-white/15">
                            <Tag className="h-3 w-3" />
                            {product.category}
                          </span>
                        )}
                        <Badge
                          variant={getStatusVariant(statusLabel)}
                          className="absolute top-2.5 right-2.5 shadow-sm"
                        >
                          {statusLabel}
                        </Badge>
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white">
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/50 backdrop-blur-sm border border-white/15">
                            {product.sku}
                          </span>
                        </div>
                      </div>

                      <CardContent className="p-4 space-y-3">
                        <div>
                          <h3 className="font-semibold text-base text-foreground line-clamp-1">
                            {product.name}
                          </h3>
                          {product.description ? (
                            <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                              {product.description}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex items-baseline justify-between pt-1">
                          <div>
                            <span className="text-xl font-bold text-foreground">
                              {formatINR(product.sellingPrice)}
                            </span>
                            <span className="text-xs text-muted-foreground ml-1">
                              / {product.unit || 'unit'}
                            </span>
                          </div>
                          <span
                            className={cn(
                              'text-xs font-medium',
                              qty <= 0
                                ? 'text-rose-500'
                                : qty < threshold
                                  ? 'text-amber-500'
                                  : 'text-emerald-500'
                            )}
                          >
                            {qty} in stock
                          </span>
                        </div>

                        {product.supplier?.name && (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-2 border-t border-border/60">
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                            <span className="truncate">{product.supplier.name}</span>
                          </div>
                        )}
                      </CardContent>
                    </div>

                    <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 gap-1.5"
                        onClick={() => openEditModal(product)}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit Details
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setProductToDelete(product)}
                        className="text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 px-2.5"
                        aria-label={`Delete ${product.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            /* Unified List & Manage Table */
            <Card>
              <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold">
                  {activeTab === 'catalog' ? 'Catalog Directory' : 'Inventory Management'}
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  {filteredProducts.length} SKU{filteredProducts.length === 1 ? '' : 's'}
                </span>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Selling Price</TableHead>
                        <TableHead>Stock</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProducts.map((product) => {
                        const statusLabel = getProductStatus(product);
                        return (
                          <TableRow key={product._id || product.id}>
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <img
                                  src={getProductImage(product)}
                                  alt={product.name}
                                  className="w-10 h-10 rounded-lg object-cover border border-border/60 shrink-0"
                                  onError={(e) => {
                                    e.currentTarget.src = DEFAULT_PRODUCT_IMAGES.default;
                                  }}
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-foreground truncate max-w-[220px]">
                                    {product.name}
                                  </div>
                                  <div className="text-xs font-mono text-muted-foreground">
                                    {product.sku}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary">{product.category || 'Other'}</Badge>
                            </TableCell>
                            <TableCell>
                              <div className="font-semibold text-foreground">
                                {formatINR(product.sellingPrice)}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                Cost: {formatINR(product.costPrice)} / {product.unit || 'unit'}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-medium text-foreground">
                                {product.stockQuantity ?? 0}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                Min: {product.minThreshold ?? 10}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {product.supplier?.name || '—'}
                            </TableCell>
                            <TableCell>
                              <Badge variant={getStatusVariant(statusLabel)}>
                                {statusLabel}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openEditModal(product)}
                                  className="gap-1.5 text-xs"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                  Edit
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setProductToDelete(product)}
                                  className="text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 px-2"
                                  aria-label={`Delete ${product.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Add Product Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => !submitting && setShowAddModal(false)}
        title="Add New Product"
        description="Register a product SKU with pricing, stock levels, and supplier link."
        size="lg"
      >
        <form onSubmit={handleCreateProduct} className="space-y-4">
          <ProductFormFields
            data={formData}
            setData={setFormData}
            categories={categories}
            suppliers={suppliers}
          />
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddModal(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="gap-2">
              <Plus className="h-4 w-4" />
              {submitting ? 'Creating...' : 'Create Product'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Product Modal */}
      <Modal
        isOpen={showEditModal && Boolean(selectedProduct)}
        onClose={() => !submitting && setShowEditModal(false)}
        title="Edit Product"
        description={selectedProduct ? `Update SKU ${selectedProduct.sku}` : ''}
        size="lg"
      >
        <form onSubmit={handleUpdateProduct} className="space-y-4">
          <ProductFormFields
            data={formData}
            setData={setFormData}
            categories={categories}
            suppliers={suppliers}
            isEdit
          />
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEditModal(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Updating...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(productToDelete)}
        onClose={() => !deleting && setProductToDelete(null)}
        title="Delete Product"
        description="This permanently removes the product from inventory."
        size="sm"
      >
        <div className="space-y-5">
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
            <div className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center text-rose-500 shrink-0">
              <Trash2 className="h-5 w-5" />
            </div>
            <p className="text-sm text-foreground">
              Delete <strong className="font-semibold">{productToDelete?.name}</strong> (
              <span className="font-mono text-xs">{productToDelete?.sku}</span>)?
            </p>
          </div>

          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setProductToDelete(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="gap-2"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Deleting...' : 'Delete Product'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Products;
