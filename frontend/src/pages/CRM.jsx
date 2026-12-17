import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users, TrendingUp, DollarSign, Target, Plus, Search, Filter,
  Building2, Phone, Award,
  BarChart3, PieChart, CheckCircle2, AlertCircle,
  UserCheck, TrendingDown, Briefcase, MapPin,
  RefreshCw, Brain, MessageSquare, Loader2, CheckCircle, Lightbulb,
  Link2, ShieldAlert, ShieldCheck, History, Receipt, X, Compass,
  ShoppingCart, Trash2, Package, Eye, EyeOff, KeyRound, Copy,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import MetricCard from '../components/common/charts/MetricCard';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../components/common/ui/Table';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import toast from 'react-hot-toast';
import { formatRelativeTime } from '@/utils/dateUtils';
import { BarChart, Bar, PieChart as RechartsPie, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { crmAPI } from '../services/api/crmAPI';
import { dashboardAPI } from '../services/api/dashboardAPI';
import { llmQueryAPI } from '../services/api/llmQueryAPI';
import opportunityAPI from '../services/api/opportunityAPI';
import dealerAPI from '../services/api/dealerAPI';
import { productAPI } from '../services/api/productAPI';
import DealerThreadPanel from '../components/dealer/DealerThreadPanel';
import { formatINR } from '../utils/storeTransactionHelper';

export const CRM = () => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [leads, setLeads] = useState([]);
  const [opportunities, setOpportunities] = useState([]);
  const [oppSummary, setOppSummary] = useState({ total: 0, activeCount: 0, wonCount: 0, lostCount: 0, pipelineValue: 0, wonValue: 0, conversionRate: 0 });
  const [dealers, setDealers] = useState([]);
  const [customerUsers, setCustomerUsers] = useState([]);
  const [salesmenUsers, setSalesmenUsers] = useState([]);
  const [productsList, setProductsList] = useState([]);
  const [activeTab, setActiveTab] = useState('overview');
  const [, setSelectedAccount] = useState(null);

  // Opportunity modal state
  const [showOppModal, setShowOppModal] = useState(false);
  const [savingOpp, setSavingOpp] = useState(false);
  const [oppSearch, setOppSearch] = useState('');
  const [oppStageFilter, setOppStageFilter] = useState('ALL');
  const [oppViewMode, setOppViewMode] = useState('table'); // 'table' | 'board'
  const [oppForm, setOppForm] = useState({
    title: '',
    dealerId: '',
    ownerId: '',
    stage: 'LEAD',
    expectedValue: '',
    followUpDate: '',
    nextAction: '',
    notes: '',
  });
  const [convertOppTarget, setConvertOppTarget] = useState(null);
  const [convertItems, setConvertItems] = useState([{ productId: '', quantity: 1 }]);

  // Unified Dealer 360 & Manual Link state
  const [dealerFilter, setDealerFilter] = useState('ALL');
  const [dealerSearch, setDealerSearch] = useState('');
  const [dealerPage, setDealerPage] = useState(1);
  const [dealerPageSize, setDealerPageSize] = useState(15);
  const [syncingDealers, setSyncingDealers] = useState(false);
  const [dealer360, setDealer360] = useState(null);
  const [loading360, setLoading360] = useState(false);
  const [dealer360Tab, setDealer360Tab] = useState('overview');
  const [linkModalDealer, setLinkModalDealer] = useState(null);
  const [selectedLinkUserId, setSelectedLinkUserId] = useState('');
  const [conflictModalDealer, setConflictModalDealer] = useState(null);
  const [conflictResolution, setConflictResolution] = useState({
    chosenCustomerUserId: '',
    mergeFromDealerId: '',
    resolutionNote: '',
  });
  const [radiusInput, setRadiusInput] = useState('');
  const [showCreateDealerModal, setShowCreateDealerModal] = useState(false);
  const [savingDealer, setSavingDealer] = useState(false);
  const [showDealerPassword, setShowDealerPassword] = useState(false);
  const [dealerForm, setDealerForm] = useState({
    shopName: '',
    ownerName: '',
    phone: '',
    email: '',
    gstin: '',
    area: '',
    city: '',
    address: '',
    tier: 'STANDARD',
    creditLimit: '500000',
    checkInRadiusMeters: '',
    assignedSalesmanId: '',
    createAccount: true,
    accountEmail: '',
    accountPassword: '',
    customerUserId: '',
  });
  
  // AI Query state
  const [aiQuery, setAiQuery] = useState('');
  const [aiQueryLoading, setAiQueryLoading] = useState(false);
  const [aiQueryError, setAiQueryError] = useState(null);
  const [aiQueryHistory, setAiQueryHistory] = useState([]);
  const [aiQueryResult, setAiQueryResult] = useState(null);
  const [metrics, setMetrics] = useState({
    totalAccounts: 0,
    opportunities: 0,
    conversionRate: 0,
    pipelineValue: 0,
    avgDealSize: 0,
    closedWon: 0,
    closedLost: 0,
  });

  // Single source of truth for lead metrics: the Overview "Active Leads" card
  // and every Leads-tab card read these exact numbers, so the two tabs cannot
  // drift apart (previously each computed its own counts and the Leads
  // "Inactive" card was a residual that always rendered 0).
  const leadStats = useMemo(() => {
    const active = leads.filter((l) => !!l.isActive).length;
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return {
      total: leads.length,
      active,
      inactive: leads.length - active,
      newThisWeek: leads.filter((l) => new Date(l.created).getTime() >= weekAgo).length,
    };
  }, [leads]);

  // Fetch all CRM data
  const fetchCRMData = useCallback(async (isSync = false) => {
    try {
      if (isSync) setSyncing(true);
      else setLoading(true);

      // Fetch dashboard stats (MongoDB backend) for accurate overview metrics
      let dashboardStats = null;
      try {
        const statsResponse = await dashboardAPI.getDashboardStats();
        dashboardStats = statsResponse.data?.data || null;
      } catch (err) {
        console.warn('Failed to fetch dashboard stats:', err);
      }

      // Fetch accounts
      let accountsTotal = 0;
      let usersList = [];
      try {
        const accountsResponse = await crmAPI.getAccounts({ limit: 100 });
        usersList = accountsResponse.data?.data?.users || [];
        accountsTotal = accountsResponse.data?.data?.pagination?.total ?? usersList.length;

        setAccounts(usersList.map(user => ({
          id: user._id,
          name: user.shopDetails?.shopName || user.name,
          industry: '',
          value: 0,
          revenue: 0,
          stage: user.isActive ? 'active' : 'inactive',
          contact: user.name,
          email: user.email,
          phone: user.shopDetails?.phone || '',
          territory: '',
          accountType: user.role || 'customer',
          manager: user.createdBy?.name || '',
          lastActivity: user.updatedAt ? new Date(user.updatedAt) : new Date(user.createdAt || Date.now())
        })));
        setSalesmenUsers(usersList.filter(u => u.role === 'salesman'));
      } catch (err) {
        console.warn('Failed to fetch accounts:', err);
        usersList = [];
        accountsTotal = 0;
      }

      // Fetch leads
      // Leads are not a separate collection in the MongoDB-only backend;
      // we treat customer accounts as leads for display purposes. (Accounts
      // now include every role, so leads stay scoped to customers.)
      const customerUsers = usersList.filter(user => user.role === 'customer' || user.role === 'dealer');
      setLeads(customerUsers.map(user => ({
        id: user._id,
        name: user.name,
        company: user.shopDetails?.shopName || user.name,
        email: user.email,
        phone: user.shopDetails?.phone || '',
        status: user.isActive ? 'qualified' : 'inactive',
        isActive: !!user.isActive,
        source: 'crm',
        budget: 0,
        territory: '',
        assignedTo: user.createdBy?.name || '',
        created: user.createdAt ? new Date(user.createdAt) : new Date()
      })));

      // Fetch real Opportunities Pipeline + Unified Dealers + Products
      let oppsList = [];
      let realSummary = { total: 0, activeCount: 0, wonCount: 0, lostCount: 0, pipelineValue: 0, wonValue: 0, conversionRate: 0 };
      try {
        const [oppsRes, dealersRes, prodsRes] = await Promise.all([
          opportunityAPI.getAll(),
          dealerAPI.getAll(),
          productAPI.getProducts({ limit: 200 }),
        ]);

        oppsList = oppsRes.data?.data?.opportunities || [];
        realSummary = oppsRes.data?.data?.summary || realSummary;
        setOppSummary(realSummary);

        setOpportunities(oppsList.map(opp => ({
          id: opp._id,
          raw: opp,
          name: opp.title,
          accountId: opp.dealerId?._id || opp.customerId?._id || '',
          accountName: opp.dealerId?.shopName || opp.dealerId?.name || opp.customerId?.shopDetails?.shopName || opp.customerId?.name || 'Unassigned Dealer',
          stage: opp.stage || 'LEAD',
          probability: Number(opp.probability ?? 20),
          amount: Number(opp.expectedValue ?? 0),
          followUpDate: opp.followUpDate ? new Date(opp.followUpDate) : null,
          closeDate: opp.followUpDate ? new Date(opp.followUpDate) : new Date(opp.createdAt || Date.now()),
          owner: opp.ownerId?.name || 'Unassigned',
          nextAction: opp.nextAction || '',
          convertedOrderNumber: opp.convertedOrderId?.orderNumber || '',
        })));

        setDealers(dealersRes.data?.data?.dealers || []);
        setCustomerUsers(dealersRes.data?.data?.customerUsers || []);
        setProductsList(prodsRes.data?.data?.products || []);
      } catch (err) {
        console.warn('Failed to fetch opportunities/dealers:', err);
        oppsList = [];
      }

      // Update overview metrics from real backend counts only
      const totalAccounts = dashboardStats?.users?.total ?? accountsTotal ?? usersList.length;
      const totalOpps = realSummary.total || oppsList.length;
      const closedWon = realSummary.wonCount || 0;
      const closedLost = realSummary.lostCount || 0;
      const pipelineValue = realSummary.pipelineValue || 0;
      const avgDealSize = realSummary.activeCount > 0 ? pipelineValue / realSummary.activeCount : 0;
      const conversionRate = realSummary.conversionRate || 0;

      setMetrics({
        totalAccounts,
        opportunities: totalOpps,
        conversionRate,
        pipelineValue,
        avgDealSize,
        closedWon,
        closedLost,
      });


    } catch (err) {
      console.error('Error fetching CRM data:', err);
      toast.error(err.response?.data?.detail || err.message || 'Failed to load CRM data');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    fetchCRMData(false);
  }, [fetchCRMData]);

  const getStageVariant = (stage) => {
    const variants = {
      LEAD: 'info',
      QUALIFIED: 'info',
      PROPOSAL: 'warning',
      NEGOTIATION: 'warning',
      WON: 'success',
      LOST: 'destructive',
      PLACED: 'warning',
      DISPATCHED: 'info',
      DELIVERED: 'success',
    };
    return variants[stage] || 'default';
  };

  const getLeadStatusVariant = (status) => {
    const variants = {
      new: 'info',
      contacted: 'warning',
      qualified: 'success',
      converted: 'success',
      inactive: 'destructive',
    };
    return variants[status] || 'default';
  };



  // Chart data — always computed from real data. When a series is empty the
  // chart card renders an honest "no data" note instead of fabricated numbers.
  const opportunityStageData = (() => {
    const stageCounts = {};
    opportunities.forEach(opp => {
      const stage = opp.stage || 'unknown';
      stageCounts[stage] = (stageCounts[stage] || 0) + 1;
    });
    return Object.entries(stageCounts).map(([name, value]) => ({ name, value })).filter(item => item.value > 0);
  })();

  const leadSourceData = (() => {
    const sourceCounts = {};
    leads.forEach(lead => {
      const source = lead.source || 'unknown';
      sourceCounts[source] = (sourceCounts[source] || 0) + 1;
    });
    return Object.entries(sourceCounts).map(([name, count]) => ({ name: name.replace('_', ' '), count })).filter(item => item.count > 0);
  })();

  // Accounts per role — real data replacing the old fake "revenue by
  // territory" chart (the User model has no territory/revenue fields).
  const accountsByRole = (() => {
    const roleCounts = {};
    accounts.forEach(acc => {
      const role = acc.accountType || 'unknown';
      roleCounts[role] = (roleCounts[role] || 0) + 1;
    });
    return Object.entries(roleCounts).map(([role, count]) => ({ role, count })).filter(item => item.count > 0);
  })();

  const EmptyChartNote = () => (
    <div className="h-[250px] flex items-center justify-center text-sm text-muted-foreground">
      No data yet
    </div>
  );

  const filteredDealers = useMemo(() => {
    const q = dealerSearch.trim().toLowerCase();
    return dealers.filter((d) => {
      if (dealerFilter === 'CONFLICT') {
        if (d.mappingStatus !== 'CONFLICT' && !d.conflictDetails?.hasConflict) return false;
      } else if (dealerFilter === 'PENDING_APPROVAL') {
        if (d.mappingStatus !== 'PENDING_APPROVAL') return false;
      } else if (dealerFilter !== 'ALL' && d.linkStatus !== dealerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (d.name || '').toLowerCase().includes(q) ||
        (d.shopName || '').toLowerCase().includes(q) ||
        (d.phone || '').toLowerCase().includes(q) ||
        (d.gstin || '').toLowerCase().includes(q) ||
        (d.tallyShopCode || '').toLowerCase().includes(q)
      );
    });
  }, [dealers, dealerFilter, dealerSearch]);

  useEffect(() => {
    setDealerPage(1);
  }, [dealerFilter, dealerSearch, dealerPageSize]);

  const COLORS = ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444'];

  if (loading) {
    return <LoadingSpinner text="Loading CRM data..." />;
  }

  const handleSyncDealers = async () => {
    setSyncingDealers(true);
    try {
      const res = await dealerAPI.sync();
      toast.success(res.data?.message || 'Dealers synchronized');
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to sync dealers');
    } finally {
      setSyncingDealers(false);
    }
  };

  const openDealer360 = async (dealerId) => {
    setLoading360(true);
    setDealer360Tab('overview');
    try {
      const res = await dealerAPI.getOne(dealerId);
      const data = res.data?.data || null;
      setDealer360(data);
      setRadiusInput(
        data?.dealer?.checkInRadiusMeters != null ? String(data.dealer.checkInRadiusMeters) : ''
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load dealer 360 view');
    } finally {
      setLoading360(false);
    }
  };

  const handleSaveDealerRadius = async () => {
    if (!dealer360?.dealer?._id) return;
    try {
      const val = radiusInput.trim() === '' ? null : Number(radiusInput);
      const res = await dealerAPI.updateGeofence(dealer360.dealer._id, val);
      toast.success(res.data?.message || 'Dealer GPS radius updated');
      openDealer360(dealer360.dealer._id);
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update dealer radius');
    }
  };

  const handleManualLinkDealer = async () => {
    if (!linkModalDealer || !selectedLinkUserId) {
      toast.error('Choose a portal customer account to link');
      return;
    }
    try {
      const res = await dealerAPI.linkUser(linkModalDealer._id, selectedLinkUserId);
      toast.success(res.data?.message || 'Dealer manually linked');
      setLinkModalDealer(null);
      setSelectedLinkUserId('');
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to link dealer');
    }
  };

  const handleApproveMapping = async (dealerId, approve) => {
    try {
      const res = await dealerAPI.approveMapping(dealerId, approve);
      toast.success(res.data?.message || (approve ? 'Mapping approved' : 'Mapping rejected'));
      fetchCRMData(true);
      if (dealer360?.dealer?._id === dealerId) openDealer360(dealerId);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Mapping approval failed');
    }
  };

  const openCreateDealerModal = () => {
    setShowDealerPassword(false);
    setDealerForm({
      shopName: '',
      ownerName: '',
      phone: '',
      email: '',
      gstin: '',
      area: '',
      city: '',
      address: '',
      tier: 'STANDARD',
      creditLimit: '500000',
      checkInRadiusMeters: '',
      assignedSalesmanId: '',
      createAccount: true,
      accountEmail: '',
      accountPassword: '',
      customerUserId: '',
    });
    setShowCreateDealerModal(true);
  };

  const generateDealerTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$';
    let pwd = '';
    for (let i = 0; i < 10; i += 1) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setDealerForm((prev) => ({ ...prev, accountPassword: pwd }));
    setShowDealerPassword(true);
  };

  const handleCreateDealer = async (e) => {
    if (e) e.preventDefault();
    const trimmedShop = dealerForm.shopName.trim();
    if (!trimmedShop) {
      toast.error('Dealer / Shop Name is required');
      return;
    }
    const loginEmail = (dealerForm.accountEmail || dealerForm.email || '').trim().toLowerCase();
    if (dealerForm.createAccount) {
      if (!loginEmail || !loginEmail.includes('@')) {
        toast.error('Valid portal login email is required');
        return;
      }
      if (!dealerForm.accountPassword || dealerForm.accountPassword.length < 6) {
        toast.error('Portal password must be at least 6 characters');
        return;
      }
    }

    try {
      setSavingDealer(true);
      const payload = {
        name: trimmedShop,
        shopName: trimmedShop,
        ownerName: dealerForm.ownerName.trim(),
        phone: dealerForm.phone.trim(),
        email: (dealerForm.email || loginEmail || '').trim().toLowerCase(),
        gstin: dealerForm.gstin.trim().toUpperCase(),
        area: dealerForm.area.trim(),
        city: dealerForm.city.trim(),
        address: dealerForm.address.trim(),
        tier: dealerForm.tier,
        creditLimit: Number(dealerForm.creditLimit || 500000),
        ...(dealerForm.checkInRadiusMeters !== ''
          ? { checkInRadiusMeters: Number(dealerForm.checkInRadiusMeters) }
          : {}),
        ...(dealerForm.assignedSalesmanId ? { assignedSalesmanId: dealerForm.assignedSalesmanId } : {}),
        createAccount: Boolean(dealerForm.createAccount),
        ...(dealerForm.createAccount
          ? { accountEmail: loginEmail, accountPassword: dealerForm.accountPassword }
          : dealerForm.customerUserId
            ? { customerUserId: dealerForm.customerUserId }
            : {}),
      };
      const res = await dealerAPI.create(payload);
      toast.success(res.data?.message || `Dealer "${trimmedShop}" created`);
      setShowCreateDealerModal(false);
      await fetchCRMData(true);
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.response?.data?.errors?.[0]?.message ||
          err.message ||
          'Failed to create dealer'
      );
    } finally {
      setSavingDealer(false);
    }
  };

  const handleResolveConflict = async () => {
    if (!conflictModalDealer) return;
    try {
      const res = await dealerAPI.resolveConflict(conflictModalDealer._id, {
        chosenCustomerUserId: conflictResolution.chosenCustomerUserId || null,
        mergeFromDealerId: conflictResolution.mergeFromDealerId || null,
        resolutionNote: conflictResolution.resolutionNote || 'Resolved by admin',
      });
      toast.success(res.data?.message || 'Conflict resolved');
      setConflictModalDealer(null);
      setConflictResolution({ chosenCustomerUserId: '', mergeFromDealerId: '', resolutionNote: '' });
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resolve conflict');
    }
  };

  const handleCreateOpportunity = async (e) => {
    e.preventDefault();
    if (!oppForm.title.trim()) return;
    setSavingOpp(true);
    try {
      await opportunityAPI.create({
        ...oppForm,
        expectedValue: Number(oppForm.expectedValue || 0),
        followUpDate: oppForm.followUpDate || null,
      });
      toast.success('Opportunity created');
      setShowOppModal(false);
      setOppForm({
        title: '',
        dealerId: '',
        ownerId: '',
        stage: 'LEAD',
        expectedValue: '',
        followUpDate: '',
        nextAction: '',
        notes: '',
      });
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create opportunity');
    } finally {
      setSavingOpp(false);
    }
  };

  const handleStageChange = async (oppId, newStage) => {
    try {
      await opportunityAPI.updateStage(oppId, newStage);
      toast.success(`Stage updated to ${newStage}`);
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update stage');
    }
  };

  const handleConvertOpportunityToOrder = async () => {
    if (!convertOppTarget) return;
    const valid = convertItems.filter((i) => i.productId && Number(i.quantity) >= 1);
    if (valid.length === 0) {
      toast.error('Select at least one product item to convert to an order');
      return;
    }
    try {
      const res = await opportunityAPI.convertToOrder(convertOppTarget.id, valid);
      toast.success(res.data?.message || 'Converted to order');
      setConvertOppTarget(null);
      fetchCRMData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to convert opportunity');
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {
      case 'overview':
        return renderOverviewTab();
      case 'dealers':
        return renderDealersTab();
      case 'accounts':
        return renderAccountsTab();
      case 'leads':
        return renderLeadsTab();
      case 'opportunities':
        return renderOpportunitiesTab();
      case 'ai-query':
        return renderAIQueryTab();
      default:
        return renderOverviewTab();
    }
  };

  const renderOverviewTab = () => (
    <div className="space-y-6">
      {/* Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard
          title="Total Accounts"
          value={metrics.totalAccounts.toLocaleString()}
          icon={Users}
          variant="primary"
        />
        <MetricCard
          title="Active Leads"
          value={leadStats.active.toLocaleString()}
          icon={TrendingUp}
          variant="secondary"
        />
        <MetricCard
          title="Pipeline Value"
          value={`₹${(metrics.pipelineValue / 1000000).toFixed(2)}M`}
          icon={DollarSign}
          variant="accent"
        />
        <MetricCard
          title="Avg Deal Size"
          value={`₹${(metrics.avgDealSize / 1000).toFixed(0)}K`}
          icon={Award}
          variant="success"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Opportunities by Stage */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PieChart className="h-5 w-5 text-primary" />
              Opportunities by Stage
            </CardTitle>
          </CardHeader>
          <CardContent>
            {opportunityStageData.length === 0 ? <EmptyChartNote /> : (
            <ResponsiveContainer width="100%" height={250}>
              <RechartsPie>
                <Pie
                  data={opportunityStageData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {opportunityStageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </RechartsPie>
            </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Lead Sources */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-secondary" />
              Lead Sources
            </CardTitle>
          </CardHeader>
          <CardContent>
            {leadSourceData.length === 0 ? <EmptyChartNote /> : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={leadSourceData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="count" fill="#8b5cf6" />
              </BarChart>
            </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Accounts by Role - real counts from the user directory */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-accent" />
                Accounts by Role
              </CardTitle>
            </CardHeader>
            <CardContent>
              {accountsByRole.length === 0 ? <EmptyChartNote /> : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={accountsByRole}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="role" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="count" fill="#10b981" />
                </BarChart>
              </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
        
        {/* Pipeline Summary Stats — real numbers only */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Pipeline Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Pipeline Value</p>
                <p className="text-2xl font-bold">₹{(metrics.pipelineValue / 1000000).toFixed(2)}M</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Closed Won</p>
                <p className="text-lg font-semibold">{metrics.closedWon.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Conversion Rate</p>
                <p className="text-lg font-semibold text-success">{metrics.conversionRate}%</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      
    </div>
  );

  const renderAccountsTab = () => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Account Management
          </CardTitle>
          <div className="flex items-center gap-3">
            <Input
              placeholder="Search accounts..."
              icon={Search}
              className="w-64"
            />
            <Button variant="outline">
              <Filter className="h-4 w-4 mr-2" />
              Filter
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Account ID</TableHead>
              <TableHead>Company Name</TableHead>
              <TableHead>Industry</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Territory</TableHead>
              <TableHead>Annual Revenue</TableHead>
              <TableHead>Manager</TableHead>
              <TableHead>Last Activity</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((account) => (
              <TableRow key={account.id}>
                <TableCell className="font-medium">{account.id}</TableCell>
                <TableCell className="font-semibold">{account.name}</TableCell>
                <TableCell>{account.industry}</TableCell>
                <TableCell>
                  <Badge variant="outline">{account.accountType}</Badge>
                </TableCell>
                <TableCell>{account.territory}</TableCell>
                <TableCell>{(account.revenue / 1000000).toFixed(1)}M</TableCell>
                <TableCell>{account.manager}</TableCell>
                <TableCell>{formatRelativeTime(account.lastActivity)}</TableCell>
                <TableCell>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    onClick={() => setSelectedAccount(account)}
                  >
                    View Profile
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  const renderLeadsTab = () => {
    // Lead metrics come from `leadStats` — the exact same source as the
    // Overview "Active Leads" card, so both tabs always agree.
    return (
    <div className="space-y-6">
      {/* Lead Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <MetricCard
          title="Total Leads"
          value={leadStats.total.toLocaleString()}
          icon={UserCheck}
          variant="info"
        />
        <MetricCard
          title="New (7 Days)"
          value={leadStats.newThisWeek.toLocaleString()}
          icon={Phone}
          variant="warning"
        />
        <MetricCard
          title="Active Leads"
          value={leadStats.active.toLocaleString()}
          icon={CheckCircle2}
          variant="success"
        />
        <MetricCard
          title="Inactive"
          value={leadStats.inactive.toLocaleString()}
          icon={TrendingDown}
          variant="destructive"
        />
      </div>

      {/* Leads Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5 text-secondary" />
            Lead Management
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Lead ID</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Budget</TableHead>
                <TableHead>Territory</TableHead>
                <TableHead>Assigned To</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leads.map((lead) => (
                <TableRow key={lead.id}>
                  <TableCell className="font-medium">{lead.id}</TableCell>
                  <TableCell className="font-semibold">{lead.name}</TableCell>
                  <TableCell>{lead.company}</TableCell>
                  <TableCell>
                    <Badge variant={getLeadStatusVariant(lead.status)}>
                      {lead.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{lead.source.replace('_', ' ')}</Badge>
                  </TableCell>
                  <TableCell>{(lead.budget / 1000).toFixed(0)}K</TableCell>
                  <TableCell>{lead.territory}</TableCell>
                  <TableCell>{lead.assignedTo}</TableCell>
                  <TableCell>{formatRelativeTime(lead.created)}</TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm">
                      Convert
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
    );
  };

  const renderDealersTab = () => {
    const dealerCounts = {
      ALL: dealers.length,
      LINKED: dealers.filter((d) => d.linkStatus === 'AUTO_LINKED' || d.linkStatus === 'MANUAL_LINKED').length,
      AUTO_LINKED: dealers.filter((d) => d.linkStatus === 'AUTO_LINKED').length,
      MANUAL_LINKED: dealers.filter((d) => d.linkStatus === 'MANUAL_LINKED').length,
      UNLINKED_LEDGER: dealers.filter((d) => d.linkStatus === 'UNLINKED_LEDGER').length,
      PORTAL_ONLY: dealers.filter((d) => d.linkStatus === 'PORTAL_ONLY').length,
      PENDING_APPROVAL: dealers.filter((d) => d.mappingStatus === 'PENDING_APPROVAL').length,
      CONFLICT: dealers.filter((d) => d.mappingStatus === 'CONFLICT' || d.conflictDetails?.hasConflict).length,
    };

    const filterMeta = [
      { id: 'ALL', label: 'All Dealers' },
      { id: 'AUTO_LINKED', label: 'Auto Linked' },
      { id: 'MANUAL_LINKED', label: 'Manual Linked' },
      { id: 'UNLINKED_LEDGER', label: 'Ledger Only' },
      { id: 'PORTAL_ONLY', label: 'Portal Only' },
      { id: 'PENDING_APPROVAL', label: 'Needs Approval' },
      { id: 'CONFLICT', label: 'Conflicts' },
    ];

    const formatLinkLabel = (status) => {
      switch (status) {
        case 'AUTO_LINKED': return 'Auto Linked';
        case 'MANUAL_LINKED': return 'Manual Linked';
        case 'UNLINKED_LEDGER': return 'Ledger Only';
        case 'PORTAL_ONLY': return 'Portal Only';
        default: return status || 'Unknown';
      }
    };

    return (
    <div className="space-y-5">
      {/* Executive Dealer Identity Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setDealerFilter('ALL')}
          className={`text-left p-4 rounded-xl border transition-all ${
            dealerFilter === 'ALL'
              ? 'bg-blue-500/10 border-blue-500/40 shadow-sm'
              : 'bg-card border-border/80 hover:border-border'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Canonical Dealers</span>
            <Building2 className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold mt-1.5">{dealerCounts.ALL}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Unified Tally &amp; Portal profiles</p>
        </button>

        <button
          type="button"
          onClick={() => setDealerFilter('AUTO_LINKED')}
          className={`text-left p-4 rounded-xl border transition-all ${
            dealerFilter === 'AUTO_LINKED' || dealerFilter === 'MANUAL_LINKED'
              ? 'bg-emerald-500/10 border-emerald-500/40 shadow-sm'
              : 'bg-card border-border/80 hover:border-border'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Linked Accounts</span>
            <Link2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-emerald-500 mt-1.5">{dealerCounts.LINKED}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {dealerCounts.AUTO_LINKED} auto · {dealerCounts.MANUAL_LINKED} manual
          </p>
        </button>

        <button
          type="button"
          onClick={() => setDealerFilter('UNLINKED_LEDGER')}
          className={`text-left p-4 rounded-xl border transition-all ${
            dealerFilter === 'UNLINKED_LEDGER'
              ? 'bg-amber-500/10 border-amber-500/40 shadow-sm'
              : 'bg-card border-border/80 hover:border-border'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Unlinked Ledger</span>
            <Receipt className="h-4 w-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-500 mt-1.5">{dealerCounts.UNLINKED_LEDGER}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Ready for portal account link</p>
        </button>

        <button
          type="button"
          onClick={() => setDealerFilter(dealerCounts.CONFLICT > 0 ? 'CONFLICT' : 'PENDING_APPROVAL')}
          className={`text-left p-4 rounded-xl border transition-all ${
            dealerFilter === 'CONFLICT' || dealerFilter === 'PENDING_APPROVAL'
              ? 'bg-rose-500/10 border-rose-500/40 shadow-sm'
              : 'bg-card border-border/80 hover:border-border'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Conflicts &amp; Review</span>
            <ShieldAlert className={`h-4 w-4 ${dealerCounts.CONFLICT + dealerCounts.PENDING_APPROVAL > 0 ? 'text-rose-500' : 'text-muted-foreground'}`} />
          </div>
          <p className={`text-2xl font-bold mt-1.5 ${dealerCounts.CONFLICT + dealerCounts.PENDING_APPROVAL > 0 ? 'text-rose-500' : ''}`}>
            {dealerCounts.CONFLICT + dealerCounts.PENDING_APPROVAL}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {dealerCounts.CONFLICT} conflicts · {dealerCounts.PENDING_APPROVAL} approvals
          </p>
        </button>
      </div>

      {/* Filter Dropdown + Search Bar */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 p-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-5">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search shop name, phone, GSTIN, or Tally code..."
              value={dealerSearch}
              onChange={(e) => setDealerSearch(e.target.value)}
              className="h-10 w-full pl-9 pr-3 text-xs sm:text-sm rounded-lg border border-input bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="relative md:col-span-3">
            <Filter className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={dealerFilter}
              onChange={(e) => setDealerFilter(e.target.value)}
              className="h-10 w-full pl-8 pr-3 text-xs font-semibold rounded-lg border border-input bg-background cursor-pointer"
              aria-label="Filter dealers by link status"
            >
              {filterMeta.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label} ({dealerCounts[st.id] ?? 0})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4 flex items-center justify-end gap-2">
            <Button
              variant="outline"
              onClick={handleSyncDealers}
              disabled={syncingDealers}
              size="sm"
              className="h-10 gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingDealers ? 'animate-spin' : ''}`} />
              Auto-Match &amp; Sync
            </Button>
            <Button
              onClick={openCreateDealerModal}
              size="sm"
              className="h-10 gap-1.5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Dealer
            </Button>
          </div>
        </div>
      </div>

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" />
              Unified Dealer Directory ({filteredDealers.length})
            </CardTitle>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-muted-foreground hidden sm:inline">
                Tally-authoritative receivables with portal identity mapping
              </span>
              <select
                value={dealerPageSize}
                onChange={(e) => setDealerPageSize(Number(e.target.value))}
                className="h-7 px-2 rounded-md border border-input bg-background text-[11px] font-medium"
                aria-label="Dealers per page"
              >
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredDealers.length / dealerPageSize));
            const safePage = Math.min(dealerPage, totalPages);
            const startIdx = (safePage - 1) * dealerPageSize;
            const pagedDealers = filteredDealers.slice(startIdx, startIdx + dealerPageSize);
            return (
          <>
          <div className="w-full overflow-x-hidden">
            <table className="w-full table-fixed text-sm border-collapse">
              <thead>
                <tr className="bg-muted/30 border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pl-5 pr-2 w-[25%]">Dealer / Shop</th>
                  <th className="py-3 px-2 w-[14%]">Contact &amp; GSTIN</th>
                  <th className="py-3 px-2 w-[12%]">Link Status</th>
                  <th className="py-3 px-2 w-[14%]">Portal Account</th>
                  <th className="py-3 px-2 w-[10%]">Tier &amp; GPS</th>
                  <th className="py-3 px-2 w-[9%]">Due</th>
                  <th className="py-3 pl-2 pr-5 w-[16%] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {pagedDealers.map((d) => {
                  const hasConflict = d.mappingStatus === 'CONFLICT' || d.conflictDetails?.hasConflict;
                  const needsApproval = d.mappingStatus === 'PENDING_APPROVAL';
                  const tierBadgeStyle =
                    d.tier === 'PLATINUM'
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      : d.tier === 'GOLD'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : d.tier === 'SILVER'
                          ? 'bg-slate-400/15 text-slate-300 border-slate-400/30'
                          : 'bg-muted text-muted-foreground border-border/60';
                  return (
                  <tr key={d._id} className="hover:bg-muted/20 transition-colors">
                    <td className="py-3 pl-5 pr-2 align-middle">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-xs font-bold text-blue-400 shrink-0">
                          {(d.shopName || d.name || 'D').slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-xs sm:text-sm truncate" title={d.shopName || d.name}>{d.shopName || d.name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            <span className="font-mono">{d.tallyShopCode || 'No Code'}</span>
                            {d.area ? ` · ${d.area}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 align-middle">
                      <p className="text-xs font-medium truncate">{d.phone || '—'}</p>
                      <p className="text-[11px] font-mono text-muted-foreground/75 truncate" title={d.gstin || ''}>{d.gstin || 'GSTIN —'}</p>
                    </td>
                    <td className="py-3 px-2 align-middle">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            d.linkStatus === 'AUTO_LINKED' || d.linkStatus === 'MANUAL_LINKED'
                              ? 'success'
                              : d.linkStatus === 'UNLINKED_LEDGER'
                                ? 'warning'
                                : 'info'
                          }
                          className="text-[10px] whitespace-nowrap"
                        >
                          {formatLinkLabel(d.linkStatus)}
                        </Badge>
                        {hasConflict && (
                          <Badge variant="destructive" className="text-[10px]">Conflict</Badge>
                        )}
                        {needsApproval && (
                          <Badge variant="warning" className="text-[10px]">Review</Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 align-middle">
                      {d.customerUserId ? (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                          <span className="text-xs font-medium truncate" title={d.customerUserId.email}>{d.customerUserId.email}</span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-amber-400/90 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500/80 shrink-0" />
                          Unlinked
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2 align-middle">
                      <div className="space-y-0.5 min-w-0">
                        <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border ${tierBadgeStyle}`}>
                          {d.tier || 'STANDARD'}
                        </span>
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                          <Compass className="h-3 w-3 text-blue-400 shrink-0" />
                          {d.checkInRadiusMeters ? `${d.checkInRadiusMeters}m` : 'Inherited'}
                        </p>
                      </div>
                    </td>
                    <td className="py-3 px-2 align-middle font-semibold text-xs sm:text-sm whitespace-nowrap tabular-nums">
                      {formatINR(d.initialOutstanding || 0)}
                    </td>
                    <td className="py-3 pl-2 pr-5 align-middle text-right">
                      <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => openDealer360(d._id)} className="h-7 px-2.5 text-[11px] gap-1 whitespace-nowrap">
                          <Eye className="h-3 w-3 shrink-0" />
                          Profile
                        </Button>
                        {needsApproval && (
                          <>
                            <Button size="sm" onClick={() => handleApproveMapping(d._id, true)} className="h-7 px-2 text-[11px] whitespace-nowrap">
                              Approve
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => handleApproveMapping(d._id, false)} className="h-7 px-2 text-[11px] whitespace-nowrap">
                              Reject
                            </Button>
                          </>
                        )}
                        {hasConflict && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-[11px] border-rose-500/40 text-rose-400 hover:bg-rose-500/10 whitespace-nowrap"
                            onClick={() => {
                              setConflictModalDealer(d);
                              setConflictResolution({
                                chosenCustomerUserId: d.customerUserId?._id || '',
                                mergeFromDealerId: '',
                                resolutionNote: '',
                              });
                            }}
                          >
                            Resolve
                          </Button>
                        )}
                        {!d.customerUserId && !hasConflict && (
                          <Button
                            size="sm"
                            className="h-7 px-2.5 text-[11px] gap-1 whitespace-nowrap"
                            onClick={() => {
                              setLinkModalDealer(d);
                              setSelectedLinkUserId('');
                            }}
                          >
                            <Link2 className="h-3 w-3 shrink-0" />
                            Link
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {filteredDealers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-sm text-muted-foreground">
                      No dealers match the current filter. Click &ldquo;Auto-Match &amp; Sync&rdquo; to unify Tally ledger shops and portal customers.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredDealers.length > 0 && (
            <div className="px-5 py-3 border-t border-border/60 bg-muted/15 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Showing <strong className="text-foreground">{startIdx + 1}–{Math.min(startIdx + dealerPageSize, filteredDealers.length)}</strong> of{' '}
                <strong className="text-foreground">{filteredDealers.length}</strong> dealers
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setDealerPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2.5 text-xs"
                >
                  Prev
                </Button>
                <span className="px-2 font-medium text-foreground">
                  Page {safePage} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() => setDealerPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 px-2.5 text-xs"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
          </>
            );
          })()}
        </CardContent>
      </Card>
    </div>
    );
  };

  const renderOpportunitiesTab = () => {
    const stagesOrder = ['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
    const stagePillStyles = {
      LEAD: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      QUALIFIED: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
      PROPOSAL: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
      NEGOTIATION: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      WON: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      LOST: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    };

    const filteredOpps = opportunities.filter((opp) => {
      const matchesStage = oppStageFilter === 'ALL' || opp.stage === oppStageFilter;
      const q = oppSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        opp.name?.toLowerCase().includes(q) ||
        opp.accountName?.toLowerCase().includes(q) ||
        opp.owner?.toLowerCase().includes(q);
      return matchesStage && matchesSearch;
    });

    const formatShortDate = (d) => {
      if (!d) return 'Not set';
      const parsed = new Date(d);
      if (Number.isNaN(parsed.getTime())) return 'Not set';
      return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    const wonValue = oppSummary.wonValue ?? opportunities
      .filter((o) => o.stage === 'WON')
      .reduce((s, o) => s + Number(o.amount || 0), 0);

    return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Opportunities Sales Pipeline</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track leads &amp; dealers from creation to Won/Lost with expected value, salesman owner, and follow-up date.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex p-0.5 rounded-lg bg-muted/50 border border-border text-xs">
            <button
              type="button"
              onClick={() => setOppViewMode('table')}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                oppViewMode === 'table' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Table
            </button>
            <button
              type="button"
              onClick={() => setOppViewMode('board')}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                oppViewMode === 'board' ? 'bg-blue-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Pipeline Board
            </button>
          </div>
          <Button onClick={() => setShowOppModal(true)} size="sm" className="gap-1.5">
            <Plus className="h-4 w-4" />
            New Opportunity
          </Button>
        </div>
      </div>

      {/* Opportunity Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Opportunities"
          value={(oppSummary.total || opportunities.length).toLocaleString()}
          subtitle={`${opportunities.filter((o) => !['WON', 'LOST'].includes(o.stage)).length} open in pipeline`}
          icon={Briefcase}
          variant="primary"
        />
        <MetricCard
          title="Active Pipeline Value"
          value={formatINR(oppSummary.pipelineValue || 0)}
          subtitle="Excludes Closed Won & Lost"
          icon={DollarSign}
          variant="accent"
        />
        <MetricCard
          title="Closed Won"
          value={(oppSummary.wonCount || 0).toLocaleString()}
          subtitle={`Won Value: ${formatINR(wonValue)}`}
          icon={CheckCircle2}
          variant="success"
        />
        <MetricCard
          title="Closed Lost"
          value={(oppSummary.lostCount || 0).toLocaleString()}
          subtitle={`Win Rate: ${oppSummary.conversionRate || 0}%`}
          icon={TrendingDown}
          variant="destructive"
        />
      </div>

      {/* Stage Filter Dropdown & Search Toolbar */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 p-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-6">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search opportunity title, dealer shop, or salesman owner..."
              value={oppSearch}
              onChange={(e) => setOppSearch(e.target.value)}
              className="h-10 w-full pl-9 pr-3 text-xs sm:text-sm rounded-lg border border-input bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="relative md:col-span-4">
            <Filter className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={oppStageFilter}
              onChange={(e) => setOppStageFilter(e.target.value)}
              className="h-10 w-full pl-8 pr-3 text-xs font-semibold rounded-lg border border-input bg-background cursor-pointer"
              aria-label="Filter by pipeline stage"
            >
              <option value="ALL">All Pipeline Stages ({opportunities.length})</option>
              {stagesOrder.map((st) => {
                const count = opportunities.filter((o) => o.stage === st).length;
                return (
                  <option key={st} value={st}>
                    {st} ({count})
                  </option>
                );
              })}
            </select>
          </div>
          <div className="md:col-span-2 flex items-center justify-end gap-2">
            {(oppSearch || oppStageFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setOppSearch('');
                  setOppStageFilter('ALL');
                }}
                className="text-xs font-semibold text-blue-400 hover:underline whitespace-nowrap"
              >
                Reset
              </button>
            )}
            <span className="inline-flex items-center justify-center px-3 h-10 rounded-lg bg-muted/40 border border-border text-xs text-muted-foreground whitespace-nowrap w-full md:w-auto">
              <strong className="text-foreground mr-1">{filteredOpps.length}</strong> / {opportunities.length} deals
            </span>
          </div>
        </div>
      </div>

      {/* TABLE VIEW */}
      {oppViewMode === 'table' ? (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5 flex flex-row items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="h-4 w-4 text-blue-500" />
              Sales Pipeline ({filteredOpps.length})
            </CardTitle>
            <span className="text-[11px] text-muted-foreground hidden sm:inline">Stage updates auto-adjust deal probability</span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="w-full overflow-x-hidden">
              <table className="w-full table-fixed text-sm border-collapse">
                <thead>
                  <tr className="bg-muted/30 border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-3 pl-5 pr-2 w-[23%]">Opportunity</th>
                    <th className="py-3 px-2 w-[19%]">Dealer</th>
                    <th className="py-3 px-2 w-[17%]">Stage &amp; Prob</th>
                    <th className="py-3 px-2 w-[11%]">Value</th>
                    <th className="py-3 px-2 w-[15%]">Owner &amp; Follow-Up</th>
                    <th className="py-3 pl-2 pr-5 w-[15%] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredOpps.map((opp) => {
                    const isOverdue =
                      opp.followUpDate &&
                      opp.stage !== 'WON' &&
                      opp.stage !== 'LOST' &&
                      opp.followUpDate < new Date();
                    const stageStyle = stagePillStyles[opp.stage] || stagePillStyles.LEAD;
                    const probColor =
                      opp.stage === 'WON'
                        ? 'bg-emerald-500'
                        : opp.stage === 'LOST'
                          ? 'bg-rose-500'
                          : 'bg-blue-500';
                    return (
                      <tr key={opp.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3.5 pl-5 pr-2 align-middle">
                          <p className="font-semibold text-xs sm:text-sm text-foreground truncate" title={opp.name}>
                            {opp.name}
                          </p>
                          {opp.nextAction && (
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5" title={opp.nextAction}>
                              {opp.nextAction}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-2 align-middle">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs font-medium truncate" title={opp.accountName}>
                              {opp.accountName}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-2 align-middle">
                          <div className="space-y-1.5 max-w-[140px]">
                            <select
                              value={opp.stage}
                              onChange={(e) => handleStageChange(opp.id, e.target.value)}
                              className={`w-full h-7 px-2 text-[11px] rounded-md border font-semibold cursor-pointer ${stageStyle}`}
                            >
                              {stagesOrder.map((st) => (
                                <option key={st} value={st} className="bg-card text-foreground">
                                  {st}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div
                                  className={`h-full transition-all rounded-full ${probColor}`}
                                  style={{ width: `${opp.probability}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">{opp.probability}%</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-2 align-middle font-bold text-xs sm:text-sm whitespace-nowrap tabular-nums">
                          {formatINR(opp.amount)}
                        </td>
                        <td className="py-3.5 px-2 align-middle">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="w-4 h-4 rounded-full bg-blue-500/15 text-blue-400 text-[9px] font-bold flex items-center justify-center shrink-0">
                                {(opp.owner || 'S').slice(0, 1).toUpperCase()}
                              </span>
                              <span className="text-xs font-medium truncate" title={opp.owner}>{opp.owner}</span>
                            </div>
                            <span
                              className={`inline-block text-[11px] ${
                                isOverdue
                                  ? 'px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-400 font-semibold'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {formatShortDate(opp.followUpDate)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 pl-2 pr-5 align-middle text-right">
                          {opp.convertedOrderNumber ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <span
                                title={opp.convertedOrderNumber}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-semibold whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                {opp.convertedOrderNumber.length > 14
                                  ? `ORD-${opp.convertedOrderNumber.slice(-6)}`
                                  : opp.convertedOrderNumber}
                              </span>
                              {opp.raw?.dealerId && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openDealer360(opp.raw.dealerId._id || opp.raw.dealerId)}
                                  className="h-7 px-2 text-[11px] gap-1"
                                  title="Open Linked Client Profile"
                                >
                                  <Eye className="h-3 w-3 shrink-0" />
                                  Profile
                                </Button>
                              )}
                            </div>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-[11px] gap-1 border-blue-500/35 text-blue-400 hover:bg-blue-500/10 whitespace-nowrap"
                              onClick={() => {
                                setConvertOppTarget(opp);
                                setConvertItems(
                                  opp.raw?.items?.length
                                    ? opp.raw.items.map((it) => ({
                                        productId: it.productId,
                                        quantity: it.quantity,
                                      }))
                                    : [{ productId: '', quantity: 1 }]
                                );
                              }}
                            >
                              <ShoppingCart className="h-3 w-3 shrink-0" />
                              Convert
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredOpps.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-10 text-sm text-muted-foreground">
                        No opportunities match your filter. Click &ldquo;New Opportunity&rdquo; to start tracking deals.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        /* KANBAN PIPELINE BOARD VIEW — spacious 3x2 grid with zero squish */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {stagesOrder.map((st) => {
            const colOpps = filteredOpps.filter((o) => o.stage === st);
            const colValue = colOpps.reduce((s, o) => s + Number(o.amount || 0), 0);
            const colTopBorder = {
              LEAD: 'border-t-slate-500',
              QUALIFIED: 'border-t-blue-500',
              PROPOSAL: 'border-t-indigo-500',
              NEGOTIATION: 'border-t-amber-500',
              WON: 'border-t-emerald-500',
              LOST: 'border-t-rose-500',
            }[st];
            return (
              <div
                key={st}
                className={`rounded-xl border border-slate-200/80 dark:border-slate-800/90 border-t-2 ${colTopBorder} bg-white dark:bg-slate-900/80 flex flex-col overflow-hidden shadow-sm`}
              >
                <div className="px-4 py-3 border-b border-border/60 bg-muted/20 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${stagePillStyles[st]}`}>
                      {st}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-muted text-[11px] font-bold text-foreground">
                      {colOpps.length}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-foreground tabular-nums">
                    {formatINR(colValue)}
                  </span>
                </div>

                <div className="p-3 space-y-3 flex-1">
                  {colOpps.map((opp) => {
                    const isOverdue =
                      opp.followUpDate &&
                      opp.stage !== 'WON' &&
                      opp.stage !== 'LOST' &&
                      opp.followUpDate < new Date();
                    return (
                    <div
                      key={opp.id}
                      className="p-3.5 rounded-xl border border-border bg-card/90 hover:border-blue-500/40 transition-colors space-y-2.5 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-foreground leading-snug">{opp.name}</p>
                        <span className="text-sm font-bold text-emerald-400 whitespace-nowrap tabular-nums shrink-0">
                          {formatINR(opp.amount)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                        <span className="truncate font-medium text-foreground/85" title={opp.accountName}>
                          {opp.accountName}
                        </span>
                      </div>

                      {opp.nextAction && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2">{opp.nextAction}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <span className="w-5 h-5 rounded-full bg-blue-500/15 text-blue-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {(opp.owner || 'S').slice(0, 1).toUpperCase()}
                          </span>
                          <span className="font-medium text-foreground/90">{opp.owner}</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-medium whitespace-nowrap ${
                            isOverdue
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30 font-semibold'
                              : 'bg-muted/60 text-muted-foreground'
                          }`}
                        >
                          {formatShortDate(opp.followUpDate)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                        <select
                          value={opp.stage}
                          onChange={(e) => handleStageChange(opp.id, e.target.value)}
                          className={`h-8 px-2.5 text-xs rounded-lg border font-semibold cursor-pointer ${stagePillStyles[opp.stage] || ''}`}
                        >
                          {stagesOrder.map((opt) => (
                            <option key={opt} value={opt} className="bg-card text-foreground">{opt}</option>
                          ))}
                        </select>

                        {opp.convertedOrderNumber ? (
                          <span
                            title={opp.convertedOrderNumber}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono font-semibold whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            {opp.convertedOrderNumber.length > 14
                              ? `ORD-${opp.convertedOrderNumber.slice(-6)}`
                              : opp.convertedOrderNumber}
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 text-xs gap-1 border-blue-500/35 text-blue-400 hover:bg-blue-500/10"
                            onClick={() => {
                              setConvertOppTarget(opp);
                              setConvertItems(
                                opp.raw?.items?.length
                                  ? opp.raw.items.map((it) => ({
                                      productId: it.productId,
                                      quantity: it.quantity,
                                    }))
                                  : [{ productId: '', quantity: 1 }]
                              );
                            }}
                          >
                            <ShoppingCart className="h-3 w-3" />
                            Convert
                          </Button>
                        )}
                      </div>
                    </div>
                    );
                  })}
                  {colOpps.length === 0 && (
                    <div className="min-h-[110px] rounded-xl border border-dashed border-border/70 flex items-center justify-center text-xs text-muted-foreground">
                      No deals in {st}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    );
  };

  const renderAIQueryTab = () => {
    const exampleQueries = [
      'Show me all opportunities closing this month',
      'What are the pending tasks for TechCorp?',
      'Show me leads from website that are not converted',
      'Give me account summary for Acme Corp',
      'What is the pipeline analysis?',
      'Show recent activities',
    ];

    const handleAIQuery = async () => {
      if (!aiQuery.trim()) return;

      try {
        setAiQueryLoading(true);
        setAiQueryError(null);
        setAiQueryResult(null);

        const response = await llmQueryAPI.processQuery(aiQuery);
        const result = response.data;

        setAiQueryResult(result);
        
        // Add to history
        setAiQueryHistory(prev => [{
          id: Date.now(),
          query: aiQuery,
          timestamp: new Date(),
          result: result
        }, ...prev].slice(0, 10)); // Keep last 10 queries

        setAiQuery('');
      } catch (err) {
        console.error('Error processing query:', err);
        setAiQueryError(err.response?.data?.detail || err.message || 'Failed to process query');
      } finally {
        setAiQueryLoading(false);
      }
    };

    const handleExampleClick = (exampleQuery) => {
      setAiQuery(exampleQuery);
    };

    const renderQueryResult = () => {
      if (!aiQueryResult) return null;

      const payload = aiQueryResult.data || aiQueryResult.result || aiQueryResult;
      const naturalResponse = aiQueryResult.natural_response || aiQueryResult.answer || payload.answer || payload.natural_response || payload.message || (typeof payload === 'string' ? payload : '');
      const queryType = payload.query_type || payload.type || aiQueryResult.type || 'AI Reasoning Query';
      const data = payload.data || (Array.isArray(payload) ? payload : null);

      return (
        <div className="space-y-4">
          {/* Natural Language Response */}
          {naturalResponse && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Brain className="h-5 w-5 text-primary" />
                  AI Response
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-foreground whitespace-pre-wrap">{naturalResponse}</p>
              </CardContent>
            </Card>
          )}

          {/* Query Result Data */}
          {Array.isArray(data) && data.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-primary" />
                  Results ({data.length} {data.length === 1 ? 'item' : 'items'})
                  <Badge variant="outline" className="ml-2">
                    {queryType.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    {Object.keys(data[0] || {}).length > 0 && (
                      <TableRow>
                        {Object.keys(data[0]).map((key) => (
                          <TableHead key={key}>{key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</TableHead>
                        ))}
                      </TableRow>
                    )}
                  </TableHeader>
                  <TableBody>
                    {data.map((item, index) => (
                      <TableRow key={index}>
                        {Object.entries(item).map(([key, value]) => (
                          <TableCell key={key}>
                            {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Object Result */}
          {!Array.isArray(data) && typeof data === 'object' && Object.keys(data).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-primary" />
                  Query Result
                </CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="bg-muted p-4 rounded-lg overflow-auto text-sm">
                  {JSON.stringify(data, null, 2)}
                </pre>
              </CardContent>
            </Card>
          )}

          {/* No Results */}
          {(!data || (Array.isArray(data) && data.length === 0) || (typeof data === 'object' && Object.keys(data).length === 0)) && (
            <Card>
              <CardContent className="pt-6 text-center py-12">
                <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">No data found for your query.</p>
              </CardContent>
            </Card>
          )}
        </div>
      );
    };

    return (
      <div className="space-y-6">
        {/* Error Alert */}
        {aiQueryError && (
          <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {aiQueryError}
            </span>
            <button type="button" onClick={() => setAiQueryError(null)} className="underline">Dismiss</button>
          </div>
        )}

        {/* Query Input */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-primary" />
              Natural Language Query
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                placeholder="Ask a question about your CRM data... (e.g., Show me all opportunities closing this month)"
                value={aiQuery}
                onChange={(e) => setAiQuery(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && !aiQueryLoading && handleAIQuery()}
                icon={Search}
                className="flex-1"
              />
              <Button onClick={handleAIQuery} disabled={aiQueryLoading || !aiQuery.trim()}>
                {aiQueryLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4 mr-2" />
                    Query
                  </>
                )}
              </Button>
            </div>

            {/* Example Queries */}
            <div>
              <p className="text-sm text-muted-foreground mb-2 flex items-center gap-2">
                <Lightbulb className="h-4 w-4" />
                Example queries:
              </p>
              <div className="flex flex-wrap gap-2">
                {exampleQueries.map((example, index) => (
                  <Button
                    key={index}
                    variant="outline"
                    size="sm"
                    onClick={() => handleExampleClick(example)}
                    className="text-xs"
                  >
                    {example}
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Loading State */}
        {aiQueryLoading && (
          <Card>
            <CardContent className="pt-6 text-center py-12">
              <Loader2 className="h-8 w-8 mx-auto animate-spin text-primary mb-4" />
              <p className="text-muted-foreground">Processing your query...</p>
            </CardContent>
          </Card>
        )}

        {/* Query Results */}
        {!aiQueryLoading && aiQueryResult && renderQueryResult()}

        {/* Query History */}
        {aiQueryHistory.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-primary" />
                Recent Queries
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {aiQueryHistory.map((historyItem) => (
                  <div
                    key={historyItem.id}
                    className="p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors cursor-pointer"
                    onClick={() => {
                      setAiQuery(historyItem.query);
                      setAiQueryResult(historyItem.result);
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <p className="font-medium">{historyItem.query}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {historyItem.timestamp.toLocaleString()}
                        </p>
                      </div>
                      {historyItem.result?.result?.success && (
                        <CheckCircle className="h-4 w-4 text-success" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade-in select-none">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Customer Relationship Management
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Live Accounts
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-1 text-xs">
            Manage customer accounts, sales pipeline, deal velocity, and intelligent natural-language queries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => fetchCRMData(true)} disabled={syncing} className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync
          </Button>
        </div>
      </div>

      {/* Tab Navigation - Enterprise Tab Bar */}
      <div className="flex items-center border-b border-slate-200 dark:border-slate-800 space-x-1">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'overview'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5 mr-2" />
          Overview
        </button>
        <button
          onClick={() => setActiveTab('dealers')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'dealers'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <UserCheck className="h-3.5 w-3.5 mr-2" />
          Unified Dealers ({dealers.length})
        </button>
        <button
          onClick={() => setActiveTab('accounts')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'accounts'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <Building2 className="h-3.5 w-3.5 mr-2" />
          Accounts ({accounts.length})
        </button>
        <button
          onClick={() => setActiveTab('leads')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'leads'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <Target className="h-3.5 w-3.5 mr-2" />
          Leads
        </button>
        <button
          onClick={() => setActiveTab('opportunities')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'opportunities'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <DollarSign className="h-3.5 w-3.5 mr-2" />
          Opportunities
        </button>
        <button
          onClick={() => setActiveTab('ai-query')}
          className={`flex items-center px-4 py-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === 'ai-query'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:border-slate-300'
          }`}
        >
          <Brain className="h-3.5 w-3.5 mr-2" />
          Natural Query Assistant
        </button>
      </div>

      {/* Tab Content */}
      {renderTabContent()}

      {/* New Opportunity Modal */}
      {showOppModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateOpportunity}
            className="bg-card border border-border rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-border bg-gradient-to-r from-blue-600/10 via-card to-indigo-600/5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Target className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">New Sales Opportunity</h3>
                  <p className="text-[11px] text-muted-foreground">Track deal stage, expected order value, owner &amp; follow-up</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOppModal(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1.5">Opportunity Title *</label>
                <Input
                  required
                  value={oppForm.title}
                  onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })}
                  placeholder="e.g., Q4 Hardware Restock - Andheri Electronics"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="font-semibold block mb-1.5">Dealer</label>
                  <select
                    value={oppForm.dealerId}
                    onChange={(e) => setOppForm({ ...oppForm, dealerId: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background truncate"
                  >
                    <option value="">Select dealer...</option>
                    {dealers.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.shopName || d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="font-semibold block mb-1.5">Owner (Salesman)</label>
                  <select
                    value={oppForm.ownerId}
                    onChange={(e) => setOppForm({ ...oppForm, ownerId: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background truncate"
                  >
                    <option value="">Current user / Auto</option>
                    {salesmenUsers.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.email})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold block mb-1.5">Stage</label>
                  <select
                    value={oppForm.stage}
                    onChange={(e) => setOppForm({ ...oppForm, stage: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                  >
                    {['LEAD', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1.5">Expected Value (₹)</label>
                  <Input
                    type="number"
                    min="0"
                    value={oppForm.expectedValue}
                    onChange={(e) => setOppForm({ ...oppForm, expectedValue: e.target.value })}
                    placeholder="50000"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1.5">Follow-Up Date</label>
                  <Input
                    type="date"
                    value={oppForm.followUpDate}
                    onChange={(e) => setOppForm({ ...oppForm, followUpDate: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold block mb-1.5">Next Action / Notes</label>
                <Input
                  value={oppForm.nextAction}
                  onChange={(e) => setOppForm({ ...oppForm, nextAction: e.target.value })}
                  placeholder="Call buyer for final PO confirmation"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-border bg-muted/20 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowOppModal(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingOpp}>
                {savingOpp ? 'Saving...' : 'Create Opportunity'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Convert Opportunity to Order Modal */}
      {convertOppTarget && (() => {
        const productById = new Map(productsList.map((p) => [String(p._id), p]));
        const estimatedTotal = convertItems.reduce((sum, row) => {
          const prod = productById.get(String(row.productId));
          const price = Number(prod?.sellingPrice || prod?.price || 0);
          return sum + price * Number(row.quantity || 0);
        }, 0);
        const hasShortfall = convertItems.some((row) => {
          if (!row.productId) return false;
          const prod = productById.get(String(row.productId));
          const avail = Math.max(0, Number(prod?.stockQuantity || 0) - Number(prod?.reservedQuantity || 0));
          return Number(row.quantity || 0) > avail;
        });

        return (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-border bg-gradient-to-r from-blue-600/10 via-card to-emerald-600/5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <ShoppingCart className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    Convert &ldquo;{convertOppTarget.name}&rdquo; to Order
                  </h3>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    Dealer: <strong className="text-foreground">{convertOppTarget.accountName || 'Direct'}</strong> · Live atomic stock check &amp; reservation
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConvertOppTarget(null)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition shrink-0"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Line Items Body */}
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
                <span>Order Line Items</span>
                <span>Live Stock &amp; Quantity</span>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto overflow-x-hidden pr-1">
                {convertItems.map((row, idx) => {
                  const selectedProd = productById.get(String(row.productId));
                  const avail = selectedProd
                    ? Math.max(0, Number(selectedProd.stockQuantity || 0) - Number(selectedProd.reservedQuantity || 0))
                    : null;
                  const rowInsufficient = avail !== null && Number(row.quantity || 0) > avail;
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 p-2.5 rounded-xl border border-border bg-muted/20"
                    >
                      <div className="w-7 h-7 rounded-lg bg-background border border-border flex items-center justify-center text-muted-foreground shrink-0">
                        <Package className="h-3.5 w-3.5" />
                      </div>
                      <select
                        value={row.productId}
                        onChange={(e) => {
                          const next = [...convertItems];
                          next[idx].productId = e.target.value;
                          setConvertItems(next);
                        }}
                        className="flex-1 min-w-0 h-9 px-3 text-xs rounded-lg border border-input bg-background truncate"
                      >
                        <option value="">Select product / SKU...</option>
                        {productsList.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({p.sku}) — Avail: {Math.max(0, (p.stockQuantity || 0) - (p.reservedQuantity || 0))}
                          </option>
                        ))}
                      </select>
                      {avail !== null && (
                        <Badge
                          variant={rowInsufficient ? 'warning' : 'success'}
                          className="text-[10px] whitespace-nowrap shrink-0"
                        >
                          {avail} avail
                        </Badge>
                      )}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-muted-foreground">Qty</span>
                        <input
                          type="number"
                          min={1}
                          value={row.quantity}
                          onChange={(e) => {
                            const next = [...convertItems];
                            next[idx].quantity = Math.max(1, Number(e.target.value || 1));
                            setConvertItems(next);
                          }}
                          className="w-20 h-9 px-2.5 text-xs font-semibold rounded-lg border border-input bg-background text-center"
                        />
                      </div>
                      {convertItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setConvertItems(convertItems.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 transition shrink-0"
                          title="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setConvertItems([...convertItems, { productId: '', quantity: 1 }])}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Another Product
              </button>

              {/* Allocation & Total Summary Strip */}
              <div className="p-3.5 rounded-xl border border-border bg-muted/30 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Allocation Check:</span>
                  <Badge variant={hasShortfall ? 'warning' : 'success'}>
                    {hasShortfall ? 'Partial / Restock Alert' : 'Ready to Reserve Full Stock'}
                  </Badge>
                </div>
                <div>
                  <span className="text-muted-foreground mr-1.5">Estimated Order Value:</span>
                  <strong className="text-sm text-foreground">{formatINR(estimatedTotal)}</strong>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-border bg-muted/20 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConvertOppTarget(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleConvertOpportunityToOrder} className="gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm &amp; Reserve Stock
              </Button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Manual Link Dealer Modal */}
      {linkModalDealer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Link2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Manually Link Dealer Account</h3>
                  <p className="text-[11px] text-muted-foreground">Preserves both Tally &amp; Portal IDs</p>
                </div>
              </div>
              <button type="button" onClick={() => setLinkModalDealer(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-xl border border-border bg-muted/20 text-xs space-y-1">
                <p className="font-semibold text-foreground">{linkModalDealer.shopName || linkModalDealer.name}</p>
                <p className="text-muted-foreground font-mono">
                  {linkModalDealer.tallyShopCode || 'No Tally Code'} · {linkModalDealer.phone || 'No phone'}
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1.5">Select Portal Customer Account</label>
                <select
                  value={selectedLinkUserId}
                  onChange={(e) => setSelectedLinkUserId(e.target.value)}
                  className="w-full h-10 px-3 text-xs rounded-lg border border-input bg-background"
                >
                  <option value="">Choose customer user...</option>
                  {customerUsers.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.shopDetails?.shopName || u.name} — {u.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setLinkModalDealer(null)}>Cancel</Button>
                <Button size="sm" onClick={handleManualLinkDealer} className="gap-1.5">
                  <Link2 className="h-3.5 w-3.5" />
                  Link Account
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dealer 360 Profile Drawer/Modal */}
      {(dealer360 || loading360) && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border/90 rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            {loading360 || !dealer360 ? (
              <div className="py-16 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
                <span>Loading unified Client Profile...</span>
              </div>
            ) : (
              <>
                {/* Executive Header Banner */}
                <div className="px-6 py-5 border-b border-border bg-gradient-to-r from-blue-600/15 via-card to-emerald-600/5 flex items-start justify-between gap-4 shrink-0">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600/25 to-indigo-600/20 border border-blue-500/35 flex items-center justify-center text-blue-300 font-bold text-base shrink-0 shadow-sm">
                      {(dealer360.dealer.shopName || dealer360.dealer.name || 'D').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                          {dealer360.dealer.shopName || dealer360.dealer.name}
                        </h3>
                        <Badge variant="info" className="text-[10px]">{dealer360.dealer.tier || 'STANDARD'}</Badge>
                        <Badge
                          variant={
                            dealer360.dealer.linkStatus === 'AUTO_LINKED' || dealer360.dealer.linkStatus === 'MANUAL_LINKED'
                              ? 'success'
                              : 'warning'
                          }
                          className="text-[10px] capitalize"
                        >
                          {String(dealer360.dealer.linkStatus || '').replace(/_/g, ' ').toLowerCase()}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {dealer360.dealer.tallyShopCode && (
                          <span className="inline-flex items-center gap-1 font-mono text-foreground/85 bg-muted/60 px-2 py-0.5 rounded">
                            {dealer360.dealer.tallyShopCode}
                          </span>
                        )}
                        {dealer360.dealer.customerUserId?.email && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {dealer360.dealer.customerUserId.email}
                          </span>
                        )}
                        {dealer360.dealer.phone && (
                          <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {dealer360.dealer.phone}</span>
                        )}
                        {dealer360.dealer.gstin && (
                          <span className="font-mono">GSTIN: {dealer360.dealer.gstin}</span>
                        )}
                        {dealer360.dealer.address && (
                          <span className="inline-flex items-center gap-1 truncate max-w-xs"><MapPin className="h-3 w-3 shrink-0" /> {dealer360.dealer.address}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDealer360(null)}
                    className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition shrink-0"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Modal Sub-Navigation Tabs */}
                <div className="px-6 py-2.5 border-b border-border bg-muted/25 flex items-center gap-1.5 shrink-0 overflow-x-auto">
                  {[
                    { id: 'overview', label: 'Overview & Orders', icon: Building2 },
                    { id: 'conversations', label: 'Salesman Continuity Thread', icon: MessageSquare },
                    { id: 'provenance', label: `Provenance & Audit (${(dealer360.mappingAudit || []).length})`, icon: History },
                  ].map((tab) => {
                    const TabIcon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDealer360Tab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                          dealer360Tab === tab.id
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                        }`}
                      >
                        <TabIcon className="h-3.5 w-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Scrollable Body */}
                <div className="p-6 overflow-y-auto space-y-5 flex-1">
                  {dealer360Tab === 'overview' && (
                    <>
                      {/* KPI row */}
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                        <div className="p-4 rounded-xl border border-border bg-muted/20 flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase font-semibold tracking-wider text-muted-foreground">Total Orders</p>
                            <p className="text-2xl font-bold mt-1">{dealer360.stats.totalOrders}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">Linked history</p>
                          </div>
                          <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                            <ShoppingCart className="h-4 w-4" />
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-border bg-muted/20 flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase font-semibold tracking-wider text-muted-foreground">Active Billing</p>
                            <p className="text-2xl font-bold mt-1">{formatINR(dealer360.stats.activeOrdersTotal)}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">Booked orders total</p>
                          </div>
                          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                            <TrendingUp className="h-4 w-4" />
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase font-semibold tracking-wider text-muted-foreground">Collected</p>
                            <p className="text-2xl font-bold text-emerald-400 mt-1">{formatINR(dealer360.stats.paymentsCollected)}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">Recorded receipts</p>
                          </div>
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="h-4 w-4" />
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-rose-500/25 bg-rose-500/5 flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase font-semibold tracking-wider text-muted-foreground">Tally Due</p>
                            <p className="text-2xl font-bold text-rose-400 mt-1">
                              {formatINR(dealer360.reconciliation?.tallyAuthoritativeOutstanding ?? dealer360.stats.liveOutstanding)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">Authoritative ledger</p>
                          </div>
                          <div className="w-8 h-8 rounded-lg bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
                            <Receipt className="h-4 w-4" />
                          </div>
                        </div>
                      </div>

                      {/* Dealer GPS Radius Override (Point 2 Precedence) */}
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-blue-500/25 bg-gradient-to-r from-blue-600/10 via-card to-transparent">
                        <div className="text-xs space-y-0.5 max-w-xl">
                          <p className="font-semibold flex items-center gap-1.5 text-foreground text-sm">
                            <Compass className="h-4 w-4 text-blue-400" />
                            Dealer-Specific GPS Check-In Radius Override
                          </p>
                          <p className="text-muted-foreground">
                            Applies when no Salesman override is set (Salesman &gt; Dealer &gt; Company &gt; 500m). Clamped by mandatory Company max/min cap.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="relative">
                            <input
                              type="number"
                              min="10"
                              max="50000"
                              value={radiusInput}
                              onChange={(e) => setRadiusInput(e.target.value)}
                              placeholder="Inherited"
                              className="w-28 h-9 pl-3 pr-7 text-xs font-semibold rounded-lg border border-input bg-background"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">m</span>
                          </div>
                          <Button size="sm" onClick={handleSaveDealerRadius} className="h-9 px-3.5">
                            Save Radius
                          </Button>
                        </div>
                      </div>

                      {/* Order History */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold flex items-center gap-2">
                            <Package className="h-4 w-4 text-blue-400" />
                            Order History &amp; Allocation Status ({dealer360.orders.length})
                          </h4>
                          <span className="text-[11px] text-muted-foreground">Synced in real time from portal &amp; salesman bookings</span>
                        </div>
                        <div className="border border-border rounded-xl overflow-hidden">
                          <table className="w-full table-fixed text-xs border-collapse">
                            <thead>
                              <tr className="bg-muted/35 border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                                <th className="py-2.5 pl-4 pr-2 w-[22%]">Order #</th>
                                <th className="py-2.5 px-2 w-[16%]">Date</th>
                                <th className="py-2.5 px-2 w-[14%]">Status</th>
                                <th className="py-2.5 px-2 w-[18%]">Allocation</th>
                                <th className="py-2.5 px-2 w-[13%]">Amount</th>
                                <th className="py-2.5 pl-2 pr-4 w-[17%] text-right">Salesman</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {dealer360.orders.map((ord) => {
                                const alloc = ord.allocationStatus || 'FULLY_ALLOCATED';
                                const allocVariant =
                                  alloc === 'FULLY_ALLOCATED'
                                    ? 'success'
                                    : alloc === 'PARTIAL'
                                      ? 'warning'
                                      : 'destructive';
                                const ordDate = new Date(ord.createdAt);
                                const shortOrdDate = Number.isNaN(ordDate.getTime())
                                  ? '—'
                                  : ordDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
                                return (
                                <tr key={ord._id} className="hover:bg-muted/20 transition-colors">
                                  <td className="py-3 pl-4 pr-2 font-mono font-semibold text-foreground truncate" title={ord.orderNumber}>
                                    {ord.orderNumber?.length > 16
                                      ? `ORD-${ord.orderNumber.slice(-6)}`
                                      : ord.orderNumber}
                                  </td>
                                  <td className="py-3 px-2 text-muted-foreground whitespace-nowrap">{shortOrdDate}</td>
                                  <td className="py-3 px-2">
                                    <Badge variant={getStageVariant(ord.status)} className="text-[10px]">{ord.status}</Badge>
                                  </td>
                                  <td className="py-3 px-2">
                                    <Badge variant={allocVariant} className="text-[10px]">
                                      {alloc === 'FULLY_ALLOCATED' ? 'Full Stock' : alloc.replace('_', ' ')}
                                    </Badge>
                                  </td>
                                  <td className="py-3 px-2 font-bold tabular-nums">{formatINR(ord.totalAmount)}</td>
                                  <td className="py-3 pl-2 pr-4 text-right truncate text-muted-foreground">
                                    {ord.salesmanId?.name || 'Portal'}
                                  </td>
                                </tr>
                                );
                              })}
                              {dealer360.orders.length === 0 && (
                                <tr>
                                  <td colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                                    No orders placed yet for this dealer.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}

                  {dealer360Tab === 'conversations' && (
                    <DealerThreadPanel
                      dealerId={dealer360.dealer._id}
                      dealerName={dealer360.dealer.shopName || dealer360.dealer.name}
                    />
                  )}

                  {dealer360Tab === 'provenance' && (
                    <div className="space-y-4">
                      {/* Source Provenance & Tally Financial Authority Banner */}
                      <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 text-xs space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold flex items-center gap-1.5 text-sm">
                            <ShieldCheck className="h-4 w-4 text-emerald-500" />
                            Source Provenance &amp; Financial Authority
                          </span>
                          <Badge variant={dealer360.reconciliation?.financialAuthority === 'TALLY_AUTHORITATIVE' ? 'success' : 'info'}>
                            {dealer360.reconciliation?.financialAuthority || 'SETU_PORTAL'}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-muted-foreground">
                          <div className="p-3 rounded-lg bg-background/70 border border-border/60">
                            <p className="uppercase text-[10px] tracking-wider">Tally Shop ID</p>
                            <p className="text-foreground font-mono font-semibold mt-1 truncate">{dealer360.dealer.tallyShopId || '—'}</p>
                          </div>
                          <div className="p-3 rounded-lg bg-background/70 border border-border/60">
                            <p className="uppercase text-[10px] tracking-wider">Portal User ID</p>
                            <p className="text-foreground font-mono font-semibold mt-1 truncate">{dealer360.dealer.customerUserId?._id || '—'}</p>
                          </div>
                          <div className="p-3 rounded-lg bg-background/70 border border-border/60">
                            <p className="uppercase text-[10px] tracking-wider">Mapping &amp; Confidence</p>
                            <p className="text-foreground font-semibold mt-1">
                              {dealer360.dealer.mappingStatus || 'AUTO_APPROVED'} ({dealer360.dealer.matchConfidence || 'NONE'})
                            </p>
                          </div>
                        </div>
                        {dealer360.reconciliation?.note && (
                          <p className="text-[11px] text-muted-foreground">{dealer360.reconciliation.note}</p>
                        )}
                      </div>

                      {/* Mapping & Provenance Audit History */}
                      <div className="space-y-2.5">
                        <h4 className="text-sm font-bold flex items-center gap-1.5">
                          <History className="h-4 w-4 text-blue-400" />
                          Immutable Mapping &amp; Provenance Audit Trail ({(dealer360.mappingAudit || []).length})
                        </h4>
                        <div className="border border-border rounded-xl p-4 space-y-3 max-h-72 overflow-y-auto text-xs bg-muted/15">
                          {(dealer360.mappingAudit || []).map((log) => (
                            <div key={log._id} className="flex items-start justify-between gap-3 border-b border-border/50 pb-2.5 last:border-0 last:pb-0">
                              <div className="flex items-start gap-2.5">
                                <span className="w-2 h-2 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                                <div className="space-y-0.5">
                                  <span className="font-semibold text-foreground">{log.action}</span>
                                  {log.note && <p className="text-muted-foreground">{log.note}</p>}
                                  <p className="text-[10px] text-muted-foreground">
                                    Source: {log.sourceSystem} {log.performedBy?.name ? `· By ${log.performedBy.name}` : ''}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                                {new Date(log.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                              </span>
                            </div>
                          ))}
                          {(dealer360.mappingAudit || []).length === 0 && (
                            <p className="text-muted-foreground text-center py-4">No mapping audit events recorded yet.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Resolve Dealer Conflict / Merge Duplicate Modal */}
      {conflictModalDealer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl text-xs">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-rose-500/10">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-rose-500" />
                <div>
                  <h3 className="text-sm font-bold">Resolve Dealer Conflict / Merge Duplicate</h3>
                  <p className="text-[11px] text-muted-foreground">{conflictModalDealer.shopName || conflictModalDealer.name}</p>
                </div>
              </div>
              <button type="button" onClick={() => setConflictModalDealer(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-muted-foreground leading-relaxed">
                {conflictModalDealer.conflictDetails?.reason || 'Select the authoritative portal customer or duplicate dealer record to merge while preserving original Tally & portal IDs.'}
              </p>
              <div>
                <label className="font-semibold block mb-1.5">Canonical Portal Customer Account</label>
                <select
                  value={conflictResolution.chosenCustomerUserId}
                  onChange={(e) => setConflictResolution((p) => ({ ...p, chosenCustomerUserId: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                >
                  <option value="">Keep current / none</option>
                  {customerUsers.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.shopDetails?.shopName || u.name} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1.5">Merge Duplicate Dealer Record (Optional)</label>
                <select
                  value={conflictResolution.mergeFromDealerId}
                  onChange={(e) => setConflictResolution((p) => ({ ...p, mergeFromDealerId: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                >
                  <option value="">No duplicate dealer merge</option>
                  {dealers
                    .filter((d) => d._id !== conflictModalDealer._id)
                    .map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.shopName || d.name} ({d.tallyShopCode || d.phone || d._id.slice(-6)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1.5">Resolution Note</label>
                <Input
                  value={conflictResolution.resolutionNote}
                  onChange={(e) => setConflictResolution((p) => ({ ...p, resolutionNote: e.target.value }))}
                  placeholder="Reason for approval / merge decision"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setConflictModalDealer(null)}>Cancel</Button>
                <Button size="sm" onClick={handleResolveConflict}>Resolve &amp; Record Audit</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Dealer (Salesman-Style Onboarding) Modal */}
      {showCreateDealerModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-card border border-border rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl my-6">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center text-primary">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Add New Dealer</h3>
                  <p className="text-xs text-muted-foreground">
                    Register a canonical B2B dealer profile and optional buyer portal login (Dealer role).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateDealerModal(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDealer} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
              {/* Section 1: Business & Shop Profile */}
              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  1. Business &amp; Shop Identity
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold block mb-1">Dealer / Shop Name *</label>
                    <Input
                      required
                      value={dealerForm.shopName}
                      onChange={(e) => setDealerForm((p) => ({ ...p, shopName: e.target.value }))}
                      placeholder="e.g. A1 Collection Vileparle"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Owner / Contact Person</label>
                    <Input
                      value={dealerForm.ownerName}
                      onChange={(e) => setDealerForm((p) => ({ ...p, ownerName: e.target.value }))}
                      placeholder="e.g. Rajesh Mehta"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Phone Number</label>
                    <Input
                      value={dealerForm.phone}
                      onChange={(e) => setDealerForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="e.g. +91 98201 00100"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Business Email</label>
                    <Input
                      type="email"
                      value={dealerForm.email}
                      onChange={(e) => setDealerForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="e.g. orders@a1collection.in"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">GSTIN</label>
                    <Input
                      value={dealerForm.gstin}
                      onChange={(e) => setDealerForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                      placeholder="e.g. 27AABCU9603R1ZM"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Territory / Area</label>
                    <Input
                      value={dealerForm.area}
                      onChange={(e) => setDealerForm((p) => ({ ...p, area: e.target.value }))}
                      placeholder="e.g. Vile Parle East"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">City</label>
                    <Input
                      value={dealerForm.city}
                      onChange={(e) => setDealerForm((p) => ({ ...p, city: e.target.value }))}
                      placeholder="e.g. Mumbai"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Full Address</label>
                    <Input
                      value={dealerForm.address}
                      onChange={(e) => setDealerForm((p) => ({ ...p, address: e.target.value }))}
                      placeholder="Shop address / landmark"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Commercial Terms & Field Assignment */}
              <div className="space-y-3 p-4 rounded-xl border border-border bg-muted/20">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  2. Commercial Terms &amp; Field Territory
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold block mb-1">Dealer Tier</label>
                    <select
                      value={dealerForm.tier}
                      onChange={(e) => setDealerForm((p) => ({ ...p, tier: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                    >
                      <option value="STANDARD">STANDARD</option>
                      <option value="SILVER">SILVER</option>
                      <option value="GOLD">GOLD</option>
                      <option value="PLATINUM">PLATINUM</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Credit Limit (₹)</label>
                    <Input
                      type="number"
                      min={0}
                      value={dealerForm.creditLimit}
                      onChange={(e) => setDealerForm((p) => ({ ...p, creditLimit: e.target.value }))}
                      placeholder="500000"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">GPS Radius (m)</label>
                    <Input
                      type="number"
                      min={50}
                      max={10000}
                      value={dealerForm.checkInRadiusMeters}
                      onChange={(e) => setDealerForm((p) => ({ ...p, checkInRadiusMeters: e.target.value }))}
                      placeholder="Company default"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block mb-1">Assigned Salesman</label>
                    <select
                      value={dealerForm.assignedSalesmanId}
                      onChange={(e) => setDealerForm((p) => ({ ...p, assignedSalesmanId: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                    >
                      <option value="">Unassigned</option>
                      {salesmenUsers.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 3: Dealer Portal Login Credentials */}
              <div className="space-y-3 p-4 rounded-xl border border-primary/25 bg-primary/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                      3. Dealer Portal Account Access
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Issue dedicated buyer portal credentials assigned the Dealer role.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none font-semibold">
                    <input
                      type="checkbox"
                      checked={dealerForm.createAccount}
                      onChange={(e) =>
                        setDealerForm((p) => ({
                          ...p,
                          createAccount: e.target.checked,
                          accountEmail: p.accountEmail || p.email,
                        }))
                      }
                      className="h-4 w-4 rounded border-input accent-primary"
                    />
                    Create Portal Login
                  </label>
                </div>

                {dealerForm.createAccount ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="font-semibold block mb-1">Portal Login Email *</label>
                      <Input
                        type="email"
                        required
                        value={dealerForm.accountEmail || dealerForm.email}
                        onChange={(e) => setDealerForm((p) => ({ ...p, accountEmail: e.target.value }))}
                        placeholder="dealer.shop@company.com"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold">Temporary Password *</label>
                        <button
                          type="button"
                          onClick={generateDealerTempPassword}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          <KeyRound className="h-3 w-3" />
                          Generate
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <Input
                            type={showDealerPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={dealerForm.accountPassword}
                            onChange={(e) => setDealerForm((p) => ({ ...p, accountPassword: e.target.value }))}
                            placeholder="Min 6 characters"
                            className="pr-9"
                          />
                          <button
                            type="button"
                            onClick={() => setShowDealerPassword((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            title={showDealerPassword ? 'Hide password' : 'Show password'}
                          >
                            {showDealerPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                        {dealerForm.accountPassword && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(dealerForm.accountPassword);
                              toast.success('Password copied');
                            }}
                            className="h-10 px-2.5 rounded-lg border border-input bg-background hover:bg-muted text-muted-foreground"
                            title="Copy password"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="font-semibold block mb-1">Link Existing Buyer User (Optional)</label>
                    <select
                      value={dealerForm.customerUserId}
                      onChange={(e) => setDealerForm((p) => ({ ...p, customerUserId: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                    >
                      <option value="">None — Create Dealer Shop Profile Only</option>
                      {customerUsers.map((u) => (
                        <option key={u._id} value={u._id}>
                          {u.shopDetails?.shopName || u.name} ({u.email} · {u.role || 'customer'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateDealerModal(false)}
                  disabled={savingDealer}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingDealer} className="gap-1.5">
                  {savingDealer ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {dealerForm.createAccount ? 'Create Dealer & Login Account' : 'Create Dealer Profile'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CRM;
