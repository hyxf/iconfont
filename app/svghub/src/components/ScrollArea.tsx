import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

interface Props {
  className: string
  children: ReactNode
  ariaLabel?: string
}

export default function ScrollArea({ className, children, ariaLabel }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragOffset = useRef(0)
  const [scrolling, setScrolling] = useState(false)
  const [thumb, setThumb] = useState({ height: 0, top: 0 })

  const updateThumb = useCallback(() => {
    const element = scrollRef.current
    if (!element) return
    const { clientHeight, scrollHeight, scrollTop } = element
    if (scrollHeight <= clientHeight) {
      setThumb({ height: 0, top: 0 })
      return
    }
    const height = Math.max((clientHeight / scrollHeight) * 100, 8)
    setThumb({ height, top: (scrollTop / (scrollHeight - clientHeight)) * (100 - height) })
  }, [])

  const handleScroll = useCallback(() => {
    updateThumb()
    setScrolling(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setScrolling(false), 650)
  }, [updateThumb])

  const handleThumbPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current
    if (!element || element.scrollHeight <= element.clientHeight) return
    const track = event.currentTarget.getBoundingClientRect()
    const thumbHeight = (thumb.height / 100) * track.height
    const thumbTop = (thumb.top / 100) * track.height
    const pointerPosition = event.clientY - track.top
    const clickedThumb = event.target !== event.currentTarget

    if (clickedThumb) {
      dragOffset.current = pointerPosition - thumbTop
    } else {
      dragOffset.current = thumbHeight / 2
      const available = track.height - thumbHeight
      if (available <= 0) return
      const position = Math.min(Math.max(pointerPosition - dragOffset.current, 0), available)
      element.scrollTop = (position / available) * (element.scrollHeight - element.clientHeight)
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    handleScroll()
  }

  const handleThumbPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current
    if (!element || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const track = event.currentTarget.getBoundingClientRect()
    const thumbHeight = (thumb.height / 100) * track.height
    const available = track.height - thumbHeight
    if (available <= 0) return
    const position = Math.min(Math.max(event.clientY - track.top - dragOffset.current, 0), available)
    element.scrollTop = (position / available) * (element.scrollHeight - element.clientHeight)
  }

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver(updateThumb)
    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    updateThumb()
    return () => {
      observer.disconnect()
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [children, updateThumb])

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        aria-label={ariaLabel}
        role={ariaLabel ? 'navigation' : undefined}
        className={`${className} no-scrollbar`}
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        onPointerDown={handleThumbPointerDown}
        onPointerMove={handleThumbPointerMove}
        className={`absolute right-0 top-1 bottom-1 z-10 w-1 touch-none cursor-grab transition-opacity duration-150 active:cursor-grabbing ${scrolling ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        <div
          className="absolute left-0 right-0 rounded-full bg-line-strong"
          style={{ height: `${thumb.height}%`, top: `${thumb.top}%` }}
        />
      </div>
    </div>
  )
}
