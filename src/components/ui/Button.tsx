import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2563EB] text-white border border-[#2563EB] hover:bg-[#1D4ED8] hover:border-[#1D4ED8] shadow-xs',
  secondary:
    'bg-white text-[#111827] border border-[#E4E7EC] hover:bg-[#F9FAFB] hover:border-[#D0D5DD]',
  ghost:
    'bg-transparent text-[#475467] border border-transparent hover:bg-[#F2F4F7] hover:text-[#111827]',
  danger:
    'bg-[#DC2626] text-white border border-[#DC2626] hover:bg-[#B91C1C] hover:border-[#B91C1C] shadow-xs',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  lg: 'h-11 px-4 text-sm gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  loading = false,
  iconLeft,
  iconRight,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const displayClass = /\bhidden\b/.test(className) ? '' : 'inline-flex';
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${displayClass} items-center justify-center rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {iconLeft && <span className="shrink-0 flex items-center">{iconLeft}</span>}
      {children}
      {iconRight && <span className="shrink-0 flex items-center">{iconRight}</span>}
    </button>
  );
};
