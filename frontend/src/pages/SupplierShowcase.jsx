import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Store,
  Grid,
  List,
  Search,
  Download,
  Mail,
  Package,
  FileText,
  Eye,
  RefreshCw,
  ChevronDown,
  Tag,
  Building2,
  Send,
} from 'lucide-react';
import Card, { CardContent } from '@/components/common/ui/Card';
import Button from '@/components/common/ui/Button';
import Input from '@/components/common/forms/Input';
import Badge from '@/components/common/ui/Badge';
import { Modal } from '@/components/common/ui/Modal';
import { productAPI } from '@/services/api/productAPI';
import { emsAPI } from '@/services/api/emsAPI';
import { cn } from '@/utils/helpers';

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=400&auto=format&fit=crop&q=80';

const formatINR = (value) => {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
};

const INITIAL_QUOTE = {
  contactName: '',
  companyName: '',
  email: '',
  phone: '',
  quantity: 25,
  notes: '',
};

export const SupplierShowcase = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submittingQuote, setSubmittingQuote] = useState(false);

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [viewMode, setViewMode] = useState('grid');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [quoteForm, setQuoteForm] = useState(INITIAL_QUOTE);

  const fetchProducts = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const productsResponse = await productAPI.getProducts({
        limit: 1000,
        isActive: 'true',
        bustCache: true,
      });

      const rawProducts =
        productsResponse.data?.data?.products ||
        productsResponse.data?.products ||
        (Array.isArray(productsResponse.data?.data) ? productsResponse.data.data : []) ||
        [];

      const formatted = (Array.isArray(rawProducts) ? rawProducts : []).map((product) => {
        const rawImage =
          product.primaryImageURL || product.image || product.primary_image_url || '';
        const image =
          rawImage && !rawImage.includes('placeholder') && !rawImage.includes('via.')
            ? rawImage
            : FALLBACK_IMAGE;

        const supplierObj =
          product.supplier && typeof product.supplier === 'object' ? product.supplier : null;

        return {
          id: product._id || product.ProductID || product.product_id || product.id,
          sku: product.sku || '',
          name: product.name || product.ProductName || 'Unnamed Product',
          category: product.category || product.Category || 'Uncategorized',
          price: parseFloat(product.sellingPrice ?? product.UnitPrice ?? product.price ?? 0) || 0,
          stock: Number(product.stockQuantity ?? product.CurrentStock ?? product.stock ?? 0),
          minThreshold: Number(product.minThreshold ?? 10),
          unit: product.unit || 'units',
          image,
          supplier:
            supplierObj?.name ||
            product.SupplierName ||
            (typeof product.supplier === 'string' ? product.supplier : '') ||
            'Unassigned Supplier',
          supplierEmail: supplierObj?.email || '',
          weight: parseFloat(product.weight || 0) || 0,
          dimensions: product.dimensions || 'N/A',
          description: product.description || 'No supplier description provided.',
        };
      });

      setProducts(formatted);
      setCategories(Array.from(new Set(formatted.map((p) => p.category).filter(Boolean))).sort());

      if (isManual) {
        toast.success('Supplier showcase refreshed');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load showcase');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts(false);
  }, [fetchProducts]);

  const suppliers = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.supplier).filter(Boolean))).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter !== 'all' && product.category !== categoryFilter) return false;
      if (supplierFilter !== 'all' && product.supplier !== supplierFilter) return false;
      if (stockFilter === 'in_stock' && product.stock <= 0) return false;
      if (stockFilter === 'out_of_stock' && product.stock > 0) return false;

      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.description.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q) ||
        product.supplier.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, categoryFilter, supplierFilter, stockFilter]);

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setSupplierFilter('all');
    setStockFilter('all');
  };

  const openQuoteForProduct = (product) => {
    setSelectedProduct(product);
    setQuoteForm({
      ...INITIAL_QUOTE,
      email: product.supplierEmail || '',
    });
    setShowQuoteModal(true);
  };

  const handleDownloadSpecSheet = (product) => {
    const lines = [
      'SETU PRODUCT SPECIFICATION SHEET',
      '================================',
      `Product: ${product.name}`,
      `SKU: ${product.sku || 'N/A'}`,
      `Category: ${product.category}`,
      `Supplier: ${product.supplier}`,
      `Unit Price: ${formatINR(product.price)} / ${product.unit}`,
      `Available Stock: ${product.stock} ${product.unit}`,
      product.weight > 0 ? `Weight: ${product.weight} kg` : null,
      product.dimensions && product.dimensions !== 'N/A'
        ? `Dimensions: ${product.dimensions}`
        : null,
      '',
      'Description:',
      product.description,
    ]
      .filter(Boolean)
      .join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(product.sku || product.name).replace(/[^a-z0-9-_]/gi, '_')}_spec.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded specification sheet for "${product.name}"`);
  };

  const handleSendQuoteRequest = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!quoteForm.email.trim()) {
      toast.error('Please enter a recipient email address');
      return;
    }

    try {
      setSubmittingQuote(true);
      await emsAPI.sendRestockAlert({
        supplierEmail: quoteForm.email.trim(),
        productId: selectedProduct.sku || selectedProduct.id,
        productName: selectedProduct.name,
        currentStock: selectedProduct.stock,
        quantity: Number(quoteForm.quantity) || 25,
        message: [
          `Quote Request from ${quoteForm.contactName || 'Procurement Team'}${
            quoteForm.companyName ? ` (${quoteForm.companyName})` : ''
          }`,
          quoteForm.phone ? `Phone: ${quoteForm.phone}` : null,
          `Requested Qty: ${quoteForm.quantity} ${selectedProduct.unit}`,
          quoteForm.notes ? `Notes: ${quoteForm.notes}` : null,
        ]
          .filter(Boolean)
          .join(' | '),
      });

      toast.success(`Quote request sent to ${quoteForm.email.trim()}`);
      setShowQuoteModal(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to send quote request');
    } finally {
      setSubmittingQuote(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Supplier Showcase
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold">
              {products.length} {products.length === 1 ? 'Listing' : 'Listings'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Explore active supplier merchandise, download spec sheets, and initiate quote requests.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchProducts(true)}
          disabled={refreshing}
          className="gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, SKUs, categories, or suppliers..."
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
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-44">
                <select
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All Suppliers</option>
                  {suppliers.map((sup) => (
                    <option key={sup} value={sup}>
                      {sup}
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-36">
                <select
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All Availability</option>
                  <option value="in_stock">In Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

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
            </div>
          </div>
        </CardContent>
      </Card>

      {!loading && (
        <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
          <span>
            Showing {filteredProducts.length} of {products.length} supplier listings
          </span>
          {(searchQuery || categoryFilter !== 'all' || supplierFilter !== 'all' || stockFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-primary hover:underline font-medium"
            >
              Reset filters
            </button>
          )}
        </div>
      )}

      {/* Showcase Content */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-80 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <Card>
          <CardContent className="py-14 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-4">
              <Store className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              {products.length === 0 ? 'No supplier listings available yet' : 'No matching listings'}
            </h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              {products.length === 0
                ? 'Active catalog products with supplier details will appear here automatically.'
                : 'Try adjusting your search keywords, supplier selection, or stock filter.'}
            </p>
            {products.length > 0 && (
              <Button variant="outline" onClick={resetFilters} className="mt-5">
                Clear All Filters
              </Button>
            )}
          </CardContent>
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product) => (
            <Card
              key={product.id}
              className="overflow-hidden border-border/80 hover:border-primary/40 transition-all duration-200 flex flex-col justify-between group"
            >
              <div>
                <div className="relative h-52 bg-muted overflow-hidden">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                  <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-md text-white px-2.5 py-0.5 text-[11px] font-medium border border-white/15">
                    <Tag className="h-3 w-3" />
                    {product.category}
                  </span>
                  <Badge
                    variant={product.stock > 0 ? 'success' : 'destructive'}
                    className="absolute top-3 right-3 shadow-sm"
                  >
                    {product.stock > 0 ? `${product.stock} Available` : 'Out of Stock'}
                  </Badge>
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-md border border-white/15 truncate max-w-[85%]">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-300" />
                      <span className="truncate">{product.supplier}</span>
                    </span>
                  </div>
                </div>

                <CardContent className="p-5 space-y-3">
                  <div>
                    <h3 className="font-semibold text-lg text-foreground line-clamp-1">
                      {product.name}
                    </h3>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1 min-h-[2rem]">
                      {product.description}
                    </p>
                  </div>

                  <div className="flex items-baseline justify-between pt-2 border-t border-border/60">
                    <div>
                      <span className="text-2xl font-bold text-foreground">
                        {formatINR(product.price)}
                      </span>
                      <span className="text-xs text-muted-foreground ml-1">
                        / {product.unit}
                      </span>
                    </div>
                    {product.sku && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {product.sku}
                      </span>
                    )}
                  </div>
                </CardContent>
              </div>

              <div className="px-5 pb-5 pt-1 grid grid-cols-3 gap-2">
                <Button
                  size="sm"
                  onClick={() => openQuoteForProduct(product)}
                  className="gap-1.5 text-xs"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Quote
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelectedProduct(product);
                    setShowProductModal(true);
                  }}
                  className="gap-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownloadSpecSheet(product)}
                  className="gap-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Spec
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredProducts.map((product) => (
            <Card key={product.id} className="hover:border-primary/40 transition-colors">
              <CardContent className="p-5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="w-full sm:w-28 h-40 sm:h-28 rounded-xl object-cover border border-border/60 shrink-0"
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_IMAGE;
                    }}
                  />
                  <div className="flex-1 min-w-0 w-full space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-semibold text-foreground">{product.name}</h3>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                          {product.description}
                        </p>
                      </div>
                      <span className="text-xl font-bold text-foreground whitespace-nowrap">
                        {formatINR(product.price)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <Badge variant="secondary">{product.category}</Badge>
                      <Badge variant={product.stock > 0 ? 'success' : 'destructive'}>
                        {product.stock} {product.unit}
                      </Badge>
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-primary/70" />
                        {product.supplier}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button size="sm" onClick={() => openQuoteForProduct(product)} className="gap-1.5">
                        <Mail className="h-3.5 w-3.5" />
                        Request Quote
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedProduct(product);
                          setShowProductModal(true);
                        }}
                        className="gap-1.5"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View Details
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDownloadSpecSheet(product)}
                        className="gap-1.5"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Spec Sheet
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Product Detail Modal */}
      <Modal
        isOpen={showProductModal && Boolean(selectedProduct)}
        onClose={() => setShowProductModal(false)}
        title={selectedProduct?.name || 'Product Details'}
        description={selectedProduct?.supplier || ''}
        size="lg"
      >
        {selectedProduct && (
          <div className="space-y-4">
            <img
              src={selectedProduct.image}
              alt={selectedProduct.name}
              className="w-full h-56 object-cover rounded-xl border border-border/60"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_IMAGE;
              }}
            />
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-1">Description</h4>
              <p className="text-sm text-muted-foreground">{selectedProduct.description}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Category</span>
                <p className="font-semibold text-sm text-foreground mt-0.5">
                  {selectedProduct.category}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Unit Price</span>
                <p className="font-semibold text-sm text-foreground mt-0.5">
                  {formatINR(selectedProduct.price)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Available</span>
                <p className="font-semibold text-sm text-foreground mt-0.5">
                  {selectedProduct.stock} {selectedProduct.unit}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Supplier</span>
                <p className="font-semibold text-sm text-foreground mt-0.5 truncate">
                  {selectedProduct.supplier}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowProductModal(false)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  setShowProductModal(false);
                  openQuoteForProduct(selectedProduct);
                }}
                className="gap-2"
              >
                <Mail className="h-4 w-4" />
                Request Quote
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Request Quote Modal */}
      <Modal
        isOpen={showQuoteModal && Boolean(selectedProduct)}
        onClose={() => !submittingQuote && setShowQuoteModal(false)}
        title="Request Supplier Quote"
        description={selectedProduct ? `Product: ${selectedProduct.name}` : ''}
        size="lg"
      >
        <form onSubmit={handleSendQuoteRequest} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Your Name"
              placeholder="e.g., Rahul Sharma"
              value={quoteForm.contactName}
              onChange={(e) => setQuoteForm({ ...quoteForm, contactName: e.target.value })}
            />
            <Input
              label="Company Name"
              placeholder="e.g., Test Company"
              value={quoteForm.companyName}
              onChange={(e) => setQuoteForm({ ...quoteForm, companyName: e.target.value })}
            />
            <Input
              label="Recipient Email *"
              type="email"
              placeholder="supplier@company.com"
              value={quoteForm.email}
              onChange={(e) => setQuoteForm({ ...quoteForm, email: e.target.value })}
              required
            />
            <Input
              label="Contact Phone"
              placeholder="+91 98765 43210"
              value={quoteForm.phone}
              onChange={(e) => setQuoteForm({ ...quoteForm, phone: e.target.value })}
            />
          </div>

          <Input
            label={`Requested Quantity (${selectedProduct?.unit || 'units'})`}
            type="number"
            min={1}
            value={quoteForm.quantity}
            onChange={(e) => setQuoteForm({ ...quoteForm, quantity: e.target.value })}
            required
          />

          <div>
            <label className="block text-sm font-medium mb-2 text-foreground">
              Delivery & Commercial Notes
            </label>
            <textarea
              rows={3}
              placeholder="Expected delivery timeline, bulk discount inquiry, or payment terms..."
              value={quoteForm.notes}
              onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
              className="flex min-h-[76px] w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowQuoteModal(false)}
              disabled={submittingQuote}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submittingQuote} className="gap-2">
              <Send className="h-4 w-4" />
              {submittingQuote ? 'Sending...' : 'Send Quote Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default SupplierShowcase;
