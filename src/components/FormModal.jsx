import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { FiX, FiCheck } from 'react-icons/fi';

/* One modal for every create/edit form in the admin area.

   - Rendered into <body>, so an animated (transformed) parent can never
     shift or clip it.
   - Opens with focus on the first field; Escape or Cancel closes it.
   - While `busy` (saving or uploading) it cannot be closed and the submit
     button is disabled, so a record is never saved twice.
   - A click on the backdrop does nothing: typed changes are never lost by
     accident. It closes only after a save or an intentional cancel.

   Wrap it in <AnimatePresence> for the exit animation. */
export default function FormModal({
  title, subtitle, onClose, onSubmit, busy = false,
  submitLabel = 'Save changes', busyLabel = 'Saving…', submitIcon = <FiCheck />,
  submitDisabled = false, wide = false, children,
}) {
  const titleId = useId();
  const formRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => { onCloseRef.current = onClose; busyRef.current = busy; });

  useEffect(() => {
    const first = formRef.current?.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
    first?.focus({ preventScroll: true });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      // A confirm dialog opened on top handles its own Escape
      if (e.key === 'Escape' && !busyRef.current && !document.querySelector('dialog[open]')) onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const submit = (e) => {
    e.preventDefault();
    if (busy || submitDisabled) return;
    onSubmit(e);
  };

  return createPortal(
    <motion.div
      className="modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <motion.form
        ref={formRef}
        className={`modal-box form-modal${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy || undefined}
        noValidate
        onSubmit={submit}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="modal-header">
          <div className="modal-header-text">
            <h2 className="modal-title" id={titleId}>{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={onClose} disabled={busy} aria-label="Close">
            <FiX />
          </button>
        </div>

        <div className="modal-body form-modal-body">{children}</div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || submitDisabled}>
            {busy ? <><span className="spinner" /> {busyLabel}</> : <>{submitIcon} {submitLabel}</>}
          </button>
        </div>
      </motion.form>
    </motion.div>,
    document.body,
  );
}

/* A labelled field with an inline validation message */
export function Field({ id, label, required, error, hint, children }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>{label}{required && <span className="form-required" aria-hidden="true"> *</span>}</label>
      {children}
      {hint && !error && <p className="form-hint" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="form-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}
