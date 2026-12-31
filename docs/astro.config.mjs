import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'
import shiki from './src/grammar.mjs'

export default defineConfig({
  site: 'https://ks250206.github.io',
  base: process.env.SHIKI_BASE || '/',
  trailingSlash: 'always',
  integrations: [
    starlight({
      title: 'Kensa',
      description: 'JSON とフォームを同じ規則で検証する Shiki 用入力検証ライブラリ Kensa（検査）の公式ガイド',
      locales: { root: { label: '日本語', lang: 'ja' } },
      favicon: '/mark.svg',
      logo: { src: './public/mark.svg', alt: '' },
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/ks250206/kensa' }],
      customCss: ['./src/styles/theme.css'],
      expressiveCode: { shiki: { langs: [shiki] } },
      sidebar: [
        { label: 'ガイド', items: ['guide/start', 'guide/rules', 'guide/forms-and-json', 'guide/errors'] },
        { label: 'リファレンス', items: ['reference/api'] },
      ],
    }),
  ],
})
