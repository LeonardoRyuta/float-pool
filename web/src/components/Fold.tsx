// One way to put detail a click away.
import type { ReactNode } from "react";

export function Fold({ title, id, open, children }: { title: ReactNode; id?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" data-testid={id} open={open}>
      <summary>{title}</summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
