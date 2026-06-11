import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Custom rollup plugin to load and parse .geojson files as JSON
const geojsonLoaderPlugin = () => {
  return {
    name: 'geojson-loader',
    transform(code, id) {
      if (id.endsWith('.geojson')) {
        // Return the GeoJSON string formatted as a default ES module export
        return {
          code: `export default ${code};`,
          map: null
        };
      }
    }
  };
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), geojsonLoaderPlugin()],
  server: {
    port: 3000,
    host: true
  }
})
