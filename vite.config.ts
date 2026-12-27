import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The fictional demo company (src/lib/mock*.ts) is only for local work. This keeps it out of the live site.
  build: { rolldownOptions: { treeshake: { moduleSideEffects: (id: string) => !/[\\/]src[\\/]lib[\\/]mock\w*\.ts/.test(id) } } },
})
