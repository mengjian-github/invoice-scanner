import pageContent from "../../content/contact.json";
import { SiteShell } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { ContactForm } from "./ContactForm";
import { inline, type ContentSection } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
};

export function ContactPage() {
  return (
    <SiteShell config={siteConfig}>
      <section className="ss-page-head">
        <div className="ss-section-inner">
          <h1>{content.h1 ?? "Contact Invoice Scanner"}</h1>
          {content.heroText ? <p className="ss-lede">{inline(content.heroText, "chead")}</p> : null}
        </div>
      </section>
      <section className="ss-section ss-contact" id="contact-form">
        <article className="ss-contact-grid">
          <div className="ss-contact-intro">
            {content.sections?.map((section, i) => (
              <div key={section.id ?? i} id={section.id} className="ss-contact-block">
                {section.title ? <h2>{section.title}</h2> : null}
                {section.body ? <p>{inline(section.body, `c${i}`)}</p> : null}
                {section.items && section.items.length > 0 ? (
                  <ul className="ss-contact-list">
                    {section.items.map((item, j) => (
                      <li key={j}>
                        {item.title ? <strong>{item.title}</strong> : null}
                        {item.title && item.body ? " " : null}
                        {item.body ? inline(item.body, `c${i}i${j}`) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
          <div className="ss-contact-panel">
            <h2>Send a message</h2>
            <ContactForm />
          </div>
        </article>
      </section>
    </SiteShell>
  );
}
