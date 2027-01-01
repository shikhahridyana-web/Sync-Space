import { Loader2, Plus, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { bulkUploadTimetables } from '../../services/api.js'
import {
  BLOCK_TYPE_OPTIONS,
  DAY_OPTIONS,
  SAMPLE_TIMETABLE_BLOCKS,
  createEmptyTimetableRow,
  parseTimetableCsv,
  parseTimetableJson,
  toHm,
  toHms,
} from '../../utils/adminFormatters.js'
import { GuardrailNotice } from '../common/GuardrailNotice.jsx'

const INPUT_CLASS =
  'min-h-[44px] min-w-0 w-full rounded-md border border-light-border-subtle bg-light-surface px-2.5 font-body text-body-sm text-light-text-primary focus:border-light-primary focus:ring-2 focus:ring-light-primary-subtle focus:outline-none dark:border-dark-border-subtle dark:bg-dark-surface dark:text-dark-text-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary-subtle'

function RowHeader({ index, onRemove }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-mono text-mono-code text-light-text-secondary dark:text-dark-text-secondary">
        Block #{index + 1}
      </span>
      <button
        type="button"
        onClick={() => onRemove(index)}
        aria-label={`Remove timetable block ${index + 1}`}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-light-destructive hover:bg-light-destructive-subtle dark:text-dark-accent-warm-fg dark:hover:bg-dark-destructive-subtle"
      >
        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  )
}

function CourseRoomFields({ row, index, onUpdate }) {
  return (
    /* Why: Allocate wider share to Block Title with a concise placeholder so 375px viewports never clip mid-letter. */
    <div className="grid grid-cols-[1.5fr_1fr] gap-2">
      <input
        id={`bulk-title-${index}`}
        name={`title_${index}`}
        type="text"
        aria-label="Block title"
        placeholder="Course / Title"
        value={row.title}
        onChange={(e) => onUpdate('title', e.target.value)}
        className={INPUT_CLASS}
      />
      <input
        id={`bulk-room-${index}`}
        name={`room_${index}`}
        type="text"
        aria-label="Room or cabin"
        placeholder="AB1-312"
        value={row.room}
        onChange={(e) => onUpdate('room', e.target.value)}
        className={INPUT_CLASS}
      />
    </div>
  )
}

function DayTypeFields({ row, index, onUpdate }) {
  const hasValidDow = Number.isInteger(row.day_of_week) && row.day_of_week >= 0 && row.day_of_week <= 6
  return (
    <div className="grid grid-cols-2 gap-2">
      <select
        id={`bulk-day-${index}`}
        name={`day_of_week_${index}`}
        aria-label="Day of week"
        value={hasValidDow ? row.day_of_week : ''}
        onChange={(e) => onUpdate('day_of_week', e.target.value === '' ? null : Number(e.target.value))}
        className={INPUT_CLASS}
      >
        {!hasValidDow && <option value="">Invalid day</option>}
        {DAY_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      <select
        id={`bulk-type-${index}`}
        name={`block_type_${index}`}
        aria-label="Block type"
        value={row.block_type}
        onChange={(e) => onUpdate('block_type', e.target.value)}
        className={INPUT_CLASS}
      >
        {BLOCK_TYPE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}

function TimeRangeFields({ row, index, onUpdate }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <input
        id={`bulk-start-${index}`}
        name={`start_time_${index}`}
        type="time"
        aria-label="Start time"
        value={toHm(row.start_time)}
        onChange={(e) => onUpdate('start_time', toHms(e.target.value))}
        className={`${INPUT_CLASS} font-mono`}
      />
      <input
        id={`bulk-end-${index}`}
        name={`end_time_${index}`}
        type="time"
        aria-label="End time"
        value={toHm(row.end_time)}
        onChange={(e) => onUpdate('end_time', toHms(e.target.value))}
        className={`${INPUT_CLASS} font-mono`}
      />
    </div>
  )
}

function TimetableRowEditor({ row, index, onChange, onRemove }) {
  const onUpdate = (field, value) => onChange(index, { ...row, [field]: value })
  return (
    <div className="flex flex-col gap-2 rounded-md border border-light-border-subtle bg-light-surface-subtle p-3 dark:border-dark-border-subtle dark:bg-dark-surface-subtle">
      <RowHeader index={index} onRemove={onRemove} />
      <input
        id={`bulk-email-${index}`}
        name={`prof_email_${index}`}
        type="email"
        aria-label="Faculty email"
        placeholder="prof@syncspace.demo"
        value={row.prof_email}
        onChange={(e) => onUpdate('prof_email', e.target.value)}
        className={INPUT_CLASS}
      />
      <CourseRoomFields row={row} index={index} onUpdate={onUpdate} />
      <DayTypeFields row={row} index={index} onUpdate={onUpdate} />
      <TimeRangeFields row={row} index={index} onUpdate={onUpdate} />
    </div>
  )
}

// Why: Backend POST /api/admin/timetables/bulk returns TimetableConflictItem objects,
// while legacy or local checks may emit plain strings; normalize both before rendering.
function formatTimetableConflict(item) {
  if (typeof item === 'string') {
    return item
  }
  if (!item || typeof item !== 'object') {
    return 'Schedule conflict detected.'
  }
  if (item.message) {
    return item.message
  }
  const timeRange = `${toHm(item.start_time)}-${toHm(item.end_time)}`
  const parts = [item.prof_email, timeRange, item.room, item.reason].filter(Boolean)
  if (parts.length > 0) {
    return parts.join(' · ')
  }
  return 'Schedule conflict detected.'
}

function getConflictKey(item, idx) {
  if (item && typeof item === 'object') {
    return `${item.index ?? idx}-${item.prof_email || 'unknown'}-${item.start_time || ''}-${item.reason || idx}`
  }
  return `${idx}-${String(item)}`
}

function ValidationResultNotice({ result }) {
  if (!result) return null
  if (result.valid) {
    let label = `${result.checkedCount} block(s) validated · 0 conflicts found.`
    if (result.published) {
      label = `Published ${result.inserted_count} timetable block(s) with 0 conflicts.`
    }
    return <GuardrailNotice tone="info" title="Validation Passed">{label}</GuardrailNotice>
  }
  return (
    <GuardrailNotice tone="destructive" title={`${result.conflicts.length} Conflict(s) Found`}>
      <ul className="list-disc space-y-0.5 pl-4">
        {result.conflicts.slice(0, 5).map((item, idx) => (
          <li key={getConflictKey(item, idx)} className="break-words">
            {formatTimetableConflict(item)}
          </li>
        ))}
      </ul>
    </GuardrailNotice>
  )
}

function UploadDropzone({ fileInputRef, onFileSelected, onLoadSample }) {
  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={fileInputRef}
        id="bulk-timetable-file"
        name="timetable_file"
        type="file"
        accept=".csv,.json,text/csv,application/json"
        className="hidden"
        onChange={onFileSelected}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex min-h-[44px] w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-light-primary bg-light-surface-subtle p-4 text-center transition-colors hover:bg-light-primary-subtle/30 dark:border-dark-primary dark:bg-dark-surface-subtle dark:hover:bg-dark-primary-subtle/30"
      >
        <Upload className="h-5 w-5 text-light-primary dark:text-dark-primary" strokeWidth={1.75} />
        <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
          Upload CSV / JSON Timetable
        </span>
        <span className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Checks faculty & room overlaps before publishing
        </span>
      </button>
      <button
        type="button"
        onClick={onLoadSample}
        className="inline-flex min-h-[44px] items-center self-end px-2 font-label text-label-sm text-light-primary hover:underline dark:text-dark-primary"
      >
        Load Sample Blocks
      </button>
    </div>
  )
}

function BulkActionButtons({ rowCount, isBatchBusy, activeMode, onValidate, onPublish }) {
  // Why: Disable both batch actions when no rows exist or a bulk validation/publish request is in flight.
  const locked = rowCount === 0 || isBatchBusy
  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={locked}
        onClick={onValidate}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border-[1.5px] border-light-primary bg-light-surface px-3 font-label text-label-sm font-semibold text-light-primary hover:bg-light-primary-subtle/40 disabled:cursor-not-allowed disabled:opacity-55 dark:border-dark-primary dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-primary-subtle/40"
      >
        {isBatchBusy && activeMode === 'validate' && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
        Validate
      </button>
      <button
        type="button"
        disabled={locked}
        onClick={onPublish}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary hover:bg-light-primary-hover disabled:cursor-not-allowed disabled:opacity-55 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
      >
        {isBatchBusy && activeMode === 'publish' && <Loader2 className="h-4 w-4 animate-[spinLinear_900ms_linear_infinite]" />}
        Publish All
      </button>
    </div>
  )
}

function wrapRow(block, rowIdRef) {
  rowIdRef.current += 1
  return { _rowId: `row-${rowIdRef.current}`, ...block }
}

function stripRowIds(rows) {
  // Why: Strip client-only React list keys so POST /api/admin/timetables/bulk matches docs/API_SPEC.md verbatim.
  return rows.map(({ _rowId, ...payload }) => payload)
}

async function parseUploadedTimetableFile(file, rowIdRef) {
  const text = await file.text()
  const parsed = file.name.toLowerCase().endsWith('.json') ? parseTimetableJson(text) : parseTimetableCsv(text)
  return parsed.map((item) => wrapRow(item, rowIdRef))
}

function useBulkTimetableState(runWithLock, onPublished, showToast) {
  const rowIdRef = useRef(0)
  const [blocks, setBlocks] = useState(() => [wrapRow(createEmptyTimetableRow(), rowIdRef)])
  const [parseError, setParseError] = useState(null)
  const [validation, setValidation] = useState(null)
  const [activeMode, setActiveMode] = useState(null)

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    // Why: Reset input value so re-selecting the same edited CSV/JSON file still triggers onChange.
    event.target.value = ''
    if (!file) return
    setParseError(null)
    setValidation(null)
    try {
      const nextBlocks = await parseUploadedTimetableFile(file, rowIdRef)
      setBlocks(nextBlocks)
      showToast(`Loaded ${nextBlocks.length} timetable block(s) from ${file.name}.`, 'info')
    } catch (err) { setParseError(err.message || 'Could not parse uploaded file.') }
  }

  const handleSubmit = (validateOnly) => {
    setParseError(null)
    const payloadBlocks = stripRowIds(blocks)
    // Why: Share one 'bulk-timetable' lock so Validate and Publish All cannot race in the same frame.
    return runWithLock('bulk-timetable', async () => {
      setActiveMode(validateOnly ? 'validate' : 'publish')
      try {
        const res = await bulkUploadTimetables({ blocks: payloadBlocks, validate_only: validateOnly })
        setValidation({ ...res, checkedCount: payloadBlocks.length, published: !validateOnly && res.valid })
        if (!validateOnly && res.valid) {
          showToast(`Published ${res.inserted_count} timetable block(s).`, 'success')
          await onPublished()
        } else if (!res.valid) showToast(`Found ${res.conflicts.length} conflict(s). Review below.`, 'warning')
      } catch { /* Error toast handled centrally in ToastContext. */ } finally { setActiveMode(null) }
    })
  }

  return { rowIdRef, blocks, setBlocks, parseError, setParseError, validation, setValidation, activeMode, handleFileChange, handleSubmit }
}

function BlocksEditorList({ blocks, onChangeRow, onRemoveRow, onAddRow }) {
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((row, idx) => (
        <TimetableRowEditor key={row._rowId} row={row} index={idx} onChange={onChangeRow} onRemove={onRemoveRow} />
      ))}
      <button
        type="button"
        onClick={onAddRow}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-light-border-strong bg-light-surface font-label text-label-sm text-light-text-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-text-primary dark:hover:bg-dark-surface-subtle"
      >
        <Plus className="h-4 w-4" strokeWidth={1.75} />
        Add Block Row
      </button>
    </div>
  )
}

/**
 * Bulk Semester Timetable Upload & Structured Editor (AD2) matching POST /api/admin/timetables/bulk.
 */
export function BulkTimetableCard({ isActionPending, runWithLock, onPublished, showToast }) {
  const fileInputRef = useRef(null)
  const state = useBulkTimetableState(runWithLock, onPublished, showToast)
  const loadSample = () => {
    state.setBlocks(SAMPLE_TIMETABLE_BLOCKS.map((b) => wrapRow({ ...b }, state.rowIdRef)))
    state.setValidation(null)
    state.setParseError(null)
  }

  return (
    <section
      aria-label="Bulk semester timetable upload"
      className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-title text-title-sm truncate">Bulk Timetable Upload</h1>
        <span className="font-mono text-mono-code shrink-0 whitespace-nowrap rounded-full bg-light-surface-chrome px-2.5 py-0.5 dark:bg-dark-surface-chrome">
          CSV / JSON
        </span>
      </div>
      <UploadDropzone fileInputRef={fileInputRef} onFileSelected={state.handleFileChange} onLoadSample={loadSample} />
      {state.parseError && <GuardrailNotice tone="destructive" title="File Error">{state.parseError}</GuardrailNotice>}
      <BlocksEditorList
        blocks={state.blocks}
        onChangeRow={(i, next) => { state.setBlocks((prev) => prev.map((r, k) => (k === i ? next : r))); state.setValidation(null) }}
        onRemoveRow={(i) => { state.setBlocks((prev) => prev.filter((_, k) => k !== i)); state.setValidation(null) }}
        onAddRow={() => { state.setBlocks((prev) => [...prev, wrapRow(createEmptyTimetableRow(), state.rowIdRef)]); state.setValidation(null) }}
      />
      <ValidationResultNotice result={state.validation} />
      <BulkActionButtons
        rowCount={state.blocks.length}
        isBatchBusy={isActionPending('bulk-timetable')}
        activeMode={state.activeMode}
        onValidate={() => void state.handleSubmit(true)}
        onPublish={() => void state.handleSubmit(false)}
      />
    </section>
  )
}
