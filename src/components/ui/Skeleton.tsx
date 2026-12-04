import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded-md bg-[#E4E7EC]/70 ${className}`} aria-hidden="true" />
);
