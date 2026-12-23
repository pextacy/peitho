import type { ReactNode } from "react";

/** Every page but the front one: what it is on the left, what to do on the right, in line with the header's edges. */
export function Screen({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <section className="screen">
      <header>
        <h1>{title}</h1>
        {intro}
      </header>
      {children && <div className="screen-body">{children}</div>}
    </section>
  );
}
