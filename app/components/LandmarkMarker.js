import React from 'react';
import { View, Text } from 'react-native';

export default function LandmarkMarker({ name }) {
  return (
    <View style={{
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      paddingVertical: 4,
      backgroundColor: 'rgba(15, 23, 42, 0.85)',
      borderRadius: 4,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.15)'
    }}>
      <Text style={{ fontSize: 9, fontWeight: 'bold', color: '#fff' }}>📍 {name}</Text>
    </View>
  );
}
