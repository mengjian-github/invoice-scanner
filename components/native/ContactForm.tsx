"use client";

import { useState } from "react";

import { uiStringsFor } from "@/lib/ui-strings";

const t = uiStringsFor("en");

export function ContactForm() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !message.trim()) {
      setStatus(t.contactInvalid);
      return;
    }
    setBusy(true);
    setStatus(t.contactSending);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, message, path: "/contact/" }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean } | null;
      if (response.ok && data?.ok) {
        setStatus(t.contactSent);
        setMessage("");
      } else {
        setStatus(t.contactFailed);
      }
    } catch {
      setStatus(t.contactFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ss-contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <label className="ss-field">
        <span>{t.contactEmailLabel}</span>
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
        <span>{t.contactMessage}</span>
        <textarea
          name="message"
          required
          rows={6}
          placeholder={t.contactMessagePlaceholder}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="ss-field-control"
        />
      </label>
      <button type="submit" className="ss-primary" aria-busy={busy ? "true" : undefined} disabled={busy}>
        {busy ? t.contactSending : t.contactSend}
      </button>
      <p className="ss-contact-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
