import { useCallback, useEffect, useRef, useState } from 'react'
import { sendHeartbeat } from '../services/api.js'

const DEFAULT_POLL_MS = 5000
const HEARTBEAT_MS = 30000
const RECONNECTED_FLASH_MS = 2800

function readInitialOnlineState() {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

function usePollInterval(enabled, intervalMs, runSync) {
  useEffect(() => {
    if (!enabled) return undefined
    void runSync()
    // Why: Always clear the 5-second polling interval on unmount to prevent duplicate requests and memory leaks.
    const pollId = window.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void runSync()
      }
    }, intervalMs)
    return () => window.clearInterval(pollId)
  }, [enabled, intervalMs, runSync])
}

function useReachabilityHeartbeat(enabled, sendPings) {
  useEffect(() => {
    if (!enabled || !sendPings) return undefined
    const ping = () => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void sendHeartbeat({ suppressToast: true }).catch(() => {})
      }
    }
    ping()
    const pingId = window.setInterval(ping, HEARTBEAT_MS)
    // Why: Clear heartbeat interval on unmount or sign-out so inactive tabs stop sending reachability pings.
    return () => window.clearInterval(pingId)
  }, [enabled, sendPings])
}

function useNetworkReconnectSync(enabled, runSync) {
  const [isOnline, setIsOnline] = useState(readInitialOnlineState)
  const [justReconnected, setJustReconnected] = useState(false)

  useEffect(() => {
    if (!enabled) return undefined
    let reconnectTimerId = null

    // Why: Listen to browser offline/online transitions so corridor Wi-Fi dead zones re-sync queues instantly.
    const handleOffline = () => {
      setIsOnline(false)
      setJustReconnected(false)
    }
    const handleOnline = () => {
      setIsOnline(true)
      setJustReconnected(true)
      void runSync()
      if (reconnectTimerId) window.clearTimeout(reconnectTimerId)
      reconnectTimerId = window.setTimeout(() => setJustReconnected(false), RECONNECTED_FLASH_MS)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)
    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
      if (reconnectTimerId) window.clearTimeout(reconnectTimerId)
    }
  }, [enabled, runSync])

  return { isOnline, justReconnected }
}

/**
 * Polls live data every 5s, sends reachability heartbeats, and re-syncs immediately
 * after corridor Wi-Fi drops and reconnects.
 */
export function useLivePolling(fetchCallback, { enabled = true, intervalMs = DEFAULT_POLL_MS, sendPings = true } = {}) {
  const [isSyncing, setIsSyncing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  const fetchRef = useRef(fetchCallback)
  const isMountedRef = useRef(true)
  fetchRef.current = fetchCallback

  useEffect(() => {
    isMountedRef.current = true
    return () => { isMountedRef.current = false }
  }, [])

  const runSync = useCallback(async () => {
    if (!enabled || !isMountedRef.current) return
    setIsSyncing(true)
    try {
      await fetchRef.current()
      if (isMountedRef.current) setLastSyncedAt(new Date().toISOString())
    } catch {
      // Errors are surfaced by api.js / caller without crashing the polling loop.
    } finally {
      if (isMountedRef.current) setIsSyncing(false)
    }
  }, [enabled])

  usePollInterval(enabled, intervalMs, runSync)
  useReachabilityHeartbeat(enabled, sendPings)
  const { isOnline, justReconnected } = useNetworkReconnectSync(enabled, runSync)

  return { isOnline, isSyncing, justReconnected, lastSyncedAt, refreshNow: runSync }
}
