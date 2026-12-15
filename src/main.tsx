import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './styles.css'
import './cloud/account.css'
import { App } from './App'
import { Notebook } from './cloud/Account'

createRoot(document.getElementById('root')!).render(
  <StrictMode><Notebook Workspace={App} /></StrictMode>,
)
