"use client";

import Link from "next/link";
import SiteLayout from "@/components/SiteLayout";
import { ErrorState } from "@/components/ui";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const dev = process.env.NODE_ENV !== "production";
  return (
    <SiteLayout>
      <div className="container-x py-20">
        <ErrorState
          network
          title="This page couldn’t be loaded"
          message={dev && error.message ? error.message : "The store service didn’t respond. Please try again."}
          onRetry={reset}
        />
        <p className="mt-6 text-center text-sm text-muted">
          or <Link href="/" className="font-semibold text-violet underline underline-offset-2">go back home</Link>
          {error.digest ? <span className="ml-2 text-xs">(ref {error.digest})</span> : null}
        </p>
      </div>
    </SiteLayout>
  );
}
