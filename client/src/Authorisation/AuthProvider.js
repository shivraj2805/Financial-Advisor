import React, { createContext, useState, useEffect, useCallback } from "react";
import api from './axiosConfig';
import { toast } from 'react-toastify';
import { clearAuthData, setAuthData, getAuthData } from "../utils/authUtils";
import { useAuthState, setAuthState, clearAuthState } from "../hooks/useAuthState";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  // Use the global auth state
  const globalState = useAuthState();
  const [isAuthenticated, setIsAuthenticated] = useState(globalState.isAuthenticated);
  const [user, setUser] = useState(globalState.user);
  const [loading, setLoading] = useState(globalState.loading);

  // Sync local state with global state
  useEffect(() => {
    const wasAuthenticated = isAuthenticated;
    
    setIsAuthenticated(globalState.isAuthenticated);
    setUser(globalState.user);
    setLoading(globalState.loading);
    
    // Show welcome message only once when user becomes authenticated
    if (!wasAuthenticated && globalState.isAuthenticated && globalState.user) {
      const welcomeMessageShown = sessionStorage.getItem('welcomeMessageShown');
      
      // Only show welcome message if it hasn't been shown yet and we're not on the login page
      if (!welcomeMessageShown && window.location.pathname !== '/login') {
        sessionStorage.setItem('welcomeMessageShown', 'true');
        
        // Small delay to ensure it's not shown multiple times
        setTimeout(() => {
          toast.success(`Welcome back, ${globalState.user.name}! 🎉`, {
            position: "top-center",
            autoClose: 3000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
          });
        }, 100);
      }
    }
  }, [globalState, isAuthenticated]);

  const login = useCallback((userData, token) => {
    setUser(userData);
    setIsAuthenticated(true);
    setAuthData(userData, token);
    // Update global state
    setAuthState({
      user: userData,
      isAuthenticated: true,
      loading: false
    });
    
    // Clear any existing welcome message flags
    sessionStorage.removeItem('welcomeMessageShown');
  }, []);

  const clearAuth = () => {
    setUser(null);
    setIsAuthenticated(false);
    setLoading(false);
    clearAuthData();
    // Update global state
    clearAuthState();
    
    // Clear welcome message flag
    sessionStorage.removeItem('welcomeMessageShown');
  };

  const logout = async () => {
    try {
      // Show loading toast
      const loadingToast = toast.loading('Logging you out...', {
        position: "top-center",
        closeOnClick: false,
        pauseOnHover: false,
        draggable: false,
      });

      await api.post('/auth/logout');

      // Dismiss loading toast
      toast.dismiss(loadingToast);
      
      // Show success toast
      toast.success('Logged out successfully! 👋', {
        position: "top-center",
        autoClose: 2000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
      });

    } catch (error) {
      console.error("Logout error:", error);
      toast.dismiss();
      toast.error('Logout failed. Please try again.', {
        position: "top-center",
        autoClose: 3000,
        hideProgressBar: false,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: true,
      });
    } finally {
      // Clear all authentication data immediately
      setUser(null);
      setIsAuthenticated(false);
      setLoading(false);
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      
      // Update global state
      clearAuthState();
      
      // Clear welcome message flag
      sessionStorage.removeItem('welcomeMessageShown');
      
      // Force a complete page reload to ensure all components reset
      setTimeout(() => {
        window.location.replace('/');
      }, 1000);
    }
  };

  const verifyAuth = async () => {
    try {
      // Verify session via HttpOnly cookie and/or Authorization header
      const response = await api.get('/auth/verify');

      if (response.data?.success && response.data?.user) {
        setUser(response.data.user);
        setIsAuthenticated(true);
        localStorage.setItem("user", JSON.stringify(response.data.user));
        setAuthState({
          user: response.data.user,
          isAuthenticated: true,
          loading: false
        });
      } else {
        clearAuth();
      }
    } catch (error) {
      clearAuth();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Always verify active session with server (supports HttpOnly cookie-only auth)
    const authData = getAuthData();
    if (authData.isAuthenticated || localStorage.getItem('user') || localStorage.getItem('token')) {
      verifyAuth();
    } else {
      // Attempt cookie-only verification quietly without stale local state
      api.get('/auth/verify')
        .then((response) => {
          if (response.data?.success && response.data?.user) {
            setUser(response.data.user);
            setIsAuthenticated(true);
            localStorage.setItem("user", JSON.stringify(response.data.user));
            setAuthState({
              user: response.data.user,
              isAuthenticated: true,
              loading: false
            });
          } else {
            setAuthState({ user: null, isAuthenticated: false, loading: false });
          }
        })
        .catch(() => {
          setUser(null);
          setIsAuthenticated(false);
          setAuthState({ user: null, isAuthenticated: false, loading: false });
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, []);

  // Add listeners for auth state changes
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === 'user' || e.key === 'token') {
        const authData = getAuthData();
        if (authData.isAuthenticated) {
          setUser(authData.user);
          setIsAuthenticated(true);
        } else {
          setUser(null);
          setIsAuthenticated(false);
        }
      }
    };

    const handleAuthStateChange = (e) => {
      setUser(e.detail.user);
      setIsAuthenticated(e.detail.isAuthenticated);
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('authStateChanged', handleAuthStateChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('authStateChanged', handleAuthStateChange);
    };
  }, []);

  const value = {
    isAuthenticated,
    user,
    login,
    logout,
    clearAuth,
    loading
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;