"use client";

import React, { useState } from "react";
import { createConversation } from "@/app/actions/conversations";
import { CHANNELS, PRIORITIES, type ChannelType, type TicketPriority } from "@/lib/types";
import { Button, Field, Input, Modal, Notice, Select, Textarea } from "./ui";
import { useWorkspace } from "./workspace-context";

export function ComposeConversationModal({
  open,
  initialCustomerId,
  onClose,
}: {
  open: boolean;
  initialCustomerId?: string;
  onClose: () => void;
}) {
  const { data, me, run, toast, openConversation, openCustomer } = useWorkspace();
  const [customerId, setCustomerId] = useState("");
  const [channel, setChannel] = useState<ChannelType>("email");
  const [from, setFrom] = useState<"agent" | "customer">("agent");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("Medium");
  const [assignedTo, setAssignedTo] = useState<string>(me.id);
  const [saving, setSaving] = useState(false);

  // Reset the form each time the modal opens (not on every data refresh, which
  // would wipe a draft in progress).
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCustomerId(initialCustomerId ?? data.customers[0]?.id ?? "");
      setSubject("");
      setMessage("");
      setFrom("agent");
      setAssignedTo(me.id);
    }
  }

  const customer = data.customers.find((c) => c.id === customerId);
  const willEmail = channel === "email" && from === "agent";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) return;
    setSaving(true);
    const res = await run(() =>
      createConversation({
        customerId,
        channel,
        subject,
        firstMessage: message,
        firstMessageFrom: from,
        priority,
        assignedTo: assignedTo || null,
      })
    );
    setSaving(false);
    if (res.ok) {
      const d = res.data.delivery;
      if (d === "sent") toast.success(`Email sent to ${customer?.email}.`);
      else if (d === "failed") toast.error("Conversation saved, but the email could not be delivered. Check SMTP settings.");
      else if (d === "not_configured") toast.info("Conversation saved. Email not sent — SMTP is not configured.");
      else toast.success("Conversation created.");
      openConversation(res.data.id);
      onClose();
    }
  };

  if (open && data.customers.length === 0) {
    return (
      <Modal open={open} onClose={onClose} title="New conversation" size="sm">
        <div className="space-y-3 text-sm text-slate-600">
          <p>You need at least one customer before starting a conversation.</p>
          <Button
            onClick={() => {
              onClose();
              openCustomer(null);
            }}
          >
            Go to Customers
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New conversation"
      description="Start an outbound message or record an inbound one received on another channel."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="compose-form" loading={saving}>
            {willEmail ? (data.features.outboundEmail ? "Send email" : "Save (email not configured)") : "Create conversation"}
          </Button>
        </>
      }
    >
      <form id="compose-form" onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Customer" required>
          <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
            {data.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.email}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Channel">
          <Select value={channel} onChange={(e) => setChannel(e.target.value as ChannelType)}>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {c === "whatsapp" ? "WhatsApp" : c[0]!.toUpperCase() + c.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="First message is from">
          <Select value={from} onChange={(e) => setFrom(e.target.value as "agent" | "customer")}>
            <option value="agent">Me (outbound)</option>
            <option value="customer">Customer (record inbound message)</option>
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        <Field label="Assign to" className="sm:col-span-2">
          <Select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            <option value="">Unassigned</option>
            {data.agents
              .filter((a) => a.isActive)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}
                  {a.id === me.id ? " (me)" : ""}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Subject" required className="sm:col-span-2">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} required minLength={2} maxLength={200} />
        </Field>
        <Field label="Message" required className="sm:col-span-2">
          <Textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} required maxLength={10000} />
        </Field>
        {willEmail && (
          <div className="sm:col-span-2">
            {data.features.outboundEmail ? (
              <Notice tone="indigo">This message will be emailed to {customer?.email ?? "the customer"} from the support mailbox.</Notice>
            ) : (
              <Notice>
                Outbound email (SMTP) is not configured on the server, so this message will be saved to the conversation
                but <strong>not delivered</strong>. Set SMTP_HOST, SMTP_USER and SMTP_PASS to enable sending.
              </Notice>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
