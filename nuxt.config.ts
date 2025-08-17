export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  components : true,
  ssr:false,
  pages:true,
  postcss: {
    plugins: {
      autoprefixer: {},
    },
  },
})
