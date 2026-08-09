'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  ApolloClient,
  InMemoryCache,
  ApolloProvider,
  createHttpLink,
  split,
} from '@apollo/client';
import { setContext } from '@apollo/client/link/context';
import { GraphQLWsLink } from '@apollo/client/link/subscriptions';
import { createClient } from 'graphql-ws';
import { getMainDefinition } from '@apollo/client/utilities';

const httpUri = process.env.NEXT_PUBLIC_GRAPHQL_URL || 'http://localhost:8080/v1/graphql';
const wsUri = httpUri.replace(/^http/, 'ws');

interface AuthContextType {
  token: string | null;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  activeOrgId: string | null;
  activeRole: string | null;
  organizations: Array<{ id: string; name: string; role: string }>;
  login: (session: any, orgs: any[], activeOrgId: string, activeRole: string) => void;
  logout: () => void;
  switchOrg: (newOrgId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<string | null>(null);
  const [organizations, setOrganizations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load auth from localStorage on mount
    const storedToken = localStorage.getItem('token');
    const storedUserId = localStorage.getItem('userId');
    const storedEmail = localStorage.getItem('userEmail');
    const storedName = localStorage.getItem('userName');
    const storedOrgId = localStorage.getItem('activeOrgId');
    const storedRole = localStorage.getItem('activeRole');
    const storedOrgs = localStorage.getItem('organizations');

    if (storedToken) setToken(storedToken);
    if (storedUserId) setUserId(storedUserId);
    if (storedEmail) setUserEmail(storedEmail);
    if (storedName) setUserName(storedName);
    if (storedOrgId) setActiveOrgId(storedOrgId);
    if (storedRole) setActiveRole(storedRole);
    if (storedOrgs) setOrganizations(JSON.parse(storedOrgs));

    setLoading(false);
  }, []);

  const login = (session: any, orgs: any[], activeOrg: string, activeR: string) => {
    setToken(session.accessToken);
    setUserId(session.user.id);
    setUserEmail(session.user.email);
    setUserName(session.user.displayName);
    setActiveOrgId(activeOrg);
    setActiveRole(activeR);
    setOrganizations(orgs);

    localStorage.setItem('token', session.accessToken);
    localStorage.setItem('userId', session.user.id);
    localStorage.setItem('userEmail', session.user.email);
    localStorage.setItem('userName', session.user.displayName || '');
    localStorage.setItem('activeOrgId', activeOrg);
    localStorage.setItem('activeRole', activeR);
    localStorage.setItem('organizations', JSON.stringify(orgs));
  };

  const logout = () => {
    setToken(null);
    setUserId(null);
    setUserEmail(null);
    setUserName(null);
    setActiveOrgId(null);
    setActiveRole(null);
    setOrganizations([]);

    localStorage.removeItem('token');
    localStorage.removeItem('userId');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('userName');
    localStorage.removeItem('activeOrgId');
    localStorage.removeItem('activeRole');
    localStorage.removeItem('organizations');

    window.location.href = '/login';
  };

  const switchOrg = async (newOrgId: string) => {
    try {
      const res = await fetch('http://localhost:4000/auth/select-org', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, orgId: newOrgId }),
      });

      if (!res.ok) throw new Error('Failed to switch organization');
      const data = await res.json();

      setToken(data.accessToken);
      setActiveOrgId(data.activeOrgId);
      setActiveRole(data.activeRole);

      localStorage.setItem('token', data.accessToken);
      localStorage.setItem('activeOrgId', data.activeOrgId);
      localStorage.setItem('activeRole', data.activeRole);

      // Force reload page to recreate Apollo client link with new claims
      window.location.reload();
    } catch (e) {
      console.error(e);
      alert('Error switching organization');
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading Auth...</div>;
  }

  return (
    <AuthContext.Provider
      value={{
        token,
        userId,
        userEmail,
        userName,
        activeOrgId,
        activeRole,
        organizations,
        login,
        logout,
        switchOrg,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

// Apollo Client Wrapper Provider
export function ApolloWrapper({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [client, setClient] = useState<ApolloClient<any> | null>(null);

  useEffect(() => {
    const httpLink = createHttpLink({ uri: httpUri });

    const authLink = setContext((_, { headers }) => {
      return {
        headers: {
          ...headers,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      };
    });

    // Subscriptions WS link
    const wsLink = typeof window !== 'undefined'
      ? new GraphQLWsLink(
          createClient({
            url: wsUri,
            connectionParams: () => ({
              headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
            }),
          })
        )
      : null;

    const splitLink = wsLink
      ? split(
          ({ query }) => {
            const definition = getMainDefinition(query);
            return (
              definition.kind === 'OperationDefinition' &&
              definition.operation === 'subscription'
            );
          },
          wsLink,
          authLink.concat(httpLink)
        )
      : authLink.concat(httpLink);

    const apolloClient = new ApolloClient({
      link: splitLink,
      cache: new InMemoryCache(),
      defaultOptions: {
        watchQuery: { fetchPolicy: 'cache-and-network' },
        query: { fetchPolicy: 'network-only' },
      },
    });

    setClient(apolloClient);
  }, [token]);

  if (!client) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Initializing Client...</div>;
  }

  return <ApolloProvider client={client}>{children}</ApolloProvider>;
}
