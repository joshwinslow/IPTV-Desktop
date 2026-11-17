import { promises as fs } from 'fs'

// Writes to a sibling temp file and renames it over the target. A rename
// within one directory is atomic, so a crash or power loss mid-write leaves
// either the old file or the new one — never a truncated mix. That matters
// most for credentials.enc, where a corrupt blob is indistinguishable from
// "no sources" and would drop the user back to first-run setup.
//
// The temp name is unique per write, so two overlapping writes to the same
// target can never write into (or rename away) each other's temp file.
let counter = 0

export async function writeFileAtomic(path: string, data: string | Buffer): Promise<void> {
  const tmp = `${path}.${process.pid}.${Date.now()}.${counter++}.tmp`
  try {
    await fs.writeFile(tmp, data)
    await fs.rename(tmp, path)
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw err
  }
}
