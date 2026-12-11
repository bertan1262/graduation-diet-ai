import React from 'react';
import Svg, { Path, Circle, Line, Rect, Polyline } from 'react-native-svg';

export type AppIconName =
  | 'dashboard'
  | 'plan'
  | 'camera'
  | 'chat'
  | 'profile'
  | 'sun'
  | 'moon'
  | 'send'
  | 'trash'
  | 'shield'
  | 'sparkles'
  | 'plus'
  | 'check'
  | 'flame'
  | 'droplet'
  | 'qr'
  | 'search'
  | 'login'
  | 'logout'
  | 'scale'
  | 'alert'
  | 'layers'
  | 'leaf'
  | 'x'
  | 'edit'
  | 'refresh'
  | 'wifi'
  | 'server'
  | 'chevronDown'
  | 'chevronRight'
  | 'target'
  | 'utensils'
  | 'info';

export interface AppIconProps {
  name: AppIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/**
 * Zero-dependency Lucide-style 24x24 rounded-stroke SVG icon set powered by react-native-svg.
 */
export const AppIcon: React.FC<AppIconProps> = ({
  name,
  size = 20,
  color = '#0F172A',
  strokeWidth = 2,
}) => {
  const strokeProps = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  const renderGlyph = () => {
    switch (name) {
      case 'dashboard':
        return (
          <>
            <Rect x={3} y={3} width={7} height={9} rx={1.5} {...strokeProps} />
            <Rect x={14} y={3} width={7} height={5} rx={1.5} {...strokeProps} />
            <Rect x={14} y={12} width={7} height={9} rx={1.5} {...strokeProps} />
            <Rect x={3} y={16} width={7} height={5} rx={1.5} {...strokeProps} />
          </>
        );

      case 'plan':
        return (
          <>
            <Rect x={3} y={4} width={18} height={18} rx={2} {...strokeProps} />
            <Line x1={16} y1={2} x2={16} y2={6} {...strokeProps} />
            <Line x1={8} y1={2} x2={8} y2={6} {...strokeProps} />
            <Line x1={3} y1={10} x2={21} y2={10} {...strokeProps} />
            <Line x1={8} y1={14} x2={12} y2={14} {...strokeProps} />
            <Line x1={8} y1={18} x2={16} y2={18} {...strokeProps} />
          </>
        );

      case 'camera':
        return (
          <>
            <Path
              d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
              {...strokeProps}
            />
            <Circle cx={12} cy={13} r={3} {...strokeProps} />
          </>
        );

      case 'chat':
        return (
          <Path
            d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"
            {...strokeProps}
          />
        );

      case 'profile':
        return (
          <>
            <Path
              d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"
              {...strokeProps}
            />
            <Circle cx={12} cy={7} r={4} {...strokeProps} />
          </>
        );

      case 'sun':
        return (
          <>
            <Circle cx={12} cy={12} r={4} {...strokeProps} />
            <Line x1={12} y1={2} x2={12} y2={4} {...strokeProps} />
            <Line x1={12} y1={20} x2={12} y2={22} {...strokeProps} />
            <Line x1={4.93} y1={4.93} x2={6.34} y2={6.34} {...strokeProps} />
            <Line x1={17.66} y1={17.66} x2={19.07} y2={19.07} {...strokeProps} />
            <Line x1={2} y1={12} x2={4} y2={12} {...strokeProps} />
            <Line x1={20} y1={12} x2={22} y2={12} {...strokeProps} />
            <Line x1={6.34} y1={17.66} x2={4.93} y2={19.07} {...strokeProps} />
            <Line x1={19.07} y1={4.93} x2={17.66} y2={6.34} {...strokeProps} />
          </>
        );

      case 'moon':
        return (
          <Path
            d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"
            {...strokeProps}
          />
        );

      case 'send':
        return (
          <>
            <Path d="M12 19V5" {...strokeProps} />
            <Polyline points="5 12 12 5 19 12" {...strokeProps} />
          </>
        );

      case 'trash':
        return (
          <>
            <Path d="M3 6h18" {...strokeProps} />
            <Path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" {...strokeProps} />
            <Path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" {...strokeProps} />
            <Line x1={10} y1={11} x2={10} y2={17} {...strokeProps} />
            <Line x1={14} y1={11} x2={14} y2={17} {...strokeProps} />
          </>
        );

      case 'shield':
        return (
          <>
            <Path
              d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
              {...strokeProps}
            />
            <Polyline points="9 12 11 14 15 10" {...strokeProps} />
          </>
        );

      case 'sparkles':
        return (
          <>
            <Path
              d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"
              {...strokeProps}
            />
            <Line x1={19} y1={15} x2={19} y2={19} {...strokeProps} />
            <Line x1={17} y1={17} x2={21} y2={17} {...strokeProps} />
            <Line x1={5} y1={3} x2={5} y2={6} {...strokeProps} />
            <Line x1={3.5} y1={4.5} x2={6.5} y2={4.5} {...strokeProps} />
          </>
        );

      case 'plus':
        return (
          <>
            <Line x1={12} y1={5} x2={12} y2={19} {...strokeProps} />
            <Line x1={5} y1={12} x2={19} y2={12} {...strokeProps} />
          </>
        );

      case 'check':
        return <Polyline points="20 6 9 17 4 12" {...strokeProps} />;

      case 'flame':
        return (
          <Path
            d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
            {...strokeProps}
          />
        );

      case 'droplet':
        return (
          <Path
            d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"
            {...strokeProps}
          />
        );

      case 'qr':
        return (
          <>
            <Rect x={3} y={3} width={6} height={6} rx={1} {...strokeProps} />
            <Rect x={15} y={3} width={6} height={6} rx={1} {...strokeProps} />
            <Rect x={3} y={15} width={6} height={6} rx={1} {...strokeProps} />
            <Path d="M15 15h2v2h-2z" {...strokeProps} />
            <Path d="M19 15h2v2h-2z" {...strokeProps} />
            <Path d="M15 19h2v2h-2z" {...strokeProps} />
            <Path d="M19 19h2v2h-2z" {...strokeProps} />
          </>
        );

      case 'search':
        return (
          <>
            <Circle cx={11} cy={11} r={7} {...strokeProps} />
            <Line x1={21} y1={21} x2={16.65} y2={16.65} {...strokeProps} />
          </>
        );

      case 'login':
        return (
          <>
            <Path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" {...strokeProps} />
            <Polyline points="10 17 15 12 10 7" {...strokeProps} />
            <Line x1={15} y1={12} x2={3} y2={12} {...strokeProps} />
          </>
        );

      case 'logout':
        return (
          <>
            <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...strokeProps} />
            <Polyline points="16 17 21 12 16 7" {...strokeProps} />
            <Line x1={21} y1={12} x2={9} y2={12} {...strokeProps} />
          </>
        );

      case 'scale':
        return (
          <>
            <Path d="M16 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z" {...strokeProps} />
            <Path d="M2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1z" {...strokeProps} />
            <Path d="M7 21h10" {...strokeProps} />
            <Line x1={12} y1={3} x2={12} y2={21} {...strokeProps} />
            <Path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" {...strokeProps} />
          </>
        );

      case 'alert':
        return (
          <>
            <Path
              d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"
              {...strokeProps}
            />
            <Line x1={12} y1={9} x2={12} y2={13} {...strokeProps} />
            <Line x1={12} y1={17} x2={12.01} y2={17} {...strokeProps} />
          </>
        );

      case 'layers':
        return (
          <>
            <Path d="M12 2L2 7l10 5 10-5-10-5z" {...strokeProps} />
            <Polyline points="2 12 12 17 22 12" {...strokeProps} />
            <Polyline points="2 17 12 22 22 17" {...strokeProps} />
          </>
        );

      case 'leaf':
        return (
          <>
            <Path
              d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"
              {...strokeProps}
            />
            <Path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" {...strokeProps} />
          </>
        );

      case 'x':
        return (
          <>
            <Line x1={18} y1={6} x2={6} y2={18} {...strokeProps} />
            <Line x1={6} y1={6} x2={18} y2={18} {...strokeProps} />
          </>
        );

      case 'edit':
        return (
          <>
            <Path d="M12 20h9" {...strokeProps} />
            <Path
              d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
              {...strokeProps}
            />
          </>
        );

      case 'refresh':
        return (
          <>
            <Polyline points="23 4 23 10 17 10" {...strokeProps} />
            <Polyline points="1 20 1 14 7 14" {...strokeProps} />
            <Path
              d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"
              {...strokeProps}
            />
          </>
        );

      case 'wifi':
        return (
          <>
            <Path d="M5 12.55a11 11 0 0 1 14.08 0" {...strokeProps} />
            <Path d="M1.42 9a16 16 0 0 1 21.16 0" {...strokeProps} />
            <Path d="M8.53 16.11a6 6 0 0 1 6.95 0" {...strokeProps} />
            <Line x1={12} y1={20} x2={12.01} y2={20} {...strokeProps} />
          </>
        );

      case 'server':
        return (
          <>
            <Rect x={2} y={2} width={20} height={8} rx={2} {...strokeProps} />
            <Rect x={2} y={14} width={20} height={8} rx={2} {...strokeProps} />
            <Line x1={6} y1={6} x2={6.01} y2={6} {...strokeProps} />
            <Line x1={6} y1={18} x2={6.01} y2={18} {...strokeProps} />
          </>
        );

      case 'chevronDown':
        return <Polyline points="6 9 12 15 18 9" {...strokeProps} />;

      case 'chevronRight':
        return <Polyline points="9 18 15 12 9 6" {...strokeProps} />;

      case 'target':
        return (
          <>
            <Circle cx={12} cy={12} r={10} {...strokeProps} />
            <Circle cx={12} cy={12} r={6} {...strokeProps} />
            <Circle cx={12} cy={12} r={2} {...strokeProps} />
          </>
        );

      case 'utensils':
        return (
          <>
            <Path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" {...strokeProps} />
            <Line x1={7} y1={2} x2={7} y2={22} {...strokeProps} />
            <Path
              d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"
              {...strokeProps}
            />
          </>
        );

      case 'info':
        return (
          <>
            <Circle cx={12} cy={12} r={10} {...strokeProps} />
            <Line x1={12} y1={16} x2={12} y2={12} {...strokeProps} />
            <Line x1={12} y1={8} x2={12.01} y2={8} {...strokeProps} />
          </>
        );
    }
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {renderGlyph()}
    </Svg>
  );
};
