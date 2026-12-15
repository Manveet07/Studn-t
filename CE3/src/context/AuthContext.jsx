import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken, store } from '../services/bridge.js';

export const AuthContext = createContext(null);

function cacheUser(user) {
  if (!user) return;
  const users = store.getUsers().filter((cached) => cached.id !== user.id);
  store.setUsers([...users, user]);
  store.setCurrentUserId(user.id);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }

    let active = true;
    api.me()
      .then(({ user: current }) => {
        if (!active) return;
        cacheUser(current);
        setUser(current);
      })
      .catch(() => {
        if (!active) return;
        setToken(null);
        store.setCurrentUserId('');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (identifier, password) => {
    const result = await api.login(identifier, password);
    setToken(result.token);
    cacheUser(result.user);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (details) => {
    const result = await api.register(details);
    setToken(result.token);
    cacheUser(result.user);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    store.logout();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, setUser }),
    [user, loading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
