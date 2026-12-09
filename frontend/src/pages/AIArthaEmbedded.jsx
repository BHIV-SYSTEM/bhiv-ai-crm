import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Lock, Sparkles } from 'lucide-react';
import Badge from '../components/common/ui/Badge';
import EmbeddedAppFrame from '../components/common/EmbeddedAppFrame';
import { useAuth } from '@/context/MongoAuthContext';
import apiClient from '@/services/api/baseAPI';
import { API_BASE_URL } from '@/utils/constants';

const AI_ARTHA_DASHBOARD_URL = import.meta.env.VITE_ARTHA_URL || 'http://localhost:5173/';
const SSO_EXCHANGE_BASE = API_BASE_URL.replace(/\/$/, '');

/**
 * Embedded ARTHA with real single sign-on.
 * Exchanges a one-time 60s server-side ticket for an HttpOnly ARTHA cookie.
 */
export const AIArthaEmbedded = () => {
  const { user } = useAuth();
  const [handingOff, setHandingOff] = useState(false);
  const [frameUrl, setFrameUrl] = useState(AI_ARTHA_DASHBOARD_URL);

  const startSso = useCallback(async () => {
    try {
      setHandingOff(true);
      const res = await apiClient.post('/api/auth/sso/artha/ticket');
      const ticket = res.data?.data?.ticket;
      if (!ticket) throw new Error('No SSO ticket returned');
      setFrameUrl(
        `${SSO_EXCHANGE_BASE}/api/auth/sso/artha?ticket=${encodeURIComponent(ticket)}`
      );
    } catch (error) {
      // If this company tenant isn't linked in ARTHA_CLIENT_MAP yet, silently fall back to direct ARTHA login
      console.debug('ARTHA SSO fallback to manual sign-in:', error.response?.data?.code || error.message);
      setFrameUrl(AI_ARTHA_DASHBOARD_URL);
    } finally {
      setHandingOff(false);
    }
  }, []);

  useEffect(() => {
    startSso();
  }, [startSso]);

  const handleOpenInNewTab = async () => {
    try {
      const res = await apiClient.post('/api/auth/sso/artha/ticket');
      const ticket = res.data?.data?.ticket;
      window.open(
        `${SSO_EXCHANGE_BASE}/api/auth/sso/artha?ticket=${encodeURIComponent(ticket)}`,
        '_blank',
        'noopener,noreferrer'
      );
    } catch {
      window.open(AI_ARTHA_DASHBOARD_URL, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <EmbeddedAppFrame
      id="ai-artha-dashboard-frame"
      title="AI Artha Dashboard"
      subtitle="Real-time dealer credit ledgers, financial summaries, and Tally insights"
      badgeText="Financial AI Engine"
      icon={Sparkles}
      src={frameUrl}
      loading={handingOff}
      onReload={startSso}
      onOpenNewTab={handleOpenInNewTab}
      extraBadges={
        user ? (
          <Badge variant="secondary" className="hidden md:inline-flex items-center gap-1 text-[10px]">
            <Link2 className="h-3 w-3" />
            {user.email}
          </Badge>
        ) : null
      }
      footerNote={
        <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 px-1">
          <Lock className="h-3 w-3 shrink-0" />
          Single sign-on: your ARTHA session is handed off through a one-time ticket — the token never appears in the URL.
        </p>
      }
    />
  );
};

export default AIArthaEmbedded;
