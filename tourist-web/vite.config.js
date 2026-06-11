import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Custom rollup plugin to load and parse .geojson files as JSON
const geojsonLoaderPlugin = () => {
  return {
    name: 'geojson-loader',
    transform(code, id) {
      if (id.endsWith('.geojson')) {
        return {
          code: `export default ${code};`,
          map: null
        };
      }
    }
  };
};

export default defineConfig({
  plugins: [react(), geojsonLoaderPlugin()],
  server: {
    port: 3001,
    host: true,   // expose on LAN so phones can connect
  }
})
