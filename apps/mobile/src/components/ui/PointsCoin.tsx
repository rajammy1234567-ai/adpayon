import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  RadialGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

interface PointsCoinProps {
  size?: number;
  label?: string;
  style?: ViewStyle;
}

/**
 * Dimensional metallic gold Points coin with bevelled rim, top-left lighting, and specular highlight.
 */
export const PointsCoin: React.FC<PointsCoinProps> = ({
  size = 28,
  label = 'A',
  style,
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const rimId = `coinRim_${uid}`;
  const faceId = `coinFace_${uid}`;

  return (
    <View style={[styles.wrap, { width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={rimId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FEF08A" />
            <Stop offset="0.45" stopColor="#F59E0B" />
            <Stop offset="1" stopColor="#92400E" />
          </LinearGradient>
          <RadialGradient id={faceId} cx="35%" cy="30%" r="68%">
            <Stop offset="0" stopColor="#FEF9C3" />
            <Stop offset="0.35" stopColor="#FACC15" />
            <Stop offset="0.82" stopColor="#EAB308" />
            <Stop offset="1" stopColor="#B45309" />
          </RadialGradient>
        </Defs>

        {/* Contact shadow */}
        <Ellipse cx="32" cy="60" rx="20" ry="3.2" fill="rgba(33, 26, 53, 0.22)" />

        {/* Outer bevelled metallic rim */}
        <Circle cx="32" cy="31" r="28" fill={`url(#${rimId})`} />

        {/* Inner recessed coin face */}
        <Circle cx="32" cy="31" r="22.5" fill={`url(#${faceId})`} stroke="#CA8A04" strokeWidth="1.2" />

        {/* Specular top-left highlight */}
        <Ellipse cx="24" cy="20" rx="9" ry="4.5" transform="rotate(-28 24 20)" fill="#FFFFFF" opacity={0.48} />

        {/* Crisp center emblem */}
        <SvgText
          x="32"
          y="33.5"
          fill="#422006"
          fontSize="24"
          fontWeight="900"
          textAnchor="middle"
          alignmentBaseline="central"
        >
          {label}
        </SvgText>
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
