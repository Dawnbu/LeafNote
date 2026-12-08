import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './typography.css'
import 'katex/dist/katex.min.css'

createRoot(document.getElementById('root')!).render(<App/>)
