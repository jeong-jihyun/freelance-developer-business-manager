import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Firebase(Auth+Firestore) 단독 청크가 약 630kB(gzip 190kB)라 경고 기준을 조정
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase', test: /node_modules[\\/](@firebase|firebase)/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  define: {
    __BUILD_TIME__: JSON.stringify(
      new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false }),
    ),
  },
})
