"use client";

import { useState } from "react";
import Icon from "@/components/Icons";
import { cn } from "@/lib/format";

/** Lazy, decoded-async product image with a graceful fallback (remote catalogue hosts vary, so plain <img>). */
export default function ProductImage({
  src,
  alt,
  className,
  fit = "cover",
  priority = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
  priority?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !src || failedSrc === src;

  if (failed) {
    return (
      <div className={cn("grid h-full w-full place-items-center bg-mist text-muted", className)} role="img" aria-label={alt}>
        <Icon name="image" size={32} />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={cn("h-full w-full", fit === "cover" ? "object-cover" : "object-contain", className)}
    />
  );
}
