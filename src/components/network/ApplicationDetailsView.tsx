import React from 'react';
import { BandwidthUnit, ProcessNetworkDetails } from '../../types/system';
import { ApplicationDetails } from './applications/ApplicationDetails';

interface ApplicationDetailsViewProps {
  details: ProcessNetworkDetails | null;
  isLoading: boolean;
  unit: BandwidthUnit;
  onBack: () => void;
  onRefresh: () => void;
}

export const ApplicationDetailsView: React.FC<ApplicationDetailsViewProps> = (props) => {
  return <ApplicationDetails {...props} />;
};
