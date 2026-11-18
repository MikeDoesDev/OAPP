/** Inline error banner, announced to screen readers. */

export function ErrorMessage({message}: {message: string}) {
  return (
    <p className="notice error" role="alert">
      {message}
    </p>
  );
}
