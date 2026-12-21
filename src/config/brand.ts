/**
 * The application's identity, in one place. ECCM Workspace is the product; Liturgy Planning,
 * Worship Planning and the rest are modules inside it and keep their own names.
 * index.html and public/site.webmanifest repeat these values because they are read before
 * any script runs: change them together.
 */
export const APP_NAME = 'ECCM Workspace'
export const ORGANIZATION = 'ECC Manila'
export const APP_DESCRIPTION = 'A centralized ministry planning and coordination platform for ECC Manila.'
export const PRODUCTION_URL = 'https://eccm-workspace.vercel.app'

/** Brand artwork from ECCM-Workspace-Brand/04-app-assets, served from public/brand. */
const brand = (file: string) => `${import.meta.env.BASE_URL}brand/${file}`

export const BRAND_ART = {
  /** Logo and wordmark side by side, for 32 px tall navigation rows. */
  sidebar: {
    light: { src: brand('sidebar-header_on-light@2x.png'), srcSet: `${brand('sidebar-header_on-light@2x.png')} 2x, ${brand('sidebar-header_on-light@3x.png')} 3x`, width: 179, height: 32 },
    dark: { src: brand('sidebar-header_on-dark@2x.png'), srcSet: `${brand('sidebar-header_on-dark@2x.png')} 2x, ${brand('sidebar-header_on-dark@3x.png')} 3x`, width: 176, height: 32 },
  },
  /** Logo above the wordmark, for sign-in and startup. */
  stacked: {
    light: { src: brand('login-logo_on-light@2x.png'), srcSet: `${brand('login-logo_on-light@2x.png')} 2x`, width: 164, height: 160 },
    dark: { src: brand('login-logo_on-dark@2x.png'), srcSet: `${brand('login-logo_on-dark@2x.png')} 2x`, width: 164, height: 160 },
  },
} as const
