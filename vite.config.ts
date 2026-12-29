import { defineConfig } from 'vite';
export default defineConfig({
  // HMR off: many systems are edited at once; reload to pick up changes.
  // public/ must stay watched: Vite lists it once at startup and serves index.html for files it has not heard of.
  server: { hmr: false, port: 5199, strictPort: true, watch: { ignored: ['**/tools/raw/**', '**/shots/**', '**/dist/**'] } },
  optimizeDeps: { include: ['three', '@dimforge/rapier3d-compat', 'postprocessing', 'n8ao', 'trystero', 'preact', 'preact/hooks', 'three/addons/loaders/GLTFLoader.js', 'three/addons/libs/meshopt_decoder.module.js', 'three/addons/utils/BufferGeometryUtils.js', 'three/addons/utils/SkeletonUtils.js', 'three/addons/loaders/HDRLoader.js', 'three/addons/loaders/KTX2Loader.js', 'three/addons/math/SimplexNoise.js', 'three/addons/environments/RoomEnvironment.js', 'three/addons/controls/OrbitControls.js', 'earcut'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, sourcemap: false }, worker: { format: 'es' },
});
