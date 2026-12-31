import homeContent from "../../content/home.json";
import { SiteShell } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SAMPLE_INVOICES } from "@/lib/samples";
import { InvoiceWorkbench } from "./InvoiceWorkbench";
import { FaqList, SectionList, type ContentSection, type FaqEntry } from "./SectionList";

const content = homeContent as unknown as {
  h1?: string;
  title?: string;
  heroText?: string;
  sections?: ContentSection[];
  faq?: FaqEntry[];
};

export function HomePage() {
  const t = uiStringsFor(siteConfig.language);
  const sections = content.sections ?? [];
  return (
    <SiteShell config={siteConfig}>
      <section className="ss-hero" id="tool">
        <div className="ss-hero-inner">
          <h1>{content.h1 ?? "Invoice Scanner"}</h1>
          <InvoiceWorkbench
            capability="invoice-scan"
            t={t}
            initialText=""
            samples={SAMPLE_INVOICES.map((s) => ({ id: s.id, label: s.label, text: s.text }))}
          />
        </div>
      </section>
      {content.heroText ? (
        <section className="ss-section ss-answer">
          <div className="ss-section-inner">
            <p className="ss-lede">{content.heroText}</p>
          </div>
        </section>
      ) : null}
      <SectionList sections={sections} />
      <FaqList faq={content.faq ?? []} title={t.faqTitle} />
      <section className="ss-section ss-closing">
        <div className="ss-section-inner">
          <a className="ss-primary ss-closing-link" href="#tool">Scan an invoice</a>
        </div>
      </section>
    </SiteShell>
  );
}
