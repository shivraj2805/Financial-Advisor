import React, { useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import AuthContext from '../Authorisation/AuthProvider';

const SuccessLogin = () => {
  const navigate = useNavigate();
  const { login } = useContext(AuthContext);

  useEffect(() => {
    const fetchUser = async () => {
      const backendUrl = (process.env.REACT_APP_BACKEND_URL || 'http://localhost:8080').replace(/\/+$/, '');
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const legacyToken = params.get('access_token');

      // Scrub sensitive query parameters from browser URL/history immediately
      if (code || legacyToken || params.get('user_id')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      try {
        sessionStorage.setItem('fromGoogleOAuth', 'true');
        let resolvedUser = null;
        let resolvedToken = legacyToken || null;

        if (code) {
          const exchangeResponse = await axios.post(
            `${backendUrl}/api/auth/oauth/exchange`,
            { code },
            { withCredentials: true }
          );
          if (exchangeResponse.data?.success && exchangeResponse.data?.user) {
            resolvedUser = exchangeResponse.data.user;
            resolvedToken = exchangeResponse.data.token || null;
          }
        } else if (legacyToken) {
          localStorage.setItem('token', legacyToken);
          const response = await axios.get(`${backendUrl}/api/auth/user`, {
            withCredentials: true,
            headers: {
              Authorization: `Bearer ${legacyToken}`
            }
          });
          if (response.data?.success) {
            resolvedUser = response.data.user;
          }
        } else {
          // Fallback to HttpOnly cookie-based session
          const response = await axios.get(`${backendUrl}/api/auth/user`, {
            withCredentials: true
          });
          if (response.data?.success) {
            resolvedUser = response.data.user;
          }
        }

        if (resolvedUser) {
          localStorage.setItem('user', JSON.stringify(resolvedUser));
          if (resolvedToken) {
            localStorage.setItem('token', resolvedToken);
          }

          login(resolvedUser, resolvedToken);

          toast.success(`Welcome, ${resolvedUser.name}! 🎉`, {
            position: "top-center",
            autoClose: 3000,
            hideProgressBar: false,
            closeOnClick: true,
            pauseOnHover: true,
            draggable: true,
          });

          setTimeout(() => {
            navigate('/financialAdvisior');
          }, 800);
        } else {
          navigate('/login');
        }
      } catch (error) {
        console.error('❌ SuccessLogin error:', error.response?.data?.message || error.message);

        localStorage.removeItem('token');
        localStorage.removeItem('user');

        toast.error('Login failed. Please try again.', {
          position: "top-center",
          autoClose: 3000,
          hideProgressBar: false,
          closeOnClick: true,
          pauseOnHover: true,
          draggable: true,
        });

        navigate('/login');
      }
    };

    fetchUser();
  }, [navigate, login]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="text-center">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-500 mx-auto mb-4"></div>
        <p className="text-lg font-semibold text-gray-700">Logging you in...</p>
        <p className="text-sm text-gray-500 mt-2">Please wait while we set up your account</p>
      </div>
    </div>
  );
};

export default SuccessLogin;
