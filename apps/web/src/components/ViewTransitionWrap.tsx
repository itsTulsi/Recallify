'use client';

import * as React from 'react';

type VTComp = React.ComponentType<{ name?: string; children: React.ReactNode }>;

const reactExports = React as unknown as {
  ViewTransition?: VTComp;
  unstable_ViewTransition?: VTComp;
};

const NativeViewTransition: VTComp | null =
  reactExports.ViewTransition ?? reactExports.unstable_ViewTransition ?? null;

/**
 * Uses React's native <ViewTransition> when exported by the framework runtime,
 * and falls back cleanly to CSS `view-transition-name` for `document.startViewTransition`.
 */
export function ViewTransitionWrap({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  if (NativeViewTransition) {
    return <NativeViewTransition name={name}>{children}</NativeViewTransition>;
  }
  return <div style={{ viewTransitionName: name }}>{children}</div>;
}
