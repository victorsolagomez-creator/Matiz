import React from 'react';

export interface IconProps {
  name: string;
  filled?: boolean;
  size?: number;
  weight?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Official Material Symbols Rounded Variable Icon component.
 */
export const Icon: React.FC<IconProps> = ({
  name,
  filled = false,
  size = 22,
  weight = 450,
  className = '',
  style,
}) => {
  return (
    <span
      aria-hidden="true"
      className={`material-symbols-rounded select-none ${filled ? 'filled' : ''} ${className}`}
      style={{
        fontSize: `${size}px`,
        width: `${size}px`,
        height: `${size}px`,
        lineHeight: `${size}px`,
        fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${Math.max(20, Math.min(48, size))}`,
        ...style,
      }}
    >
      {name}
    </span>
  );
};
