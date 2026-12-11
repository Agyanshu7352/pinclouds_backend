'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';

export interface User {
  id: string;
  email: string;
  displayName?: string;
  name?: string;
  accountType: 'PLATFORM_ADMIN' | 'INDIVIDUAL' | 'ORGANIZATION';
  role: 'platform_admin' | 'company_admin' | 'recruiter' | 'individual';
  activeOrganization?: {
    id: string;
    name: string;
    slug: string;
    status: string;
  } | null;
  memberships?: Array<{
    id: string;
    role: 'ORG_ADMIN' | 'ORG_RECRUITER';
    organizationId: string;
    name: string;
    slug: string;
  }>;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (user: User, redirectDestination?: string) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isAuthenticated: false,
  login: () => {},
  logout: async () => {},
  refreshUser: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCurrentUser = useCallback(async (): Promise<User | null> => {
    try {
      const res = await fetch('/api/auth/me', {
        cache: 'no-store',
      });
      const data = await res.json();

      if (res.ok && (data.authenticated || data.success) && data.user) {
        setUser(data.user);
        return data.user;
      } else {
        // If 401 or unauthenticated, clear client state
        setUser(null);
        return null;
      }
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load: verify session once on mount
  useEffect(() => {
    fetchCurrentUser();
  }, [fetchCurrentUser]);

  // Handle bfcache (Back/Forward Cache) restoration
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        // Page was restored from browser cache — re-verify auth state
        fetchCurrentUser();
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [fetchCurrentUser]);

  const login = useCallback(
    (userData: User, redirectDestination?: string) => {
      setUser(userData);
      setLoading(false);

      const isPlatformAdmin =
        userData.role === 'platform_admin' ||
        userData.accountType === 'PLATFORM_ADMIN';
      const isOrgAdmin =
        userData.role === 'company_admin';


      // Determine strict destination
      let target = isPlatformAdmin
        ? '/admin'
        : isOrgAdmin
        ? '/organization'
        : '/recruiter/search';

      if (redirectDestination) {
        if (isPlatformAdmin) {
          // Platform Admin must only route to /admin or sub-routes of /admin
          target = (redirectDestination.startsWith('/admin') && !redirectDestination.startsWith('//'))
            ? redirectDestination
            : '/admin';
        } else if (isOrgAdmin) {
          // Org Admin must route strictly to /organization or sub-routes of /organization
          target = (redirectDestination.startsWith('/organization') && !redirectDestination.startsWith('//'))
            ? redirectDestination
            : '/organization';
        } else {
          // Solo / Individual cannot access /admin or /organization
          target = (redirectDestination.startsWith('/recruiter') && !redirectDestination.startsWith('//'))
            ? redirectDestination
            : '/recruiter/search';
        }
      }

      router.replace(target);
    },
    [router]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }

    // Clear client-side state
    setUser(null);
    setLoading(false);

    // Clean client-side role cookie if accessible
    document.cookie = 'user_role=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';

    // Replace current history entry with /login so Back button cannot return to protected pages
    router.replace('/login');
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        login,
        logout,
        refreshUser: fetchCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

