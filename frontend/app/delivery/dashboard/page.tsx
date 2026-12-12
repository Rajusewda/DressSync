"use client";

import PortalShell, { type PortalNavItem } from "@/components/PortalShell";
import { ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { useApiData } from "@/lib/hooks";

const NAV: PortalNavItem[] = [{ href: "/delivery/dashboard", label: "Overview", icon: "truck" }];

type Profile = { name?: string; email?: string; phone?: string | null };

function Overview() {
  const { data: profile, error, reload } = useApiData<Profile>("/profile");

  return (
    <>
      <PageHeader eyebrow="Delivery partner" title={profile?.name ? `Hello, ${profile.name}` : "Welcome"} />
      {error ? <div className="mt-8"><ErrorState compact message={error.message} network={error.network} onRetry={reload} /></div> : !profile ? <Skeleton className="mt-8 h-40" /> : (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <section className="card p-6">
            <h2 className="font-semibold">Your account</h2>
            <dl className="mt-4 grid grid-cols-[100px_1fr] gap-y-2 text-sm">
              <dt className="text-muted">Name</dt><dd>{profile.name}</dd>
              <dt className="text-muted">Email</dt><dd>{profile.email}</dd>
              {profile.phone && <><dt className="text-muted">Phone</dt><dd>{profile.phone}</dd></>}
            </dl>
          </section>
          <section className="card p-6">
            <h2 className="font-semibold">Deliveries</h2>
            <p className="mt-3 text-sm text-muted">Your account is approved and active. Assignment of deliveries to partners is not available in the platform yet — you’ll be notified here as soon as it launches.</p>
          </section>
        </div>
      )}
    </>
  );
}

export default function DeliveryDashboardPage() {
  return <PortalShell role="delivery" loginPath="/delivery/login" label="Delivery" nav={NAV}><Overview /></PortalShell>;
}
