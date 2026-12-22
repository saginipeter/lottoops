"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowLeft, ArrowRight, CircleHelp, X } from "lucide-react";

import "driver.js/dist/driver.css";

type TourRole = "cashier" | "manager";
type TourStep = { id: string; title: string; text: string; target: string; href: string };
type Props = { userKey: string; role: string };
type AvatarPosition = { x: number; y: number };

const CASHIER_STEPS: TourStep[] = [
  { id: "shift", title: "Choose your shift", text: "Select Shift 1 or Shift 2 before you begin work.", target: "[data-tour='shift-selection']", href: "/shifts" },
  { id: "scan", title: "Scan a ticket", text: "Scan the complete barcode here. LottoOps checks it before tracking.", target: "[data-tour='ticket-scan']", href: "/pos" },
  { id: "alerts", title: "Read scan alerts", text: "Green means valid and red means invalid. The notice will not stop your next scan.", target: "[data-tour='scan-alerts']", href: "/pos" },
  { id: "numbers", title: "Current and next", text: "Current and next ticket numbers stay the same size for quick reading.", target: "[data-tour='current-next-ticket']", href: "/pos" },
  { id: "audit", title: "Print the shift audit", text: "Print the audit before closing, including when an issue happens mid-shift.", target: "[data-tour='shift-audit-print']", href: "/shifts" },
  { id: "logout", title: "Sign out cleanly", text: "Always sign out when finished so the next person gets a fresh session.", target: "[data-tour='logout']", href: "/" },
];

const MANAGER_STEPS: TourStep[] = [
  { id: "shift", title: "Choose a shift", text: "Open or select Shift 1 or Shift 2 for the correct terminal.", target: "[data-tour='shift-selection']", href: "/shifts" },
  { id: "dashboard", title: "Dashboard overview", text: "Use the dashboard to reach ticket tracking, shifts, inventory, and alerts.", target: "[data-tour='dashboard-overview']", href: "/" },
  { id: "reports", title: "Reports and Display #", text: "Reports keep Display # in sequential order from 1 to the last entry.", target: "[data-tour='reports-display-order']", href: "/reports" },
  { id: "audit", title: "Print before closing", text: "Print the shift audit at any time, including during a mid-shift issue.", target: "[data-tour='shift-audit-print']", href: "/shifts" },
  { id: "issues", title: "Handle issues without blocking work", text: "Use alerts and reports to investigate issues while staff can keep working.", target: "[data-tour='alerts-nav']", href: "/alerts" },
  { id: "logout", title: "Sign out cleanly", text: "Sign out fully before another person uses this machine.", target: "[data-tour='logout']", href: "/" },
];

const AVATAR_SIZE = 88;
function storageKey(userKey: string) { return `lottoops.onboarding-tour.${userKey}`; }
function positionKey(userKey: string) { return `lottoops.onboarding-tour-position.${userKey}`; }
function clampPosition(position: AvatarPosition): AvatarPosition {
  const maxX = Math.max(8, window.innerWidth - AVATAR_SIZE - 8);
  const maxY = Math.max(8, window.innerHeight - AVATAR_SIZE - 8);
  return { x: Math.min(Math.max(8, position.x), maxX), y: Math.min(Math.max(8, position.y), maxY) };
}

export function OnboardingTour({ userKey, role }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const tourRole: TourRole = role === "OWNER" || role === "MANAGER" ? "manager" : "cashier";
  const steps = useMemo(() => tourRole === "manager" ? MANAGER_STEPS : CASHIER_STEPS, [tourRole]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [avatarPosition, setAvatarPosition] = useState<AvatarPosition | null>(null);
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const current = steps[index];

  const measureTarget = useCallback(() => {
    if (!open || !current) return;
    const element = document.querySelector(current.target);
    if (!element) { setTargetRect(null); return; }
    setTargetRect(element.getBoundingClientRect());
  }, [current, open]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey(userKey));
      if (!saved) window.setTimeout(() => setOpen(true), 700);
      const savedPosition = window.localStorage.getItem(positionKey(userKey));
      if (savedPosition) {
        const parsed = JSON.parse(savedPosition) as AvatarPosition;
        if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) setAvatarPosition(clampPosition(parsed));
      }
    } catch {
      window.setTimeout(() => setOpen(true), 700);
    }
    setAvatarPosition((position) => position ?? clampPosition({ x: window.innerWidth - 108, y: window.innerHeight - 108 }));
  }, [userKey]);

  useEffect(() => {
    if (!avatarPosition) return;
    try { window.localStorage.setItem(positionKey(userKey), JSON.stringify(avatarPosition)); } catch { /* local storage can be unavailable */ }
  }, [avatarPosition, userKey]);

  useEffect(() => {
    const handleResize = () => setAvatarPosition((position) => position ? clampPosition(position) : position);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    measureTarget();
    const handle = () => measureTarget();
    window.addEventListener("resize", handle);
    window.addEventListener("scroll", handle, true);
    const timer = window.setInterval(handle, 250);
    return () => { window.removeEventListener("resize", handle); window.removeEventListener("scroll", handle, true); window.clearInterval(timer); };
  }, [measureTarget]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && open) setOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const persist = useCallback((value: "completed" | "dismissed") => {
    try { window.localStorage.setItem(storageKey(userKey), value); } catch { /* local storage can be unavailable in private mode */ }
  }, [userKey]);

  const close = useCallback((value: "completed" | "dismissed" = "dismissed") => {
    if (dontShowAgain || value === "completed") persist(value);
    setOpen(false);
  }, [dontShowAgain, persist]);

  function goToStep(nextIndex: number) {
    if (nextIndex >= steps.length) { close("completed"); return; }
    if (nextIndex < 0) return;
    const next = steps[nextIndex];
    setIndex(nextIndex);
    if (!document.querySelector(next.target) && pathname !== next.href) router.push(next.href);
  }

  function startTour() {
    setIndex(0);
    setOpen(true);
    if (!document.querySelector(steps[0].target) && pathname !== steps[0].href) router.push(steps[0].href);
  }

  function handleAvatarPointerDown(event: React.PointerEvent<HTMLImageElement>) {
    if (!avatarPosition) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, offsetX: event.clientX - avatarPosition.x, offsetY: event.clientY - avatarPosition.y };
  }

  function handleAvatarPointerMove(event: React.PointerEvent<HTMLImageElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setAvatarPosition(clampPosition({ x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY }));
  }

  function handleAvatarPointerUp(event: React.PointerEvent<HTMLImageElement>) {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }

  if (!open) return <button type="button" onClick={startTour} className="lottoops-tour-help" aria-label="Help / Tour"><CircleHelp size={18} /> <span>Help / Tour</span></button>;
  if (!avatarPosition) return null;

  const widget = avatarPosition;
  const bubbleWidth = 310;
  const bubbleLeft = Math.max(12, widget.x - bubbleWidth + 28);
  const bubbleTop = Math.max(12, widget.y - 176);
  const sourceX = widget.x + AVATAR_SIZE / 2;
  const sourceY = widget.y + 24;
  const targetX = targetRect ? targetRect.left + targetRect.width / 2 : sourceX;
  const targetY = targetRect ? targetRect.top + targetRect.height / 2 : sourceY;

  return <>
    {targetRect && <div className="lottoops-tour-highlight" style={{ left: Math.max(4, targetRect.left - 6), top: Math.max(4, targetRect.top - 6), width: targetRect.width + 12, height: targetRect.height + 12 }} aria-hidden="true" />}
    {targetRect && <svg className="lottoops-tour-arrow" aria-hidden="true"><defs><marker id="lottoops-tour-arrowhead" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#087da8" /></marker></defs><line x1={sourceX} y1={sourceY} x2={targetX} y2={targetY} markerEnd="url(#lottoops-tour-arrowhead)" /></svg>}
    <div className="lottoops-tour-widget" style={{ left: widget.x, top: widget.y }} role="dialog" aria-label="LottoOps onboarding guide">
      <button type="button" className="lottoops-tour-close" onClick={() => close()} aria-label="Pause tour"><X size={15} /></button>
      <div className="lottoops-tour-bubble" style={{ left: bubbleLeft - widget.x, top: bubbleTop - widget.y, width: bubbleWidth }}>
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#087da8]">{tourRole === "manager" ? "Manager guide" : "Cashier guide"} · {index + 1}/{steps.length}</p>
        <h2 className="mt-1 text-base font-black text-[#17233f]">{current.title}</h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">{current.text}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={() => close()} className="text-xs font-bold text-slate-500 hover:text-[#17233f]">Skip</button>
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500"><input type="checkbox" checked={dontShowAgain} onChange={(event) => setDontShowAgain(event.target.checked)} /> Don&apos;t show again</label>
          <div className="ml-auto flex gap-1.5"><button type="button" onClick={() => goToStep(index - 1)} disabled={index === 0} className="lottoops-tour-control" aria-label="Back"><ArrowLeft size={14} /></button><button type="button" onClick={() => goToStep(index + 1)} className="lottoops-tour-control lottoops-tour-control-primary">{index === steps.length - 1 ? "Done" : "Next"}<ArrowRight size={14} /></button></div>
        </div>
      </div>
      <Image src="/brand/lottoops-guide-robot-transparent.png" alt="LottoOps guide robot" width={88} height={88} className="lottoops-tour-avatar" onPointerDown={handleAvatarPointerDown} onPointerMove={handleAvatarPointerMove} onPointerUp={handleAvatarPointerUp} onPointerCancel={handleAvatarPointerUp} draggable={false} />
    </div>
  </>;
}
