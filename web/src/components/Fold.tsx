// One way to put detail a click away. The recording opens every fold, so that a beat never has to hunt for its panel.
import type { ReactNode } from "react";
import { captureMode } from "../app/env";

export function Fold({ title, id, open, children }: { title: ReactNode; id?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="fold" data-testid={id} open={open || captureMode()}>
      <summary>{title}</summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
