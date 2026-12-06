export function SheetBackdrop({ onClose }: { onClose: () => void }) {
  // A plain pointer target cannot be focused by tab, pointer, or the modal's focus trap.
  return <div aria-hidden="true" style={{ position: 'absolute', inset: 0 }} onMouseDown={event => event.preventDefault()} onClick={onClose} />;
}
