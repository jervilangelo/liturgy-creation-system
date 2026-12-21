import { APP_NAME, BRAND_ART } from '../config/brand'

/**
 * The ECCM Workspace lockup. Both variants are in the page and the active appearance shows one:
 * on dark surfaces the official logo always sits on its warm-white plate (brand guideline).
 * The size comes from CSS height with width auto, so the artwork keeps its proportions.
 */
export function BrandLogo({ variant, className = '' }: { variant: keyof typeof BRAND_ART; className?: string }) {
  const art = BRAND_ART[variant]
  return (
    <span role="img" aria-label={APP_NAME} className={`brand-logo brand-${variant} ${className}`}>
      {(['light', 'dark'] as const).map((tone) => (
        <img
          key={tone}
          className={`brand-on-${tone}`}
          src={art[tone].src}
          srcSet={art[tone].srcSet}
          width={art[tone].width}
          height={art[tone].height}
          alt=""
          draggable={false}
        />
      ))}
    </span>
  )
}
