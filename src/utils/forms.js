// aria props for an input that may have an error (pairs with <Field> in FormModal)
export const invalidProps = (id, error) => error
  ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` }
  : {};
