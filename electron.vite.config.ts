import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Общий alias, чтобы и main-процесс (сервер), и renderer (UI)
// использовали одни и те же типы протокола / валидацию из src/shared.
const alias = {
  '@shared': resolve('src/shared')
}

export default defineConfig({
  main: {
    resolve: { alias },
    // externalizeDepsPlugin оставляет socket.io / sql.js как внешние require()
    // из node_modules — это важно для нативных/wasm ресурсов.
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    resolve: { alias },
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: { alias },
    plugins: [react()]
  }
})
