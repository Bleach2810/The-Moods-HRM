import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, parseAuthSessionCookie } from "@/utils/authCookie";

function isPathMatch(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function middleware(request: NextRequest) {
  const url = request.nextUrl.clone();
  const host = request.headers.get("host") || "";

  // Bỏ qua các tệp tĩnh, hình ảnh, favicon và API
  if (
    url.pathname.startsWith("/_next") ||
    url.pathname.startsWith("/api") ||
    url.pathname.startsWith("/favicon.ico") ||
    url.pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const hostname = host.split(":")[0];
  const parts = hostname.split(".");

  // Ví dụ: app.themoods.vn -> subdomain là "app"
  // app.localhost -> subdomain là "app"
  let subdomain = "";
  if (hostname.endsWith(".localhost")) {
    subdomain = hostname.replace(".localhost", "");
  } else {
    subdomain = parts.length > 2 ? parts[0] : "";
  }

  if (subdomain === "api") {
    return NextResponse.next();
  }

  if (subdomain === "app") {
    url.pathname = `/customer-site${url.pathname}`;
    return NextResponse.rewrite(url);
  }

  // Xác định đường dẫn thực tế để kiểm tra phân quyền
  const effectivePath = subdomain === "admin" ? `/admin-site${url.pathname}` : url.pathname;
  const isSuperAdminRoute =
    isPathMatch(effectivePath, "/super-admin") || isPathMatch(effectivePath, "/admin-site/super-admin");
  const isAdminRoute =
    isPathMatch(effectivePath, "/admin") || isPathMatch(effectivePath, "/admin-site/admin");
  const isStaffRoute =
    isPathMatch(effectivePath, "/staff") || isPathMatch(effectivePath, "/admin-site/staff");

  if (isSuperAdminRoute || isAdminRoute || isStaffRoute) {
    const rawCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
    const session = parseAuthSessionCookie(rawCookie);

    if (!session) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/";
      loginUrl.search = "";
      return NextResponse.redirect(loginUrl);
    }

    if (isSuperAdminRoute && session.roleId !== 1) {
      const fallbackUrl = request.nextUrl.clone();
      fallbackUrl.pathname = session.roleId === 2 ? "/admin" : "/staff";
      fallbackUrl.search = "";
      return NextResponse.redirect(fallbackUrl);
    }

    if (isAdminRoute && session.roleId !== 1 && session.roleId !== 2) {
      const fallbackUrl = request.nextUrl.clone();
      fallbackUrl.pathname = "/staff";
      fallbackUrl.search = "";
      return NextResponse.redirect(fallbackUrl);
    }
  }

  if (subdomain === "admin") {
    url.pathname = `/admin-site${url.pathname}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|assets|favicon.ico|sw.js).*)"],
};
