import { PURPOSE_STYLE_MAP, getPurposeLabel } from '../../utils/studentFormatters.js'

/**
 * Displays a visit purpose tag matching docs/API_SPEC.md enums plus optional Group of N suffix.
 */
export function PurposeGroupTag({ purpose, groupSize = 1 }) {
  const styleClass = PURPOSE_STYLE_MAP[purpose] || PURPOSE_STYLE_MAP.OTHER
  const label = getPurposeLabel(purpose)
  const numericSize = Number(groupSize) || 1
  const text = numericSize > 1 ? `${label} · Group of ${numericSize}` : label

  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-1 font-label text-label-sm ${styleClass}`}
    >
      <span className="truncate">{text}</span>
    </span>
  )
}
