import React from 'react';
import { Cpu } from 'lucide-react';
import EmbeddedAppFrame from '../components/common/EmbeddedAppFrame';

const INFIVERSE_DASHBOARD_URL = import.meta.env.VITE_NIYANTRAN_URL || 'http://localhost:5174/';

export const InfiverseEmbedded = () => {
  return (
    <EmbeddedAppFrame
      id="infiverse-dashboard-frame"
      title="Infiverse Monitoring (Niyantran)"
      subtitle="Real-time workflow, task, and team monitoring embedded inside SETU"
      badgeText="Niyantran Live"
      icon={Cpu}
      src={INFIVERSE_DASHBOARD_URL}
    />
  );
};

export default InfiverseEmbedded;
