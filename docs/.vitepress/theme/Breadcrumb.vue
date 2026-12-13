<script setup lang="ts">
import { computed } from 'vue';
import { useData, withBase } from 'vitepress';

const { page, frontmatter } = useData();

const sectionLabels: Record<string, string> = {
  'getting-started': 'Getting Started',
  features: 'Features',
  platforms: 'Platforms',
  architecture: 'Architecture',
  development: 'Development',
  troubleshooting: 'Troubleshooting',
};

const crumbs = computed(() => {
  const rel = page.value.relativePath.replace(/\.md$/, '');
  if (!rel || rel === 'index' || frontmatter.value.layout === 'home') {
    return [];
  }

  const parts = rel.split('/');
  const items: Array<{ label: string; link?: string }> = [
    { label: 'Docs', link: withBase('/') },
  ];

  if (parts.length > 1) {
    const dir = parts[0];
    items.push({
      label: sectionLabels[dir] || dir,
      link: dir === 'features' ? withBase('/features/overview') : dir === 'architecture' ? withBase('/architecture/overview') : undefined,
    });
  }

  items.push({
    label: page.value.title || parts[parts.length - 1],
  });

  return items;
});
</script>

<template>
  <nav v-if="crumbs.length > 0" class="sysmon-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li v-for="(item, idx) in crumbs" :key="item.label">
        <span v-if="idx > 0" class="sep" aria-hidden="true">/</span>
        <a v-if="item.link" :href="item.link">{{ item.label }}</a>
        <span v-else class="current">{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>
