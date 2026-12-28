<template>
  <div>
    <!-- injects the <link rel="manifest"> — without it the PWA is never installable -->
    <NuxtPwaManifest />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>

<script setup lang="ts">
// A self-referential canonical on every page: search engines get one declared
// URL per route (og:url alone isn't a canonical). Trailing slashes are trimmed:
// /about and /about/ both answer (scripts/flat-pages.mjs), /about is the address.
const route = useRoute()
useHead({
  link: [{
    rel: 'canonical',
    href: computed(() => `${SITE_URL}${route.path.replace(/\/+$/, '') || '/'}`)
  }]
})

// apply the manual "reduce motion" preference across every route (default and
// lvOS desktop layouts alike)
useReduceMotion()
</script>
