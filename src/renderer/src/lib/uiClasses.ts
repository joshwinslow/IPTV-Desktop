// Class strings shared verbatim by several screens. They live in one place so
// the five-step responsive sizing (see CLAUDE.md "Responsive design") can't
// drift between copies of what is meant to be the same element.

/** Filled pill button for a screen's single primary action (empty states, first-run setup). */
export const primaryCtaClass =
  'px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary-fill text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity'

/** Horizontal + bottom padding for a page's body below the breadcrumb row. */
export const pageBodyPaddingClass =
  'px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8'

/** Responsive grid for category / channel / list cards. */
export const cardGridClass =
  'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5'
