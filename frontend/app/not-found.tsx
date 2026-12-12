import SiteLayout from "@/components/SiteLayout";
import { EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <SiteLayout>
      <div className="container-x py-24">
        <EmptyState icon="search" title="We couldn’t find that page" text="The link may be broken or the product may no longer be available." action={{ href: "/shop", label: "Back to shop" }} />
      </div>
    </SiteLayout>
  );
}
