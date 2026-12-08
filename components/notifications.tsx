"use client";

import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { slaInfo } from "@/lib/format";
import { useWorkspace } from "./workspace-context";

// ------------------------------------------------------------------ preference

const KEY = "onedesk.notify";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

function useNotifyPref(): [boolean, (v: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? "on" : "off");
    } catch {
      /* storage blocked: preference lasts until reload */
    }
    listeners.forEach((l) => l());
  };
  return [on, set];
}

// ------------------------------------------------------------------ sound

let audio: AudioContext | null = null;

function beep() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1175, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  } catch {
    /* audio unavailable */
  }
}

// ------------------------------------------------------------------ header toggle

export function NotificationToggle() {
  const { toast } = useWorkspace();
  const [on, setOn] = useNotifyPref();

  const toggle = async () => {
    if (on) {
      setOn(false);
      toast.info("Alerts turned off.");
      return;
    }
    setOn(true);
    beep(); // also unlocks audio, which browsers only allow after a click
    if (typeof Notification === "undefined") {
      toast.info("Alerts on: you'll get pop-ups and a sound. This browser doesn't support desktop notifications.");
      return;
    }
    if (Notification.permission === "default") {
      const result = await Notification.requestPermission();
      if (result !== "granted") {
        toast.info("Alerts on with sound. Desktop notifications are blocked: allow them in the browser's site settings to get pop-ups when this tab is in the background.");
        return;
      }
    } else if (Notification.permission === "denied") {
      toast.info("Alerts on with sound. Desktop notifications are blocked in this browser's site settings.");
      return;
    }
    toast.success("Alerts on: you'll be notified of new messages, SLA risks and assignments.");
  };

  return (
    <button
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? "Turn alerts off" : "Turn on sound and desktop alerts"}
      title={on ? "Alerts on (sound + desktop). Click to turn off." : "Get a sound and desktop alert for new messages, SLA risks and assignments"}
      className={
        on
          ? "flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
          : "flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
      }
    >
      {on ? <BellRing className="h-4 w-4" /> : typeof window !== "undefined" && "Notification" in window ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
    </button>
  );
}

// ------------------------------------------------------------------ watcher

interface Alert {
  key: string;
  title: string;
  body: string;
  onOpen: () => void;
}

/**
 * Watches the live workspace data (kept fresh by Realtime) and raises an
 * alert for things that are NEW since the last check: customer messages,
 * tickets about to breach / breached, tickets assigned to you by someone else,
 * and (Team Leads) registrations waiting for approval. The first snapshot after
 * page load is never announced. Renders nothing.
 */
export function Notifier() {
  const ws = useWorkspace();
  const { data, me, now, isTeamLead, toast } = ws;
  const [enabled] = useNotifyPref();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const current = new Map<string, Alert>();

    for (const c of data.conversations) {
      if (c.unread && c.status !== "resolved") {
        current.set(`msg:${c.id}:${c.lastActivityAt}`, {
          key: `msg:${c.id}:${c.lastActivityAt}`,
          title: `New message from ${c.customerName}`,
          body: c.subject,
          onOpen: () => ws.openConversation(c.id),
        });
      }
    }
    for (const t of data.tickets) {
      if (t.status === "Resolved") continue;
      const sla = slaInfo(t, now);
      if (sla.state === "breached" || sla.state === "critical") {
        const breached = sla.state === "breached";
        current.set(`sla:${t.id}:${sla.state}`, {
          key: `sla:${t.id}:${sla.state}`,
          title: breached ? `SLA breached: #${t.ticketNumber}` : `SLA about to breach: #${t.ticketNumber}`,
          body: `${t.customerName} · ${t.subject}`,
          onOpen: () => ws.openTicket(t.id),
        });
      }
      if (t.assignedTo === me.id && t.createdBy !== me.id) {
        current.set(`assign:${t.id}`, {
          key: `assign:${t.id}`,
          title: `Ticket #${t.ticketNumber} assigned to you`,
          body: `${t.customerName} · ${t.subject}`,
          onOpen: () => ws.openTicket(t.id),
        });
      }
    }
    if (isTeamLead) {
      for (const a of data.agents) {
        if (a.approvalStatus === "pending") {
          current.set(`reg:${a.id}`, {
            key: `reg:${a.id}`,
            title: "New registration awaiting approval",
            body: `${a.fullName} · ${a.email}`,
            onOpen: () => ws.navigate("team"),
          });
        }
      }
    }

    const previous = seen.current;
    seen.current = new Set(current.keys());
    if (previous === null || !enabled) return; // first snapshot, or alerts off

    const fresh = [...current.values()].filter((a) => !previous.has(a.key));
    if (fresh.length === 0) return;

    beep();
    const hidden = typeof document !== "undefined" && (document.hidden || !document.hasFocus());
    const canPopup = typeof Notification !== "undefined" && Notification.permission === "granted";

    const shown = fresh.slice(0, 3);
    for (const a of shown) {
      toast.info(`${a.title} — ${a.body}`);
      if (hidden && canPopup) {
        try {
          const n = new Notification(a.title, { body: a.body, tag: a.key });
          n.onclick = () => {
            window.focus();
            a.onOpen();
            n.close();
          };
        } catch {
          /* some browsers only allow notifications from a service worker */
        }
      }
    }
    if (fresh.length > shown.length) toast.info(`…and ${fresh.length - shown.length} more new alerts.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.conversations, data.tickets, data.agents, now, enabled]);

  return null;
}
