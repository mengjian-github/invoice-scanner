import pageContent from "../../content/cookies.json";
import { LegalDoc } from "./LegalDoc";
import type { ContentSection } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
};

export function CookiesPage() {
  return (
    <LegalDoc
      h1={content.h1 ?? "Cookies policy"}
      heroText={content.heroText}
      sections={content.sections ?? []}
    />
  );
}
