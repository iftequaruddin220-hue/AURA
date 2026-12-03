import React from 'react';
import { UserRole } from '../types';
import { AdministrationTab } from './AdministrationTab';

interface ControlCenterTabProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
}

/**
 * Consolidated into AdministrationTab to eliminate duplicate local-preview RBAC/admin screens.
 */
export const ControlCenterTab: React.FC<ControlCenterTabProps> = ({
  currentRole,
  onRoleChange,
}) => {
  return <AdministrationTab currentRole={currentRole} onRoleChange={onRoleChange} />;
};
