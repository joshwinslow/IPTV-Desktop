// A shared formatter instance — toLocaleTimeString constructs a new
// Intl.DateTimeFormat on every call, which is far too slow for the EPG grid
// where thousands of program cells format their start/end times per render.
const shortTimeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true
})

export const buildShortDate = (date: Date): string => {
  return shortTimeFormat.format(date)
}
