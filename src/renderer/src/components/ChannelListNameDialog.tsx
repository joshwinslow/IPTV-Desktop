import { useState } from 'react'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  /** Pre-filled name when renaming; empty for create. */
  initialName?: string
  onSubmit: (name: string) => void
}

/** Small name-entry modal shared by "New Channel List" and "Rename". */
export default function ChannelListNameDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initialName = '',
  onSubmit
}: Props): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Radix unmounts the content on close, so mounting the form inside
            it gives a fresh field (seeded from initialName) on every open. */}
        <NameForm
          title={title}
          submitLabel={submitLabel}
          initialName={initialName}
          onSubmit={onSubmit}
          close={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function NameForm({
  title,
  submitLabel,
  initialName,
  onSubmit,
  close
}: {
  title: string
  submitLabel: string
  initialName: string
  onSubmit: (name: string) => void
  close: () => void
}): React.JSX.Element {
  const [name, setName] = useState(initialName)
  const trimmed = name.trim()

  const submit = (): void => {
    if (!trimmed) return
    onSubmit(trimmed)
    close()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <Input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="List name"
        aria-label="List name"
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit()
        }}
      />
      <DialogFooter>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button disabled={!trimmed} onClick={submit}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </>
  )
}
