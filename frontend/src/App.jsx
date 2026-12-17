import { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import AppToaster from './components/common/ui/AppToaster';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/ProtectedRoute';
// MongoDB Backend Auth
import { AuthProvider, useAuth } from './context/MongoAuthContext';
import { ROUTES } from './utils/constants';
import Login from './pages/auth/Login';
import LandingPage from './pages/LandingPage';

// Lazy-loaded pages for fast initial load & route-level code splitting
const Dashboard = lazy(() => import('./pages/Dashboard'));
const UnifiedDashboard = lazy(() => import('./pages/UnifiedDashboard'));
const Logistics = lazy(() => import('./pages/Logistics'));
const CRM = lazy(() => import('./pages/CRM'));
const Infiverse = lazy(() => import('./pages/InfiverseEmbedded'));
const Sampada = lazy(() => import('./pages/SampadaEmbedded'));
const AIArtha = lazy(() => import('./pages/AIArthaEmbedded'));
const Inventory = lazy(() => import('./pages/Inventory'));
const AIQuery = lazy(() => import('./pages/AIQuery'));
const Suppliers = lazy(() => import('./pages/Suppliers'));
const Products = lazy(() => import('./pages/Products'));
const Agents = lazy(() => import('./pages/Agents'));
const Workflows = lazy(() => import('./pages/Workflows'));
const Decisions = lazy(() => import('./pages/Decisions'));
const Learning = lazy(() => import('./pages/Learning'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Emails = lazy(() => import('./pages/Emails'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Users = lazy(() => import('./pages/Users'));
const Companies = lazy(() => import('./pages/Companies'));
const SupplierShowcase = lazy(() => import('./pages/SupplierShowcase'));
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard'));
const CustomerOrders = lazy(() => import('./pages/customer/CustomerOrders'));
const CustomerAccount = lazy(() => import('./pages/customer/CustomerAccount'));
const BrightConnectionDemo = lazy(() => import('./pages/BrightConnectionDemo'));
const CustomerNotifications = lazy(() => import('./pages/customer/notifications/CustomerNotifications'));
const PayNow = lazy(() => import('./pages/customer/PayNow'));
const ShippingPortal = lazy(() => import('./pages/ShippingPortal'));
const SellerShell = lazy(() => import('./components/layout/SellerShell'));
const FieldProofReviews = lazy(() => import('./pages/FieldProofReviews'));
const FieldAgent = lazy(() => import('./pages/FieldAgent'));
const SalesmanPortal = lazy(() => import('./pages/SalesmanPortal'));
const SalesmanTracking = lazy(() => import('./pages/SalesmanTracking'));
const BOSDashboard = lazy(() => import('./pages/BOSDashboard'));
const OrgGovernance = lazy(() => import('./pages/OrgGovernance'));
const ControlCentre = lazy(() => import('./pages/ControlCentre'));
const CapabilitiesHub = lazy(() => import('./pages/CapabilitiesHub'));
const CXOSuite = lazy(() => import('./pages/CXOSuite'));

// Auth Pages (non-login flows lazy-loaded)
const Signup = lazy(() => import('./pages/auth/Signup'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'));
const VerifyEmail = lazy(() => import('./pages/auth/VerifyEmail'));
const OAuthCallback = lazy(() => import('./pages/auth/OAuthCallback'));

const PageLoader = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 p-8 animate-fade-in">
    <div className="h-8 w-8 rounded-full border-2 border-blue-600/20 border-t-blue-600 animate-spin" />
    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Loading workspace...</p>
  </div>
);

/**
 * Root entry point: unauthenticated visitors see the Landing Page BEFORE login
 * or splash screen; authenticated users enter their role-scoped workspace.
 */
const RootEntry = () => {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!isAuthenticated) return <LandingPage />;
  return (
    <ProtectedRoute>
      <Layout />
    </ProtectedRoute>
  );
};

function App() {
  return (
    <Router
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* Public Landing Page */}
          <Route path="/welcome" element={<LandingPage />} />

          {/* Auth Routes */}
          <Route path="/auth/login" element={<Login />} />
          <Route path="/auth/signup" element={<Signup />} />
          <Route path="/auth/forgot-password" element={<ForgotPassword />} />
          <Route path="/auth/reset-password" element={<ResetPassword />} />
          <Route path="/auth/verify-email" element={<VerifyEmail />} />
          <Route path="/auth/callback" element={<OAuthCallback />} />

          {/* Root Entry: Landing Page when signed out, Protected Dashboard when signed in */}
          <Route path="/" element={<RootEntry />}>
            <Route index element={<Dashboard />} />
            <Route path={ROUTES.UNIFIED} element={<UnifiedDashboard />} />
            <Route path={ROUTES.LOGISTICS} element={<Logistics />} />
            <Route path={ROUTES.INVENTORY} element={<Inventory />} />
            <Route path={ROUTES.AI_QUERY} element={<AIQuery />} />
            <Route path={ROUTES.CRM} element={<CRM />} />
            <Route path={ROUTES.INFIVERSE} element={<Infiverse />} />
            <Route path={ROUTES.SAMPADA} element={<Sampada />} />
            <Route path={ROUTES.AI_ARTHA} element={<AIArtha />} />
            <Route path={ROUTES.SUPPLIERS} element={<Suppliers />} />
            <Route path={ROUTES.PRODUCTS} element={<Products />} />
            <Route path={ROUTES.AGENTS} element={<Agents />} />
            <Route path={ROUTES.WORKFLOWS} element={<Workflows />} />
            <Route path={ROUTES.DECISIONS} element={<Decisions />} />
            <Route path={ROUTES.LEARNING} element={<Learning />} />
            <Route path={ROUTES.NOTIFICATIONS} element={<Notifications />} />
            <Route path={ROUTES.EMAILS} element={<Emails />} />
            <Route path={ROUTES.REPORTS} element={<Reports />} />
            <Route path="/analytics" element={<Reports />} />
            <Route path={ROUTES.SETTINGS} element={<Settings />} />
            <Route path={ROUTES.USERS} element={<Users />} />
            <Route path={ROUTES.COMPANIES} element={<Companies />} />
            <Route path={ROUTES.SHOWCASE} element={<SupplierShowcase />} />
            <Route path={ROUTES.BRIGHT_CONNECTION} element={<BrightConnectionDemo />} />
            <Route path={ROUTES.FIELD_REVIEWS} element={<FieldProofReviews />} />
            <Route path={ROUTES.FIELD_AGENT} element={<FieldAgent />} />
            <Route path={ROUTES.SALESMAN} element={<SalesmanPortal />} />
            <Route path={ROUTES.SALESMAN_TRACKING} element={<SalesmanTracking />} />
            <Route path={ROUTES.BOS} element={<BOSDashboard />} />
            <Route path={ROUTES.ORG_GOVERNANCE} element={<OrgGovernance />} />
            <Route path={ROUTES.CONTROL_CENTRE} element={<ControlCentre />} />
            <Route path={ROUTES.CAPABILITIES} element={<CapabilitiesHub />} />
            <Route path={ROUTES.CXO_SUITE} element={<CXOSuite />} />
            <Route path="/customer-portal" element={<CustomerDashboard />} />
            <Route path="/customer-portal/orders" element={<CustomerOrders />} />
            <Route path="/customer-portal/account" element={<CustomerAccount />} />
            <Route path="/customer-portal/notifications" element={<CustomerNotifications />} />
            <Route path="/customer-portal/pay/:orderId" element={<PayNow />} />
          </Route>

          {/* Seller Portal — its own portal & shell (not part of the SETU admin
              layout). Sellers land here after login and never see SETU products. */}
          <Route
            path={ROUTES.SELLER_PORTAL}
            element={
              <ProtectedRoute>
                <SellerShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<ShippingPortal />} />
          </Route>

          {/* Legacy tab URL from earlier builds */}
          <Route
            path={ROUTES.SHIPPING_PORTAL}
            element={<Navigate to={ROUTES.SELLER_PORTAL} replace />}
          />

          {/* Catch all - redirect to dashboard in dev mode */}
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <AppToaster />
      </AuthProvider>
    </Router>
  );
}

export default App;


