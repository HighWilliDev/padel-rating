import '@fontsource/roboto-condensed/700.css'
import './styles.css'
import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import { App } from './ui/App'

// Сжатый шрифт для заголовков и картинок «Поделиться» — заранее, чтобы Canvas рисовал им сразу
document.fonts?.load('700 20px "Roboto Condensed"').catch(() => {})
// Офлайн-режим и автообновление: новая версия подтягивается при следующем запуске
registerSW({ immediate: true })

render(<App />, document.getElementById('app')!)
