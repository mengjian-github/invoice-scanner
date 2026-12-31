import pageContent from "../../content/privacy.json";
import { LegalDoc } from "./LegalDoc";
import type { ContentSection } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
};

export function PrivacyPage() {
  return (
    <LegalDoc
      h1={content.h1 ?? "Privacy policy"}
      heroText={content.heroText}
      sections={content.sections ?? []}
    />
  );
}
