import { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { authService } from '@/services/auth/mongoAuthService';
import orgAPI from '@/services/api/orgAPI';
import toast from 'react-hot-toast';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [permissions, setPermissions] = useState(null);

  const refreshPermissions = useCallback(async () => {
    try {
      const res = await orgAPI.getMyPermissions();
      if (res?.data?.data) {
        setPermissions(res.data.data);
        return res.data.data;
      }
    } catch {
      // Permissions endpoint is optional during anonymous or bootstrap state
    }
    return null;
  }, []);

  useEffect(() => {
    // Safety timeout
    const safetyTimeout = setTimeout(() => {
      console.warn('Auth initialization timeout - forcing loading to false');
      setLoading(false);
    }, 5000);

    // Initialize auth from stored token
    const initializeAuth = async () => {
      try {
        const { data } = await authService.getSession();
        
        if (data?.session) {
          setSession(data.session);
          setUser(data.session.user);
          setProfile(data.session.user);
          refreshPermissions();
        }
      } catch (error) {
        console.error('Error initializing auth:', error);
      } finally {
        clearTimeout(safetyTimeout);
        setLoading(false);
      }
    };

    initializeAuth();

    return () => {
      clearTimeout(safetyTimeout);
    };
  }, [refreshPermissions]);

  const login = async (email, password, rememberMe = true) => {
    setLoading(true);
    try {
      const result = await authService.signIn({ email, password, rememberMe });
      
      if (result?.user && result?.session) {
        setUser(result.user);
        setSession(result.session);
        setProfile(result.user);
        refreshPermissions();
        
        toast.success(`Welcome back, ${result.user.name}!`);
        return result;
      }
      
      throw new Error('Login failed');
    } catch (error) {
      toast.error(error.message || 'Login failed');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const register = async ({ email, password, name, firstName, lastName }) => {
    setLoading(true);
    try {
      const result = await authService.signUp({
        email,
        password,
        name: name || `${firstName} ${lastName}`,
        firstName,
        lastName
      });
      
      if (result?.user && result?.session) {
        setUser(result.user);
        setSession(result.session);
        setProfile(result.user);
        
        toast.success('Account created successfully!');
        return result;
      }
      
      throw new Error('Registration failed');
    } catch (error) {
      toast.error(error.message || 'Registration failed');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Keep API compatibility with existing auth pages/components
  // (Some pages call this `signup`, others call it `register`.)
  const signup = async ({ email, password, name, firstName, lastName, companyName }) => {
    return register({ email, password, name, firstName, lastName, companyName });
  };

  const loginWithOAuth = async (provider) => {
    setLoading(true);
    try {
      const result = await authService.signInWithOAuth(provider);
      return result;
    } catch (error) {
      toast.error(error.message || 'OAuth login failed');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (email) => {
    setLoading(true);
    try {
      const result = await authService.resetPasswordForEmail(email);
      toast.success('Password reset email sent');
      return result;
    } catch (error) {
      toast.error(error.message || 'Password reset failed');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const updatePassword = async (password) => {
    setLoading(true);
    try {
      const result = await authService.updatePassword(password);
      toast.success('Password updated');
      return result;
    } catch (error) {
      toast.error(error.message || 'Password update failed');
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await authService.signOut();
      localStorage.removeItem('setu_active_tenant');
      setUser(null);
      setSession(null);
      setProfile(null);
      setPermissions(null);
      toast.success('Logged out successfully');
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setLoading(false);
    }
  };

  const refreshProfile = async () => {
    try {
      const userProfile = await authService.getUserProfile(user?.id);
      if (userProfile) {
        setProfile(userProfile);
        setUser(userProfile);
      }
    } catch (error) {
      console.error('Failed to refresh profile:', error);
    }
  };

  const updateProfile = async () => {
    try {
      // This would need an update endpoint in the backend
      toast.info('Profile update not yet implemented');
    } catch (error) {
      toast.error('Failed to update profile');
      throw error;
    }
  };

  const hasCapability = useCallback(
    (capability, action = 'view') => {
      if (user?.role === 'super_admin') return true;
      const list = permissions?.effectivePermissions?.[capability];
      return Array.isArray(list) && list.includes(action);
    },
    [permissions, user?.role]
  );

  const value = {
    user,
    session,
    profile,
    permissions,
    enabledModules: permissions?.enabledModules || null,
    effectivePermissions: permissions?.effectivePermissions || {},
    roleRank: permissions?.rank || 0,
    department: permissions?.department || null,
    team: permissions?.team || null,
    tenantPolicies: permissions?.tenantPolicies || {},
    refreshPermissions,
    hasCapability,
    loading,
    login,
    register,
    signup,
    loginWithOAuth,
    logout,
    refreshProfile,
    updateProfile,
    resetPassword,
    updatePassword,
    isAuthenticated: !!user,
    isSuperAdmin: user?.role === 'super_admin',
    isTenantOwner: user?.role === 'tenant_owner',
    isCXO: user?.role === 'cxo',
    isAdmin: ['admin', 'super_admin', 'tenant_owner', 'cxo'].includes(user?.role),
    isManager: user?.role === 'manager' || user?.role === 'dept_manager',
    isTeamLead: user?.role === 'team_lead',
    isEmployee: user?.role === 'employee',
    isSeller: user?.role === 'seller',
    isDealer: user?.role === 'dealer',
    isCustomer: user?.role === 'customer' || user?.role === 'dealer'
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
