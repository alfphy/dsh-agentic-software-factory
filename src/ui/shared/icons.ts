import { createElement, type CSSProperties } from 'react'

export interface BrandIconProps {
  size?: number
  active?: boolean
}

const iconStyle: CSSProperties = { display: 'block' }

/** The plugin mark: a small factory over a baseline. */
export function BrandIcon(props: BrandIconProps) {
  const size = props.size ?? 20
  const active = props.active === true

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: active ? 1.9 : 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', { d: 'M2.5 20h19' }),
    createElement('path', { d: 'M4 20V10l4.5 2.5V10L13 12.5V7h5v13' }),
    createElement('path', { d: 'M15.5 7V4.5h2.5V7' }),
    createElement('circle', { cx: 7.5, cy: 16, r: 0.9, fill: 'currentColor', stroke: 'none' }),
    createElement('circle', { cx: 11, cy: 16, r: 0.9, fill: 'currentColor', stroke: 'none' }),
    createElement('circle', { cx: 14.5, cy: 16, r: 0.9, fill: 'currentColor', stroke: 'none' }),
  )
}

export interface IconProps {
  size?: number
}

function sizeOf(props: IconProps): number {
  return props.size ?? 16
}

export function FolderIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 20 20',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', {
      d: 'M2.75 6.25A1.75 1.75 0 0 1 4.5 4.5h3.6l1.6 1.75h5.8a1.75 1.75 0 0 1 1.75 1.75v5.5a1.75 1.75 0 0 1-1.75 1.75h-11A1.75 1.75 0 0 1 2.75 13.5Z',
    }),
  )
}

export function ChevronIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 12 12',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', { d: 'M3 4.5 6 7.5 9 4.5' }),
  )
}

export function WorkItemsIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', { d: 'M9 6h11M9 12h11M9 18h11' }),
    createElement('circle', { cx: 4, cy: 6, r: 1, fill: 'currentColor', stroke: 'none' }),
    createElement('circle', { cx: 4, cy: 12, r: 1, fill: 'currentColor', stroke: 'none' }),
    createElement('circle', { cx: 4, cy: 18, r: 1, fill: 'currentColor', stroke: 'none' }),
  )
}

export function RunsIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('circle', { cx: 12, cy: 12, r: 9 }),
    createElement('path', { d: 'm10 8.5 5 3.5-5 3.5z' }),
  )
}

export function CheckIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 12 12',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', { d: 'm2.4 6.2 2.3 2.2 4.9-4.8' }),
  )
}

export function CloseIcon(props: IconProps) {
  const size = sizeOf(props)

  return createElement(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: iconStyle,
    },
    createElement('path', { d: 'M3.5 3.5l9 9M12.5 3.5l-9 9' }),
  )
}
