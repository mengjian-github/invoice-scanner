"use client";
// Loads the owner's configured analytics tags on production builds only.
// Every tag is created on the client from lib/site-config.json analyticsTags;
// nothing is emitted when a tag is not configured or the build is not production.
import { useEffect } from "react";
import config from "../lib/site-config.json";

type AnalyticsTagsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = ((config as { analyticsTags?: AnalyticsTagsConfig }).analyticsTags) ?? {};
    const w = window as any;
    const head = document.head;

    const hasTag = (name: string) => !!document.querySelector(`script[data-shipsite-analytics="${name}"]`);
    const addScript = (name: string, src: string, attrs?: Record<string, string>, defer = false) => {
      if (hasTag(name)) return;
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      if (defer) el.defer = true;
      el.setAttribute("data-shipsite-analytics", name);
      if (attrs) {
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
      }
      head.appendChild(el);
    };

    if (tags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript("gtm", `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }

    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = w.gtag || function () {
        w.dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      addScript("ga4", `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.clarity) {
      if (!w.clarity) {
        w.clarity = function () {
          (w.clarity.q = w.clarity.q || []).push(arguments);
        };
      }
      addScript("clarity", `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.cloudflare) {
      addScript(
        "cloudflare",
        "https://static.cloudflareinsights.com/beacon.min.js",
        { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) },
        true,
      );
    }

    const plausible = tags.plausible;
    if (plausible?.src && plausible.domain) {
      let valid = false;
      try {
        valid = new URL(plausible.src).protocol === "https:";
      } catch {
        valid = false;
      }
      if (valid) {
        addScript("plausible", plausible.src, { "data-domain": plausible.domain });
      }
    }
  }, []);

  return null;
}
