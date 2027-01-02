import { useId, type ReactNode } from 'react';

/** One titled block of a page, with a button beside the title and a line under the content. */
export function Block({ title, action, foot, children }: { title: string; action?: ReactNode; foot?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="flight-block" aria-labelledby={id}>
      <header><h4 id={id}>{title}</h4>{action}</header>
      {children}
      {foot && <p className="flight-foot">{foot}</p>}
    </section>
  );
}
