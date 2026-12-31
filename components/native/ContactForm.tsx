"use client";

import { useState } from "react";

export function ContactForm() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("Sending your message…");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean } | null;
      if (response.ok && data?.ok) {
        setStatus("Your message was stored and will be read. We reply to the email address you gave.");
        setMessage("");
      } else {
        setStatus("Your message could not be stored just now. Check your connection and try again.");
      }
    } catch {
      setStatus("Your message could not be stored just now. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ss-contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <label className="ss-field">
        <span>Your email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="ss-field-control"
        />
      </label>
      <label className="ss-field">
        <span>Message</span>
        <textarea
          name="message"
          required
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="ss-field-control"
        />
      </label>
      <button type="submit" className="ss-primary" aria-busy={busy ? "true" : undefined} disabled={busy}>
        Send message
      </button>
      <p className="ss-contact-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
