import { SiteShell } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { SectionBody, type ContentSection } from "./SectionList";

export function LegalDoc({
  h1,
  heroText,
  sections,
}: {
  h1: string;
  heroText?: string;
  sections: ContentSection[];
}) {
  return (
    <SiteShell config={siteConfig}>
      <article className="ss-legal">
        <section className="ss-page-head ss-legal-head">
          <div className="ss-section-inner">
            <h1>{h1}</h1>
            {heroText ? <p className="ss-lede">{heroText}</p> : null}
          </div>
        </section>
        {sections.map((section, index) => (
          <SectionBody key={section.id ?? index} section={section} index={index} />
        ))}
      </article>
      <section className="ss-section ss-closing">
        <div className="ss-section-inner">
          <a className="ss-primary ss-closing-link" href="/#tool">Scan an invoice</a>
        </div>
      </section>
    </SiteShell>
  );
}
