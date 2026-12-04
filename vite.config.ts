import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Firebase(Auth+Firestore) 약 630kB, ExcelJS(가져오기·내보내기 때만 지연 로드) 약 930kB
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // @firebase/ai 는 카드 가져오기에서만 쓰므로 기본 청크에서 제외(필요할 때 불러옴)
            { name: 'firebase', test: /node_modules[\\/](@firebase[\\/](?!ai[\\/])|firebase[\\/](?!ai[\\/]))/ },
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
