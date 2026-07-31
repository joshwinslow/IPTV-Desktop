import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import SourceForm, { type SourceFormValues } from '@renderer/components/SourceForm'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  /** Pre-filled values when editing; empty fields for create. */
  initialValues?: SourceFormValues
  onSubmit: (values: SourceFormValues) => Promise<void>
}

/** Add/Edit Source modal shared by the Settings source manager. */
export default function SourceEditorDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  initialValues,
  onSubmit
}: Props): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        {/* Radix unmounts the content on close, so mounting the form inside
            it gives fresh fields (seeded from initialValues) on every open. */}
        <SourceForm
          header={
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
          }
          initialValues={initialValues}
          onSubmit={async (values) => {
            await onSubmit(values)
            onOpenChange(false)
          }}
          footer={({ submitting }) => (
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Connecting…' : submitLabel}
              </Button>
            </DialogFooter>
          )}
        />
      </DialogContent>
    </Dialog>
  )
}
