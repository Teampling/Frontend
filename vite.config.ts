import { defineConfig, loadEnv } from 'vite'

const apiPrefix = /^\/api(?=\/|\?|$)/

export default defineConfig(({ mode }) => {
  const { BACKEND_DEV_URL } = loadEnv(mode, '.', 'BACKEND_DEV_')

  return {
    server: {
      proxy: {
        [apiPrefix.source]: {
          target: BACKEND_DEV_URL || 'http://127.0.0.1:8000',
          changeOrigin: true,
          ws: true,
          rewrite(path) {
            const upstream = path.replace(apiPrefix, '')
            return upstream.startsWith('/') ? upstream : '/' + upstream
          },
        },
      },
    },
  }
})
