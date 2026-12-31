import '@fontsource-variable/inter/wght.css'
import './styles/app.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { start } from './data/store'

createRoot(document.getElementById('root')!).render(<App />)
start()
