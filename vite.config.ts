import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** What the dev server uses of api/_lib/weather.ts. */
interface LocalWeather {
  answerWeather(method: string | undefined, contact: string | undefined): Promise<{ status: number; body: unknown }>
}

/**
 * `npm run dev` only: answers /api/weather on this machine, so the world lab's
 * `weather=live` can show the real sky before the public route exists. Needs
 * WEATHER_CONTACT=<email> in .env.local. `apply: 'serve'` keeps it out of builds.
 */
const localWeather: Plugin = {
  name: 'local-weather',
  apply: 'serve',
  configureServer(server) {
    const contact = loadEnv(server.config.mode, server.config.root, 'WEATHER_')['WEATHER_CONTACT']
    server.middlewares.use('/api/weather', (req, res, next) => {
      server
        .ssrLoadModule('/api/_lib/weather.ts')
        .then((module) => (module as LocalWeather).answerWeather(req.method, contact))
        .then((answer) => {
          res.writeHead(answer.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          res.end(JSON.stringify(answer.body))
        })
        .catch(next)
    })
  },
}

export default defineConfig({
  plugins: [react(), localWeather],
  build: {
    rollupOptions: {
      output: {
        /*
         * Keep the large, rarely-changing libraries in their own files so a
         * content hash change in app code does not force a re-download of
         * everything, and so recharts only ships to the admin dashboard.
         */
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['recharts'],
          'vendor-motion': ['framer-motion'],
          'vendor-markdown': ['react-markdown'],
          'vendor-forms': ['react-hook-form', '@hookform/resolvers', 'zod'],
          'vendor-supabase': ['@supabase/supabase-js'],
        },
      },
    },
  },
})
