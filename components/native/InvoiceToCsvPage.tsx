import pageContent from "../../content/invoice-to-csv.json";
import { SiteShell } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SAMPLE_INVOICES } from "@/lib/samples";
import { InvoiceWorkbench } from "./InvoiceWorkbench";
import { FaqList, SectionList, type ContentSection, type FaqEntry } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
  faq?: FaqEntry[];
};

export function InvoiceToCsvPage() {
  const t = uiStringsFor(siteConfig.language);
  return (
    <SiteShell config={siteConfig}>
      <section className="ss-hero" id="tool">
        <div className="ss-hero-inner">
          <h1>{content.h1 ?? "Invoice to CSV"}</h1>
          <InvoiceWorkbench
            capability="invoice-to-csv"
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
      <SectionList sections={content.sections ?? []} />
      <FaqList faq={content.faq ?? []} title={t.faqTitle} />
      <section className="ss-section ss-closing">
        <div className="ss-section-inner">
          <a className="ss-primary ss-closing-link" href="#tool">Convert an invoice to CSV</a>
        </div>
      </section>
    </SiteShell>
  );
}
