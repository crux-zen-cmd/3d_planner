import { type MouseEventHandler } from 'react'
import { Link } from 'react-router-dom'

export function Brand({ onClick, to = '/' }: { onClick?: MouseEventHandler<HTMLAnchorElement>; to?: string }) {
  return (
    <Link className="rf-brand" onClick={onClick} to={to} aria-label="Home Decor Home">
      <img className="rf-brand-icon" src="/assets/app_icon.png" alt="" aria-hidden="true" />
      Home Decor
    </Link>
  )
}
