// Floating self-view PiP that the user can drag around the call surface.
// Persists position, snaps to the nearest side edge on release, and avoids
// reserved UI zones (top chips, premium actions, icebreaker, reactions,
// bottom controls) when picking a default / recovering an invalid saved spot.
import { useCallback, useEffect, useRef, useState } from "react";
import { UserRound, Shield } from "lucide-react";
import { LocalPreview } from "./LocalPreview";

interface Props {
  stream: MediaStream | null;
  cameraOff: boolean;
  privacy: boolean;
}

const STORAGE_KEY = "vidmate.selfview.pos.v1";
const SIZE = { w: 112, h: 160 }; // matches w-28 h-40
const EDGE_PAD = 12;
// Reserved zones (approximate — measured from the current VideoCallView).
// top: safe-area top + metadata chip + spotlight timer + Private/Reveal row
//      + premium actions menu — needs enough clearance so the self-view
//      never covers the Mutual Reveal button on smaller screens.
// bottom: bottom controls + icebreaker + reactions row.
const RESERVED_TOP = 200;
const RESERVED_BOTTOM = 232;

interface Pos {
  x: number;
  y: number;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function loadSaved(): Pos | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Pos;
    if (typeof p?.x === "number" && typeof p?.y === "number") return p;
  } catch {
    /* ignore */
  }
  return null;
}

function safeDefault(vw: number, vh: number): Pos {
  // lower-right, sitting just above the bottom controls
  return {
    x: vw - SIZE.w - EDGE_PAD,
    y: vh - SIZE.h - RESERVED_BOTTOM,
  };
}

function isInReservedZone(p: Pos, vw: number, vh: number) {
  const top = p.y;
  const bottom = p.y + SIZE.h;
  if (bottom > vh - RESERVED_BOTTOM + 8) return true;
  if (top < RESERVED_TOP - 8) return true;
  if (p.x < EDGE_PAD - 4 || p.x + SIZE.w > vw - EDGE_PAD + 4) return true;
  return false;
}

function constrain(p: Pos, vw: number, vh: number): Pos {
  return {
    x: clamp(p.x, EDGE_PAD, vw - SIZE.w - EDGE_PAD),
    y: clamp(p.y, EDGE_PAD, vh - SIZE.h - EDGE_PAD),
  };
}

function snapToEdge(p: Pos, vw: number): Pos {
  const centerX = p.x + SIZE.w / 2;
  const snapLeft = centerX < vw / 2;
  return {
    x: snapLeft ? EDGE_PAD : vw - SIZE.w - EDGE_PAD,
    y: p.y,
  };
}

export function DraggableSelfView({ stream, cameraOff, privacy }: Props) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragState = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);

  // Initial layout + resize handling
  useEffect(() => {
    const place = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const saved = loadSaved();
      let next = saved ? constrain(saved, vw, vh) : safeDefault(vw, vh);
      if (!saved || isInReservedZone(next, vw, vh)) {
        next = safeDefault(vw, vh);
      }
      setPos(next);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!pos) return;
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      dragState.current = {
        pointerId: e.pointerId,
        offsetX: e.clientX - pos.x,
        offsetY: e.clientY - pos.y,
        moved: false,
      };
      setDragging(true);
    },
    [pos],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const s = dragState.current;
      if (!s || s.pointerId !== e.pointerId) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const next = constrain(
        { x: e.clientX - s.offsetX, y: e.clientY - s.offsetY },
        vw,
        vh,
      );
      s.moved = true;
      setPos(next);
    },
    [],
  );

  const endDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const s = dragState.current;
    if (!s || s.pointerId !== e.pointerId) return;
    dragState.current = null;
    setDragging(false);
    setPos((current) => {
      if (!current) return current;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const snapped = constrain(snapToEdge(current, vw), vw, vh);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapped));
      } catch {
        /* ignore */
      }
      return snapped;
    });
  }, []);

  if (!pos) return null;

  return (
    <div
      role="button"
      aria-label="Your camera preview — drag to move"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={{
        position: "absolute",
        left: pos.x,
        top: pos.y,
        width: SIZE.w,
        height: SIZE.h,
        transform: dragging ? "scale(1.04)" : "scale(1)",
        transition: dragging
          ? "transform 120ms ease-out"
          : "transform 220ms cubic-bezier(0.2,0.8,0.2,1), left 220ms cubic-bezier(0.2,0.8,0.2,1), top 220ms cubic-bezier(0.2,0.8,0.2,1), box-shadow 220ms ease",
        boxShadow: dragging
          ? "0 30px 80px -20px rgba(0,0,0,0.95), 0 0 0 1px rgba(255,255,255,0.2)"
          : "0 20px 60px -20px rgba(0,0,0,0.9)",
        touchAction: "none",
        cursor: dragging ? "grabbing" : "grab",
      }}
      className="z-30 overflow-hidden rounded-[22px] border border-white/15 bg-black animate-scale-in select-none"
    >
      {cameraOff ? (
        <div className="flex h-full w-full items-center justify-center bg-white/[0.03]">
          <UserRound className="h-8 w-8 text-white/50" strokeWidth={1.5} />
        </div>
      ) : (
        <LocalPreview
          stream={stream}
          className="h-full w-full scale-x-[-1] pointer-events-none"
        />
      )}
      {privacy && !cameraOff && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-white/80 backdrop-blur-md">
          <Shield className="mr-1 h-2.5 w-2.5" strokeWidth={2.5} /> Private
        </div>
      )}
    </div>
  );
}
