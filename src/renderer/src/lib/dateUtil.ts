// A shared formatter instance — toLocaleTimeString constructs a new
// Intl.DateTimeFormat on every call, which is far too slow for the EPG grid
// where thousands of program cells format their start/end times per render.
const shortTimeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true
})

// Takes a unix timestamp (seconds) rather than a Date so callers formatting
// straight from EPG program data (start_timestamp/stop_timestamp) don't need
// to allocate a Date first — Intl.DateTimeFormat#format accepts an epoch-ms
// number directly.
export const buildShortDate = (epochSeconds: number): string => {
  return shortTimeFormat.format(epochSeconds * 1000)
}
