"use client";

import { usePathname } from "next/navigation";

import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

function isAdminWorkspacePath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function StorefrontChrome({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname() ?? "/";
  const isAdminRoute = isAdminWorkspacePath(pathname);

  if (isAdminRoute) {
    return (
      <main id="main-content" className="min-h-screen flex-1">
        {children}
      </main>
    );
  }

  return (
    <div className="flex min-h-screen flex-col pb-16 md:pb-0">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <MobileBottomNav />
    </div>
  );
}
