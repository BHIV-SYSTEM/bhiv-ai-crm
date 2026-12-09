import React from 'react';
import { Activity } from 'lucide-react';
import EmbeddedAppFrame from '../components/common/EmbeddedAppFrame';

const SAMPADA_DASHBOARD_URL = import.meta.env.VITE_SAMPADA_URL || 'http://localhost:5175/';

export const SampadaEmbedded = () => {
  return (
    <EmbeddedAppFrame
      id="sampada-dashboard-frame"
      title="Sampada Dashboard"
      subtitle="Sampada operations and telemetry workspace connected to SETU"
      badgeText="Sampada Live"
      icon={Activity}
      src={SAMPADA_DASHBOARD_URL}
    />
  );
};

export default SampadaEmbedded;
