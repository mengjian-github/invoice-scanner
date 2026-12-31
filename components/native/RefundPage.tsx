import pageContent from "../../content/refund.json";
import { LegalDoc } from "./LegalDoc";
import type { ContentSection } from "./SectionList";

const content = pageContent as unknown as {
  h1?: string;
  heroText?: string;
  sections?: ContentSection[];
};

export function RefundPage() {
  return (
    <LegalDoc
      h1={content.h1 ?? "Refund and cancellation policy"}
      heroText={content.heroText}
      sections={content.sections ?? []}
    />
  );
}
