"use client";

// "New test ticket" dialog, for creating tickets live during a demo.
// Quick templates fill in a realistic message; "New demo order" creates a fresh order
// so the ticket never depends on what happened to the seeded orders.

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { createTestTicket } from "@/app/actions";
import { formatINR } from "@/lib/format";
import type { CustomerOption } from "@/lib/queries";
import { buttonClass } from "./ui";

const TEMPLATES = [
  {
    label: "Damaged",
    status: "delivered",
    subject: "Item arrived damaged",
    message: "Hi, my order arrived today but the item is broken and the packaging was torn. Can you help?",
  },
  {
    label: "Late",
    status: "shipped",
    subject: "Order is late",
    message: "My order was supposed to arrive yesterday and the tracking hasn't moved in 3 days. Where is it?",
  },
  {
    label: "Wrong size",
    status: "delivered",
    subject: "Need a different size",
    message: "The fit is too tight. Could I exchange it for an L please? It's unworn with tags.",
  },
  {
    label: "Big refund",
    status: "delivered",
    subject: "I want a refund",
    message: "The quality is not what I expected from the photos. I'd like a full refund please.",
  },
  {
    label: "Angry",
    status: "shipped",
    subject: "UNACCEPTABLE service",
    message: "This is RIDICULOUS. I paid ₹149 for express shipping and my order is STILL late. Worst experience ever!!",
  },
  {
    label: "Address",
    status: "placed",
    subject: "Change delivery address",
    message: "Please send my order to my office instead: 4th Floor, Prestige Tower, 99 Residency Road, Bengaluru 560025",
  },
  {
    label: "Cancel",
    status: "placed",
    subject: "Cancel my order",
    message: "I ordered this by mistake, please cancel it.",
  },
  {
    label: "Question",
    status: "",
    subject: "Quick question",
    message: "Do you ship internationally? And what is your return policy?",
  },
] as const;

const inputClass =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={buttonClass("primary")} disabled={pending}>
      {pending ? "Creating…" : "Create ticket"}
    </button>
  );
}

export function NewTicketButton({ customers }: { customers: CustomerOption[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [orderId, setOrderId] = useState("__new__");
  const [newOrderStatus, setNewOrderStatus] = useState("delivered");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const customer = customers.find((c) => c.id === customerId);

  function applyTemplate(t: (typeof TEMPLATES)[number]) {
    setSubject(t.subject);
    setMessage(t.message);
    if (t.status) {
      setOrderId("__new__");
      setNewOrderStatus(t.status);
    } else {
      setOrderId("");
    }
  }

  return (
    <>
      <button className={buttonClass("primary")} onClick={() => dialogRef.current?.showModal()}>
        <svg viewBox="0 0 20 20" fill="currentColor" className="size-4" aria-hidden>
          <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
        </svg>
        New test ticket
      </button>

      <dialog
        ref={dialogRef}
        className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50 backdrop:backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <form action={createTestTicket} className="space-y-4 p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold">New test ticket</h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">Pretend to be a customer. The AI picks it up right away.</p>
            </div>
            <button type="button" onClick={() => dialogRef.current?.close()} className={buttonClass("ghost", "px-2 py-1")} aria-label="Close">
              ✕
            </button>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-zinc-500">Quick templates</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATES.map((t) => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="rounded-full border border-zinc-200 px-3 py-1 text-xs font-medium hover:border-indigo-400 hover:text-indigo-600 dark:border-zinc-700 dark:hover:text-indigo-300"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              <span>Customer</span>
              <select name="customerId" value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputClass}>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">
              <span>Order</span>
              <select name="orderId" value={orderId} onChange={(e) => setOrderId(e.target.value)} className={inputClass}>
                <option value="__new__">New demo order</option>
                {customer?.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id}: {o.item} ({o.status}, {formatINR(o.amount)})
                  </option>
                ))}
                <option value="">No order</option>
              </select>
            </label>
          </div>

          {orderId === "__new__" && (
            <label className="block space-y-1 text-sm font-medium">
              <span>New order status</span>
              <select name="newOrderStatus" value={newOrderStatus} onChange={(e) => setNewOrderStatus(e.target.value)} className={inputClass}>
                <option value="placed">Placed (not shipped yet)</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
              </select>
            </label>
          )}

          <label className="block space-y-1 text-sm font-medium">
            <span>Subject</span>
            <input name="subject" required value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Message</span>
            <textarea name="message" required rows={4} value={message} onChange={(e) => setMessage(e.target.value)} className={inputClass} />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <span className="text-zinc-500">Channel</span>
                <select name="channel" className="rounded-md border border-zinc-200 bg-transparent px-2 py-1 dark:border-zinc-700">
                  <option value="email">Email</option>
                  <option value="chat">Chat</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" name="autoRun" defaultChecked className="accent-indigo-600" />
                Run AI immediately
              </label>
            </div>
            <SubmitButton />
          </div>
        </form>
      </dialog>
    </>
  );
}
