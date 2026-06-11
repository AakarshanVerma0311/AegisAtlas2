import React from 'react';
import { Polygon } from 'react-native-maps';

export default function ZoneOverlay({ features }) {
  return (
    <>
      {features.map((feature, idx) => {
        const coords = feature.geometry.coordinates[0].map(c => ({
          longitude: c[0],
          latitude: c[1]
        }));
        return (
          <Polygon
            key={idx}
            coordinates={coords}
            fillColor={feature.properties.fillColor + "33"} // opacity 0.2
            strokeColor={feature.properties.fillColor + "CC"} // opacity 0.8
            strokeWidth={2}
          />
        );
      })}
    </>
  );
}
