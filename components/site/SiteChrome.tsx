"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccountArea } from "@/components/AccountArea";
import { Brand, Footer, Header } from "@/components/Layout";
import { normalizeRoutePath, type SiteConfig } from "@/lib/site-config";

function Mark() {
  return (
    <svg className="brand-mark" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="28" height="28" fill="var(--accent)" />
      <path d="M7 9h16M7 14h11" stroke="var(--surface)" strokeWidth="2.2" strokeLinecap="square" />
      <path d="M7 20h16" stroke="var(--surface)" strokeWidth="2.2" strokeLinecap="square" />
      <path d="M7 24h16" stroke="var(--surface)" strokeWidth="2.2" strokeLinecap="square" />
    </svg>
  );
}

function NavLink({ href, label, current }: { href: string; label: string; current: string }) {
  const active = normalizeRoutePath(href) === current;
  return (
    <a className="ss-nav-link" href={href} aria-current={active ? "page" : undefined}>
      {label}
    </a>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const current = normalizeRoutePath(currentPath || pathname || "/");
  const logo = config.brandLogo
    ? <img className="brand-logo" src={config.brandLogo} alt="" width={30} height={30} />
    : <Mark />;
  const links = config.nav.map((item) => (
    <NavLink key={item.href} href={item.href} label={item.label} current={current} />
  ));
  const firstGroup = config.navGroups?.[0];
  const group = firstGroup
    ? {
        label: firstGroup.label,
        links: firstGroup.items.map((item) => (
          <NavLink key={item.href} href={item.href} label={item.label} current={current} />
        )),
      }
    : undefined;
  const actions = (
    <AccountArea
      pricingHref={config.publicSalesAllowed === false ? null : "/pricing/"}
      planName={(plan) => (plan === "free" ? "Free" : plan.charAt(0).toUpperCase() + plan.slice(1))}
    />
  );
  return (
    <Header
      brand={<Brand name={config.brandName} logo={logo} />}
      links={links}
      group={group}
      actions={actions}
      menuLabel="Menu"
    />
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  return (
    <Footer
      smallprint={
        <>
          {config.footerNote ? <p className="ss-footer-note">{config.footerNote}</p> : null}
          {config.publicSalesAllowed !== false ? (
            <p className="ss-footer-note">
              <a href="https://shipsite.ai" rel="noopener noreferrer">Built with ShipSite</a>
            </p>
          ) : null}
        </>
      }
    >
      {groups.map((group) => (
        <div className="ss-footer-col" key={group.title}>
          <h2 className="ss-footer-title">{group.title}</h2>
          <ul className="ss-footer-links">
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}

export function SiteSkipLink() {
  return <a className="ss-skip" href="#main">Skip to content</a>;
}

export function SiteShell({ config, children }: { config: SiteConfig; children: ReactNode }) {
  return (
    <>
      <SiteSkipLink />
      <SiteHeader config={config} />
      <main id="main">{children}</main>
      <SiteFooter config={config} />
    </>
  );
}
