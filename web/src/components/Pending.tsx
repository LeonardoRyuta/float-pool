/** A wait that names the step and how long it usually takes. */
export function Pending({ step, usual }: { step: string; usual?: string }) {
  return (
    <span className="pending" data-testid="pending-state" role="status">
      <span className="spinner" aria-hidden="true" />
      {step}
      {usual && <small> (usually {usual})</small>}
    </span>
  );
}
