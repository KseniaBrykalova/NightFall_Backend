import { defineConfig, loadEnv } from 'vite'
import { offlineApp } from './pwa/build'

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'NIGHTFALL_')
	const proxy = {
		'/api': env.NIGHTFALL_BACKEND_ORIGIN || 'http://127.0.0.1:8000',
	}

	return { plugins: [offlineApp()], server: { proxy }, preview: { proxy } }
})

