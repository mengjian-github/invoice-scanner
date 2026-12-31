import pageContent from "../../content/terms.json";
import { LegalDoc } from "./LegalDoc";
import type { ContentSection } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
};

export function TermsPage() {
  return (
    <LegalDoc
      h1={content.h1 ?? "Terms of use"}
      heroText={content.heroText}
      sections={content.sections ?? []}
    />
  );
}
