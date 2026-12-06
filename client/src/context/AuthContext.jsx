import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem('aepgs_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!sessionStorage.getItem('aepgs_token')) return;
    try {
      const { data } = await api.get('/notifications/unread-count');
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const verifySession = async () => {
      const token = sessionStorage.getItem('aepgs_token');
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await api.get('/auth/me');
        const u = {
          ...data.user,
          id: data.user._id,
          departmentId: data.user.departmentId?._id || data.user.departmentId,
          departmentName: data.user.departmentId?.name || null,
          departmentCode: data.user.departmentId?.code || null,
        };
        setUser(u);
        sessionStorage.setItem('aepgs_user', JSON.stringify(u));
        await refreshUnreadCount();
      } catch {
        sessionStorage.removeItem('aepgs_token');
        sessionStorage.removeItem('aepgs_user');
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    verifySession();
  }, [refreshUnreadCount]);

  const login = async (email, password, expectedRole = null) => {
    const { data } = await api.post('/auth/login', { email, password, expectedRole });
    sessionStorage.setItem('aepgs_token', data.token);
    sessionStorage.setItem('aepgs_user', JSON.stringify(data.user));
    setUser(data.user);
    await refreshUnreadCount();
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    sessionStorage.removeItem('aepgs_token');
    sessionStorage.removeItem('aepgs_user');
    setUser(null);
    setUnreadCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        login,
        logout,
        unreadCount,
        refreshUnreadCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
