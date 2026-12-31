import pricingContent from "../../content/pricing.json";
import { SiteShell } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { FaqList, SectionList, type ContentSection, type FaqEntry } from "./SectionList";
import { PricingPlans } from "./PricingPlans";

const content = pricingContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
  faq?: FaqEntry[];
};

export function PricingPage() {
  const sections = content.sections ?? [];
  const plansSection = sections.find((s) => s.id === "plans");
  const comparison = sections.find((s) => s.id === "comparison");
  const faqSection = sections.find((s) => s.id === "faq");
  return (
    <SiteShell config={siteConfig}>
      <section className="ss-page-head">
        <div className="ss-section-inner">
          <h1>{content.h1 ?? "Invoice Scanner pricing"}</h1>
          {content.heroText ? <p className="ss-lede">{renderCopy(content.heroText)}</p> : null}
        </div>
      </section>
      <section className="ss-section" id="plans">
        <div className="ss-section-inner">
          {plansSection?.title ? <h2>{plansSection.title}</h2> : null}
          {plansSection?.body ? <p className="ss-lede">{plansSection.body}</p> : null}
          <PricingPlans />
        </div>
      </section>
      {comparison ? (
        <section className="ss-section" id="comparison">
          <div className="ss-section-inner">
            {comparison.title ? <h2>{comparison.title}</h2> : null}
            {comparison.body ? <p className="ss-lede">{comparison.body}</p> : null}
            {comparison.table ? (
              <div className="ss-scroll" tabIndex={0}>
                <table className="ss-table">
                  {comparison.table.caption ? <caption>{comparison.table.caption}</caption> : null}
                  <thead>
                    <tr>
                      {(comparison.table.columns ?? []).map((col) => (
                        <th key={col} scope="col">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(comparison.table.rows ?? []).map((row, ri) => (
                      <tr key={ri}>
                        {(row.cells ?? []).map((cell, ci) =>
                          ci === 0
                            ? <th key={ci} scope="row">{cell}</th>
                            : <td key={ci}>{cell}</td>,
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      <FaqList faq={content.faq ?? []} title={faqSection?.title ?? "Billing questions"} />
      <section className="ss-section ss-closing">
        <div className="ss-section-inner">
          <a className="ss-primary ss-closing-link" href="/#tool">Scan one invoice free</a>
        </div>
      </section>
    </SiteShell>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
