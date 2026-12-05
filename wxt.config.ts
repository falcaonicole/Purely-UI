import { defineConfig } from 'wxt';

/**
 * WXT configuration for Chrome (MV3) and Safari (MV3 / Safari Web Extension).
 * @see https://wxt.dev/api/config.html
 */
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],

  manifest: ({ browser }) => {
    const isSafari = browser === 'safari';

    // Base permissions supported by both Chrome and Safari
    const permissions = ['storage', 'activeTab', 'tabs'];

    // Chrome supports the native Side Panel API; Safari does not support `sidePanel`
    if (!isSafari) {
      permissions.push('sidePanel');
    }

    return {
      name: '__MSG_extName__',
      short_name: 'Purely UI',
      description: '__MSG_extDescription__',
      default_locale: 'en',
      permissions,
      host_permissions: ['https://*/*', 'http://*/*'],
      icons: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        96: 'icon/96.png',
        128: 'icon/128.png',
      },
      action: {
        default_title: 'Purely UI',
        default_icon: {
          16: 'icon/16.png',
          32: 'icon/32.png',
          48: 'icon/48.png',
        },
      },
      // Safari Web Extension converter expects standard CSP without unsafe-eval
      content_security_policy: {
        extension_pages: "script-src 'self'; object-src 'self';",
      },
    };
  },

  vite: () => ({
    build: {
      sourcemap: process.env.NODE_ENV !== 'production',
      target: ['chrome120', 'safari16'],
    },
  }),
});
