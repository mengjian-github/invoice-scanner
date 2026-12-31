import type { ReactNode } from "react";

export type ContentItem = { title?: string; body?: string; href?: string };

export type ContentSection = {
  id?: string;
  title?: string;
  body?: string;
  items?: ContentItem[];
  steps?: ContentItem[];
  table?: {
    caption?: string;
    columns?: string[];
    rows?: Array<{ cells?: string[] }>;
  };
  lastCheckedAt?: string;
  image?: string;
  imageAlt?: string;
};

export type FaqEntry = { question: string; answer: string };

/** Inline links and bold in approved copy: [label](/path/) and **bold**. */
export function inline(text: string, keyPrefix = "t"): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      nodes.push(
        <a key={`${keyPrefix}-l${i}`} href={match[2]}>
          {match[1]}
        </a>,
      );
    } else {
      nodes.push(<strong key={`${keyPrefix}-b${i}`}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
    i += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function SectionTable({ table }: { table: NonNullable<ContentSection["table"]> }) {
  const columns = table.columns ?? [];
  const rows = table.rows ?? [];
  return (
    <div className="ss-scroll" tabIndex={0}>
      <table className="ss-table">
        {table.caption ? <caption>{table.caption}</caption> : null}
        {columns.length > 0 ? (
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col} scope="col">{col}</th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {(row.cells ?? []).map((cell, ci) => (
                ci === 0
                  ? <th key={ci} scope="row">{cell}</th>
                  : <td key={ci}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SectionBody({ section, index }: { section: ContentSection; index: number }) {
  const items = section.items ?? [];
  const steps = section.steps ?? [];
  return (
    <section className="ss-section" id={section.id}>
      <div className="ss-section-inner">
        {section.title ? <h2>{section.title}</h2> : null}
        {section.body ? <p className="ss-lede">{inline(section.body, `s${index}`)}</p> : null}
        {items.length > 0 ? (
          <div className="ss-items">
            {items.map((item, i) => (
              <div className="ss-item" key={i}>
                {item.title ? <h3>{item.title}</h3> : null}
                {item.body ? <p>{inline(item.body, `s${index}i${i}`)}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
        {steps.length > 0 ? (
          <ol className="ss-steps">
            {steps.map((step, i) => (
              <li key={i}>
                {step.title ? <h3>{step.title}</h3> : null}
                {step.body ? <p>{inline(step.body, `s${index}p${i}`)}</p> : null}
              </li>
            ))}
          </ol>
        ) : null}
        {section.table ? <SectionTable table={section.table} /> : null}
        {section.lastCheckedAt ? (
          <p className="ss-meta">
            Last checked <time dateTime={section.lastCheckedAt}>{section.lastCheckedAt}</time>
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function SectionList({ sections }: { sections: ContentSection[] }) {
  return (
    <article className="ss-article">
      {sections.map((section, index) => (
        <SectionBody key={section.id ?? index} section={section} index={index} />
      ))}
    </article>
  );
}

export function FaqList({ faq, title }: { faq: FaqEntry[]; title?: string }) {
  if (!faq || faq.length === 0) return null;
  return (
    <section className="ss-section ss-faq" id="faq">
      <div className="ss-section-inner">
        {title ? <h2>{title}</h2> : null}
        <div className="ss-faq-list">
          {faq.map((entry, i) => (
            <details className="ss-faq-item" key={i}>
              <summary>{entry.question}</summary>
              <p>{inline(entry.answer, `f${i}`)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
