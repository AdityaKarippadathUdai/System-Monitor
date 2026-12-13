import { defineConfig } from 'vitepress';
import { withMermaid } from 'vitepress-plugin-mermaid';

const REPO_URL = 'https://github.com/AdityaKarippadathUdai/System-Monitor';

export default withMermaid(
  defineConfig({
    lang: 'en-US',
    title: 'SysMon Pro',
    description:
      'Cross-platform hardware telemetry, process monitor, desktop overlay, and 10-phase network diagnostics suite for Linux and Windows.',
    base: '/System-Monitor/',
    cleanUrls: true,
    lastUpdated: true,
    ignoreDeadLinks: false,

    head: [
      ['link', { rel: 'icon', type: 'image/png', href: '/System-Monitor/images/favicon-32x32.png' }],
      ['meta', { name: 'theme-color', content: '#3b82f6' }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:title', content: 'SysMon Pro Documentation' }],
      [
        'meta',
        {
          property: 'og:description',
          content:
            'Official documentation for SysMon Pro — Tauri v2 + Rust + React 19 system telemetry and network diagnostics for Linux and Windows.',
        },
      ],
    ],

    themeConfig: {
      logo: '/images/logo.png',
      siteTitle: 'SysMon Pro',

      search: {
        provider: 'local',
        options: {
          detailedView: true,
        },
      },

      outline: {
        level: [2, 3],
        label: 'On this page',
      },

      editLink: {
        pattern: `${REPO_URL}/edit/main/docs/:path`,
        text: 'Edit this page on GitHub',
      },

      lastUpdated: {
        text: 'Last updated',
      },

      socialLinks: [{ icon: 'github', link: REPO_URL }],

      footer: {
        message: 'Released under the MIT License. Honest telemetry without fabricated sensors.',
        copyright: 'Copyright © 2026 Aditya Karippadath Udai — SysMon Pro v1.3.0',
      },

      nav: [
        { text: 'Guide', link: '/getting-started/introduction', activeMatch: '/getting-started/' },
        { text: 'Features', link: '/features/overview', activeMatch: '/features/' },
        { text: 'Platforms', link: '/platforms/linux', activeMatch: '/platforms/' },
        { text: 'Architecture', link: '/architecture/overview', activeMatch: '/architecture/' },
        { text: 'Development', link: '/development/setup', activeMatch: '/development/' },
        {
          text: 'More',
          items: [
            { text: 'Common Issues', link: '/troubleshooting/common-issues' },
            { text: 'Platform Issues', link: '/troubleshooting/platform-issues' },
            { text: 'FAQ', link: '/faq' },
            { text: 'Changelog', link: '/changelog' },
            { text: 'License', link: '/license' },
          ],
        },
      ],

      sidebar: [
        {
          text: 'Getting Started',
          collapsed: false,
          items: [
            { text: 'Introduction', link: '/getting-started/introduction' },
            { text: 'Installation', link: '/getting-started/installation' },
            { text: 'System Requirements', link: '/getting-started/system-requirements' },
            { text: 'First Launch & Modes', link: '/getting-started/first-launch' },
          ],
        },
        {
          text: 'Features',
          collapsed: false,
          items: [
            { text: 'Overview', link: '/features/overview' },
            { text: 'CPU Monitoring', link: '/features/cpu-monitoring' },
            { text: 'Memory Monitoring', link: '/features/memory-monitoring' },
            { text: 'GPU Monitoring', link: '/features/gpu-monitoring' },
            { text: 'Disk Monitoring', link: '/features/disk-monitoring' },
            { text: 'Network Diagnostics (10 Phases)', link: '/features/network-monitoring' },
            { text: 'Processes, Desktop, Gaming & Settings', link: '/features/other-features' },
          ],
        },
        {
          text: 'Platforms',
          collapsed: false,
          items: [
            { text: 'Linux Overview', link: '/platforms/linux' },
            { text: 'Ubuntu & Debian', link: '/platforms/ubuntu' },
            { text: 'Arch Linux', link: '/platforms/arch-linux' },
            { text: 'Windows 10 / 11', link: '/platforms/windows' },
          ],
        },
        {
          text: 'Architecture',
          collapsed: false,
          items: [
            { text: 'System Architecture Overview', link: '/architecture/overview' },
            { text: 'Frontend (React 19 + Zustand)', link: '/architecture/frontend' },
            { text: 'Backend (Rust + Express)', link: '/architecture/backend' },
            { text: 'Telemetry & IPC Data Flow', link: '/architecture/data-flow' },
            { text: 'Project Directory Structure', link: '/architecture/project-structure' },
          ],
        },
        {
          text: 'Development',
          collapsed: true,
          items: [
            { text: 'Local Setup', link: '/development/setup' },
            { text: 'Building Native Packages', link: '/development/build' },
            { text: 'Testing & Verification', link: '/development/testing' },
            { text: 'Contributing Guidelines', link: '/development/contributing' },
          ],
        },
        {
          text: 'Troubleshooting & Reference',
          collapsed: true,
          items: [
            { text: 'Common Issues', link: '/troubleshooting/common-issues' },
            { text: 'Platform-Specific Issues', link: '/troubleshooting/platform-issues' },
            { text: 'FAQ', link: '/faq' },
            { text: 'Changelog', link: '/changelog' },
            { text: 'License (MIT)', link: '/license' },
          ],
        },
      ],
    },

    mermaid: {
      securityLevel: 'loose',
    },
  }),
);
