import { useEffect, useState } from 'react';
import {
  LayoutDashboard, Package, Users, Building2, ShoppingCart, Bot, MapPinned,
  Brain, GraduationCap, Bell, Mail, BarChart3, Settings,
  UsersRound, X, ChevronLeft, ChevronRight, TrendingUp, Zap,
  Store, Activity, Sparkles, LogOut, Truck, ShieldCheck, Cpu, Gauge
} from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/utils/helpers';
import { ROUTES } from '@/utils/constants';
import { useAuth } from '@/context/MongoAuthContext';
import notificationAPI from '@/services/api/notificationAPI';
import financialAPI from '@/services/api/financialAPI';

export const Sidebar = ({ isOpen, onToggle, isCollapsed, onCollapseToggle }) => {
  const { logout, isCustomer, isSeller, user, enabledModules, hasCapability } = useAuth();
  const isFieldAgent = user?.role === 'field_agent';
  const isSalesman = user?.role === 'salesman';
  const isEmployee = user?.role === 'employee';
  const isTeamLead = user?.role === 'team_lead';
  const navigate = useNavigate();
  const location = useLocation();
  const isCustomerRoute = location.pathname.startsWith('/customer-portal');
  const [unread, setUnread] = useState(0);

  // Live unread badge for the customer notification centre (SETU + ARTHA).
  useEffect(() => {
    if (!isCustomer) {
      setUnread(0);
      return undefined;
    }
    let alive = true;
    const load = async () => {
      const [setu, artha] = await Promise.allSettled([
        notificationAPI.unreadCount(),
        financialAPI.unreadCount(),
      ]);
      if (!alive) return;
      const a = setu.status === 'fulfilled' ? Number(setu.value.data?.data?.count || 0) : 0;
      const b = artha.status === 'fulfilled' ? Number(artha.value.data?.data?.count || 0) : 0;
      setUnread(a + b);
    };
    load().catch(() => {});
    const timer = setInterval(load, 45000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [isCustomer]);

  const customerNavItems = [
    { name: 'Shop', icon: ShoppingCart, path: ROUTES.CUSTOMER_PORTAL },
    { name: 'My Orders', icon: Package, path: ROUTES.CUSTOMER_ORDERS },
    { name: 'Account', icon: Users, path: ROUTES.CUSTOMER_ACCOUNT },
    { name: 'Notifications', icon: Bell, path: ROUTES.CUSTOMER_NOTIFICATIONS, badge: unread || undefined },
  ];

  // Role-based navigation
  const navigation = isCustomer
    ? [
      {
        name: 'Customer Portal',
        items: customerNavItems,
      },
    ]
    : isSeller
    ? [
      {
        name: 'Seller Portal',
        items: [
          { name: 'Orders & Invoices', icon: Store, path: `${ROUTES.SELLER_PORTAL}?tab=orders`, tab: 'orders' },
          { name: 'Dealer / Shipping', icon: Truck, path: `${ROUTES.SELLER_PORTAL}?tab=shipping`, tab: 'shipping' },
          { name: 'Notifications', icon: Bell, path: `${ROUTES.SELLER_PORTAL}?tab=notifications`, tab: 'notifications' },
        ],
      },
    ]
    : isFieldAgent
    ? [
      { name: 'Field Agent Portal', icon: MapPinned, path: ROUTES.FIELD_AGENT },
    ]
    : isSalesman
    ? [
      { name: 'Salesman Portal', icon: MapPinned, path: ROUTES.SALESMAN },
    ]
    : isEmployee
    ? [
      {
        name: 'Employee Workspace',
        items: [
          { name: 'My Control Centre', icon: Gauge, path: ROUTES.CONTROL_CENTRE },
          { name: 'Notifications', icon: Bell, path: ROUTES.NOTIFICATIONS },
          { name: 'Settings', icon: Settings, path: ROUTES.SETTINGS },
        ],
      },
    ]
    : isTeamLead
    ? [
      {
        name: 'Team Lead Centre',
        items: [
          { name: 'Team Control Centre', icon: Gauge, path: ROUTES.CONTROL_CENTRE },
          { name: 'CRM Management', icon: Users, path: ROUTES.CRM, moduleKey: 'crm' },
          { name: 'Logistics & Inventory', icon: Package, path: ROUTES.LOGISTICS, moduleKey: 'logistics' },
          { name: 'Notifications', icon: Bell, path: ROUTES.NOTIFICATIONS },
          { name: 'Settings', icon: Settings, path: ROUTES.SETTINGS },
        ],
      },
    ]
    : [
      ...(isCustomerRoute
        ? [{ name: 'Customer Portal', items: customerNavItems }]
        : []),
      {
        name: 'Executive & Command',
        items: [
          { name: 'Overview', icon: LayoutDashboard, path: ROUTES.DASHBOARD },
          { name: 'Control Centre', icon: Gauge, path: ROUTES.CONTROL_CENTRE },
          ...(hasCapability('cxo_suite', 'view')
            ? [{ name: 'CXO & BIQOS Suite', icon: BarChart3, path: ROUTES.CXO_SUITE }]
            : []),
          { name: 'Capabilities Hub', icon: Cpu, path: ROUTES.CAPABILITIES },
        ],
      },
      {
        name: 'CRM & Field Sales',
        items: [
          { name: 'BOS Dashboard', icon: TrendingUp, path: ROUTES.BOS, moduleKey: 'bos' },
          { name: 'CRM Management', icon: Users, path: ROUTES.CRM, moduleKey: 'crm' },
          { name: 'Salesman Tracking', icon: MapPinned, path: ROUTES.SALESMAN_TRACKING, moduleKey: 'sales' },
          { name: 'Tally Receivables', icon: Zap, path: ROUTES.BRIGHT_CONNECTION, moduleKey: 'artha' },
        ],
      },
      {
        name: 'Inventory & Logistics',
        items: [
          { name: 'Logistics & Inventory', icon: Package, path: ROUTES.LOGISTICS, moduleKey: 'logistics' },
          { name: 'Product Catalog', icon: ShoppingCart, path: ROUTES.PRODUCTS },
          { name: 'Supplier Management', icon: Building2, path: ROUTES.SUPPLIERS },
          { name: 'Supplier Showcase', icon: Store, path: '/showcase' },
          {
            name: 'Sellers & Dispatch',
            icon: Truck,
            path: ROUTES.SELLER_PORTAL,
            moduleKey: 'logistics',
          },
        ],
      },
      {
        name: 'BHIV Suite',
        items: [
          { name: 'AI Artha', icon: Sparkles, path: ROUTES.AI_ARTHA, moduleKey: 'artha' },
          { name: 'Infiverse Monitoring', icon: Cpu, path: ROUTES.INFIVERSE, moduleKey: 'niyantran' },
          { name: 'Sampada Dashboard', icon: Activity, path: ROUTES.SAMPADA, moduleKey: 'sampada' },
        ],
      },
      {
        name: 'AI & Automation',
        items: [
          { name: 'AI Agents', icon: Bot, path: ROUTES.AGENTS, moduleKey: 'ai_agents' },
          { name: 'AI Decisions', icon: Brain, path: ROUTES.DECISIONS },
          { name: 'EMS Automation', icon: Mail, path: ROUTES.EMAILS },
          { name: 'RL Learning', icon: GraduationCap, path: ROUTES.LEARNING },
        ],
      },
      {
        name: 'Analytics & Reports',
        items: [
          { name: 'Analytics', icon: BarChart3, path: ROUTES.REPORTS },
        ],
      },
      {
        name: 'Governance & System',
        items: [
          ...(user?.role === 'super_admin'
            ? [{ name: 'Companies', icon: Building2, path: ROUTES.COMPANIES }]
            : []),
          ...(['super_admin', 'tenant_owner', 'cxo', 'admin'].includes(user?.role)
            ? [{ name: 'Org & RBAC', icon: ShieldCheck, path: ROUTES.ORG_GOVERNANCE }]
            : []),
          { name: 'User Management', icon: UsersRound, path: ROUTES.USERS },
          { name: 'Notifications', icon: Bell, path: ROUTES.NOTIFICATIONS },
          { name: 'Settings', icon: Settings, path: ROUTES.SETTINGS },
        ],
      },
    ];

  const filteredNavigation = navigation
    .map((section) => {
      if (!section.items) return section;
      const visibleItems = section.items.filter(
        (item) => !enabledModules || !item.moduleKey || enabledModules[item.moduleKey] !== false
      );
      return { ...section, items: visibleItems };
    })
    .filter((section) => !section.items || section.items.length > 0);

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/auth/login');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden animate-fade-in"
          onClick={onToggle}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-50 h-screen bg-white dark:bg-[#0f172a] text-slate-700 dark:text-slate-300 border-r border-slate-200/80 dark:border-slate-800/90 shadow-sm dark:shadow-lg transition-all duration-300 flex flex-col select-none',
          isCollapsed ? 'w-16' : 'w-64',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Floating Desktop Collapse Toggle on Edge */}
        <button
          onClick={onCollapseToggle}
          className="hidden lg:flex items-center justify-center w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:text-blue-600 dark:hover:text-white hover:border-blue-500/40 shadow-sm transition-all absolute -right-3 top-4 z-50"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>

        {/* Logo Header */}
        <div
          className={cn(
            'h-14 shrink-0 flex items-center border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#090d16]',
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          {!isCollapsed ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 shrink-0 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm tracking-wide shadow-sm shadow-blue-500/25">
                S
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white uppercase leading-none">
                    SETU
                  </h1>
                  <span className="text-[10px] bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold px-1.5 py-0.5 rounded border border-blue-200 dark:border-blue-500/30 leading-none">
                    CRM
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                  Enterprise Suite
                </p>
              </div>
            </div>
          ) : (
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm shadow-blue-500/25">
              S
            </div>
          )}

          {/* Mobile close button */}
          <button
            onClick={onToggle}
            className="lg:hidden flex items-center justify-center w-7 h-7 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 min-h-0 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 scrollbar-track-transparent px-2.5 py-3 space-y-4">
          {filteredNavigation.map((section, idx) => (
            <div key={idx}>
              {section.items ? (
                // Section with items
                <div>
                  {!isCollapsed && (
                    <h3 className="px-3 mb-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      {section.name}
                    </h3>
                  )}
                  {isCollapsed && (
                    <div className="w-6 mx-auto h-px bg-slate-200 dark:bg-slate-800 my-2" />
                  )}
                  <div className="space-y-1">
                    {section.items.map((item) => (
                      <NavItem
                        key={item.path}
                        item={item}
                        isCollapsed={isCollapsed}
                        onClick={onToggle}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                // Single item
                <NavItem
                  item={section}
                  isCollapsed={isCollapsed}
                  onClick={onToggle}
                />
              )}
            </div>
          ))}
        </nav>

        {/* Sign Out button */}
        <div className="shrink-0 border-t border-slate-200/80 dark:border-slate-800/80 p-2.5 bg-slate-50/80 dark:bg-[#090d16]/80">
          <button
            className={cn(
              'flex items-center justify-center text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-slate-200 dark:border-slate-800 hover:border-rose-200 dark:hover:border-rose-500/30 rounded-lg text-xs font-medium transition-all',
              isCollapsed ? 'w-10 h-9 mx-auto px-0' : 'w-full py-2 px-3'
            )}
            onClick={handleLogout}
            title={isCollapsed ? 'Sign Out' : undefined}
          >
            <LogOut className={cn('h-4 w-4 shrink-0', !isCollapsed && 'mr-2')} />
            {!isCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>
    </>
  );
};

const NavItem = ({ item, isCollapsed, onClick }) => {
  const Icon = item.icon;
  const location = useLocation();
  const isExternal = Boolean(item.external) || /^https?:\/\//.test(item.path);
  const openInPopup = Boolean(item.openInPopup);

  const isTabMatch = item.tab
    ? location.pathname === ROUTES.SELLER_PORTAL &&
      ((new URLSearchParams(location.search).get('tab') || 'orders') === item.tab)
    : null;

  const handleItemClick = () => {
    // Close mobile sidebar when clicking a link
    if (window.innerWidth < 1024) {
      onClick?.();
    }
  };

  const handleExternalClick = (event) => {
    handleItemClick();

    if (!openInPopup) {
      return;
    }

    event.preventDefault();

    const popupWidth = 1200;
    const popupHeight = 760;
    const left = Math.max(Math.floor((window.screen.width - popupWidth) / 2), 0);
    const top = Math.max(Math.floor((window.screen.height - popupHeight) / 2), 0);
    const popupFeatures = [
      'popup=yes',
      `width=${popupWidth}`,
      `height=${popupHeight}`,
      `left=${left}`,
      `top=${top}`,
      'resizable=yes',
      'scrollbars=yes',
    ].join(',');

    const popup = window.open(item.path, 'infiverseDashboardWindow', popupFeatures);

    if (popup) {
      popup.focus();
      return;
    }

    // Fallback when popups are blocked by browser settings.
    window.open(item.path, '_blank', 'noopener,noreferrer');
  };

  if (isExternal) {
    return (
      <a
        href={item.path}
        onClick={handleExternalClick}
        className={cn(
          'flex items-center rounded-lg transition-colors text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 group relative text-xs font-medium',
          isCollapsed ? 'w-10 h-10 mx-auto justify-center p-0' : 'gap-3 px-3 py-2'
        )}
        title={isCollapsed ? item.name : undefined}
      >
        <Icon className="h-4 w-4 flex-shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-200 transition-colors" />
        {!isCollapsed && (
          <span className="whitespace-nowrap overflow-hidden text-ellipsis">
            {item.name}
          </span>
        )}

        {/* Tooltip for collapsed state */}
        {isCollapsed && (
          <div className="absolute left-full ml-2 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white text-xs rounded-md shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-50">
            {item.name}
          </div>
        )}
      </a>
    );
  }

  return (
    <NavLink
      to={item.path}
      end={item.path === ROUTES.CUSTOMER_PORTAL || item.path === ROUTES.DASHBOARD}
      onClick={handleItemClick}
      className={({ isActive }) => {
        const active = isTabMatch !== null ? isTabMatch : isActive;
        return cn(
          'flex items-center rounded-lg transition-all duration-150 group relative text-xs font-medium',
          active
            ? 'bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-transparent dark:bg-gradient-to-r dark:from-blue-600/20 dark:to-blue-500/5 dark:text-blue-400 dark:border-blue-500/30 font-semibold shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/60 border border-transparent',
          isCollapsed ? 'w-10 h-10 mx-auto justify-center p-0' : 'gap-3 px-3 py-2'
        );
      }}
      title={isCollapsed ? item.name : undefined}
    >
      {({ isActive }) => {
        const active = isTabMatch !== null ? isTabMatch : isActive;
        return (
        <>
          <Icon className={cn(
            'h-4 w-4 flex-shrink-0 transition-colors',
            active
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100'
          )} />
          {!isCollapsed && (
            <span className="whitespace-nowrap overflow-hidden text-ellipsis">
              {item.name}
            </span>
          )}

          {item.badge && (
            <span
              className={cn(
                'ml-auto min-w-[1.25rem] px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center h-5',
                isCollapsed && 'absolute top-1 right-1 ml-0 min-w-0 h-4 w-4 px-0'
              )}
            >
              {isCollapsed ? '' : item.badge}
            </span>
          )}

          {/* Tooltip for collapsed state */}
          {isCollapsed && (
            <div className="absolute left-full ml-2 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white text-xs rounded-md shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-50">
              {item.name}
            </div>
          )}
        </>
        );
      }}
    </NavLink>
  );
};

export default Sidebar;



