import React from 'react';
import { View, Image } from 'react-native';

export default function PlayerCharacter({ status }) {
  // Map status color for the character's border glow
  const color = status === "red" ? "#ef4444" : status === "yellow" ? "#f59e0b" : "#10b981";
  return (
    <View style={{
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 2,
      borderColor: color,
      backgroundColor: '#0f172a',
      shadowColor: color,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.8,
      shadowRadius: 6,
      elevation: 6,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden'
    }}>
      <Image
        source={require('../assets/chibi_tourist.png')}
        style={{ width: 34, height: 34, borderRadius: 17 }}
        resizeMode="contain"
      />
    </View>
  );
}
