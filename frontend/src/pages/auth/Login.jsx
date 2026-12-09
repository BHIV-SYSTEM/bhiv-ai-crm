import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  Loader2,
  Truck,
  LogIn,
} from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import Button from '../../components/common/ui/Button';
import Input from '../../components/common/forms/Input';
import SocialLogin from '../../components/auth/SocialLogin';
import Alert from '../../components/common/ui/Alert';
import { useAuth } from '../../context/MongoAuthContext';

const Login = () => {
  const navigate = useNavigate();
  const { login, loginWithOAuth } = useAuth();
  const [searchParams] = useSearchParams();
  const sellerMode = searchParams.get('portal') === 'seller';

  const rememberedEmail =
    typeof window !== 'undefined'
      ? localStorage.getItem('setu_remembered_email') || ''
      : '';

  const [formData, setFormData] = useState({
    email: rememberedEmail,
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(rememberedEmail));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Crisp 1.4s splash screen before sign-in form (with instant Continue skip)
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    if (!showSplash) return;
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 1450);
    return () => clearTimeout(timer);
  }, [showSplash]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const result = await login(formData.email, formData.password, rememberMe);
      const role = result?.user?.role;
      if (role === 'super_admin') navigate('/companies');
      else if (role === 'customer') navigate('/customer-portal');
      else if (role === 'seller') navigate('/seller-portal');
      else if (role === 'field_agent') navigate('/field-agent');
      else if (role === 'salesman') navigate('/salesman');
      else navigate('/');
    } catch (err) {
      if (err.message?.includes('Email not confirmed')) {
        setError(
          'Please verify your email address. Check your inbox for the confirmation link.'
        );
      } else if (err.message?.includes('Invalid login credentials')) {
        setError('Invalid email or password. Please try again.');
      } else {
        setError(err.message || 'An error occurred during login. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      await loginWithOAuth('google');
    } catch {
      setError('Google login failed. Please try again.');
    }
  };

  const handleGitHubLogin = async () => {
    try {
      await loginWithOAuth('github');
    } catch {
      setError('GitHub login failed. Please try again.');
    }
  };

  if (showSplash) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-4 relative overflow-hidden">
        <div className="absolute -top-40 -left-40 w-[450px] h-[450px] rounded-full bg-blue-500/15 blur-[120px]" />
        <div className="absolute -bottom-40 -right-40 w-[450px] h-[450px] rounded-full bg-emerald-500/15 blur-[120px]" />

        <div className="max-w-sm w-full text-center space-y-6 relative z-10 animate-fade-in">
          <div className="relative inline-flex items-center justify-center mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 via-blue-500 to-emerald-500 shadow-xl shadow-blue-500/30 flex items-center justify-center text-white font-heading font-extrabold text-2xl">
              S
            </div>
            <span className="absolute -inset-2 rounded-3xl border-2 border-dashed border-blue-500/40 animate-spin" style={{ animationDuration: '6s' }} />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-3xl font-heading font-extrabold tracking-tight">SETU</h1>
            <p className="text-sm text-muted-foreground">
              Preparing your intelligent logistics workspace&hellip;
            </p>
          </div>

          {/* Animated Driving Truck Progress Loader */}
          <div className="w-64 mx-auto pt-6 space-y-2">
            <div className="relative h-2 rounded-full bg-muted overflow-visible">
              {/* Road Fill */}
              <div className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500 animate-road-fill shadow-[0_0_12px_rgba(37,99,235,0.55)]" />

              {/* Moving Truck */}
              <div className="absolute -top-7 animate-truck-drive flex items-center gap-0.5 text-blue-500 dark:text-emerald-400 drop-shadow">
                <span className="w-2 h-0.5 rounded-full bg-blue-400/70" />
                <span className="w-1 h-0.5 rounded-full bg-emerald-400/70" />
                <Truck className="w-6 h-6" />
              </div>
            </div>
            <p className="text-[11px] font-mono text-muted-foreground">
              Syncing dashboards &amp; modules...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthLayout
      title={sellerMode ? 'Seller Portal' : 'Welcome Back!'}
      subtitle={
        sellerMode
          ? 'Sign in to view orders and manage parcel dispatches'
          : 'Sign in to access your CRM, inventory, or field sales workspace'
      }
    >
      <div className="space-y-6">
        <div className="text-center lg:text-left">
          <h2 className="text-2xl font-heading font-bold tracking-tight">
            {sellerMode ? 'Sign in to Seller Portal' : 'Sign in to your account'}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Enter your assigned credentials to continue
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <span>{error}</span>
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="you@company.com"
                value={formData.email}
                onChange={handleChange}
                className="pl-10 h-11"
                required
                autoComplete="email"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none z-10" />
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                value={formData.password}
                onChange={handleChange}
                className="pl-10 pr-10 h-11"
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <label
              htmlFor="remember-me"
              className="inline-flex items-center gap-2 cursor-pointer select-none"
            >
              <input
                id="remember-me"
                name="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRememberMe(checked);
                  if (!checked) {
                    localStorage.removeItem('setu_remembered_email');
                  }
                }}
                className="h-4 w-4 rounded border-border accent-blue-600 cursor-pointer"
              />
              <span className="text-xs font-medium text-muted-foreground">Remember me</span>
            </label>

            <Link
              to="/auth/forgot-password"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <Button
            type="submit"
            className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md shadow-blue-600/25"
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                <LogIn className="mr-2 h-4 w-4" />
                Sign In
              </>
            )}
          </Button>
        </form>

        <SocialLogin onGoogleLogin={handleGoogleLogin} onGitHubLogin={handleGitHubLogin} />

        {sellerMode ? (
          <div className="text-center space-y-2">
            <p className="text-xs text-muted-foreground">
              Sellers are provisioned by their SETU administrator.
            </p>
            <Link
              to="/auth/login"
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold"
            >
              Staff, Salesman, or Customer? Sign in here
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <Link
              to="/auth/login?portal=seller"
              className="flex items-center justify-center gap-2 w-full rounded-xl border border-border bg-muted/40 hover:bg-muted px-4 py-2.5 text-xs font-semibold text-foreground transition-colors"
            >
              <Truck className="h-4 w-4 text-blue-500" />
              <span>Delivery partner? Sign in to Seller Portal</span>
            </Link>
          </div>
        )}
      </div>
    </AuthLayout>
  );
};

export default Login;
