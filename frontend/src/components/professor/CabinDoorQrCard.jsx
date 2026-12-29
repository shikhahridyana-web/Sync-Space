import { Copy, ExternalLink, Printer } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Link } from 'react-router-dom'
import { useToast } from '../../context/ToastContext.jsx'

async function copyDoorUrl(url, showToast) {
  try {
    await navigator.clipboard.writeText(url)
    showToast('Door QR link copied to clipboard.', 'success')
  } catch {
    showToast('Copy failed — copy the link manually below.', 'warning')
  }
}

function QrActionButtons({ cabinUrl, profId }) {
  const { showToast } = useToast()
  return (
    <div className="print-hide flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-light-primary px-3 font-label text-label-sm text-light-on-primary hover:bg-light-primary-hover dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-hover"
        >
          <Printer className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Print QR
        </button>
        <button
          type="button"
          onClick={() => void copyDoorUrl(cabinUrl, showToast)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-light-border-strong bg-light-surface px-3 font-label text-label-sm text-light-primary hover:bg-light-surface-subtle dark:border-dark-border-strong dark:bg-dark-surface dark:text-dark-primary dark:hover:bg-dark-surface-subtle"
        >
          <Copy className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Copy Link
        </button>
      </div>
      <Link
        to={`/cabin/${profId}`}
        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md font-label text-label-sm text-light-primary hover:underline dark:text-dark-primary"
      >
        <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Preview Public Cabin Page
      </Link>
    </div>
  )
}

/**
 * Printable Cabin Door QR card (P7) backed by qrcode.react QRCodeSVG.
 */
export function CabinDoorQrCard({ user }) {
  const profId = user?.id
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const cabinUrl = `${origin}/cabin/${profId}`

  return (
    <section
      id="printable-door-qr"
      className="flex flex-col gap-3 rounded-lg border border-light-border-subtle bg-light-surface p-4 dark:border-dark-border-subtle dark:bg-dark-surface"
    >
      <div className="min-w-0">
        <h2 className="font-title text-title-sm text-light-text-primary dark:text-dark-text-primary">
          Printable Cabin Door QR
        </h2>
        <p className="font-body text-body-sm text-light-text-secondary dark:text-dark-text-secondary">
          Students scan outside your door for read-only live status—no login needed.
        </p>
      </div>
      {/* Why: Lock QR container and bgColor to pure #FFFFFF even in Dark Mode so camera scanners read the quiet zone. */}
      <div className="flex flex-col items-center gap-2 rounded-md border border-light-border-subtle bg-white p-4 text-center">
        <QRCodeSVG
          value={cabinUrl}
          size={168}
          level="Q"
          marginSize={4}
          bgColor="#FFFFFF"
          fgColor="#102B2F"
          title={`Cabin Door QR for ${user?.full_name || 'Faculty'}`}
        />
        <p className="font-title text-title-sm text-[#102B2F]">{user?.full_name}</p>
        <p className="font-mono text-mono-code text-[#416166]">
          Cabin {user?.cabin_number || 'TBD'} · SyncSpace Door View
        </p>
        <p className="font-mono max-w-full break-all text-[11px] text-[#6F8B8F]">{cabinUrl}</p>
      </div>
      <QrActionButtons cabinUrl={cabinUrl} profId={profId} />
    </section>
  )
}
