// The drawn parts of the look: the name of the product, its sign, and the shape behind the word "sealed".

/** A closed envelope. Decoration: the word beside it is the name. */
export const Mark = () => (
  <svg viewBox="0 0 28 20" aria-hidden="true">
    <path fill="none" stroke="currentColor" strokeWidth="2" d="M1 1h26v18H1zM1 1l13 10L27 1" />
  </svg>
);

export const Wordmark = () => <><Mark />Float</>;

/** The security envelope: its flap, and the window that would show what is inside. */
export const SealShape = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
    <path fill="currentColor" fillRule="evenodd" d="M.6 2h14.8L8 7ZM0 3.5l8 5.4 8-5.4V14H0ZM2 9.6v2.4h5.5V9.6Z" />
  </svg>
);
