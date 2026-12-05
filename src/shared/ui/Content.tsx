import type { ReactNode, RefObject } from 'react'

export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="heading"><h2>{title}</h2>{children}</div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

export function PageHeading({ title, description, headingRef, children }: {
  title: string; description?: string; headingRef: RefObject<HTMLHeadingElement | null>; children?: ReactNode
}) {
  return <div className="page-heading">
    <div><h1 ref={headingRef} tabIndex={-1}>{title}</h1>{description && <p>{description}</p>}</div>
    {children}
  </div>
}
