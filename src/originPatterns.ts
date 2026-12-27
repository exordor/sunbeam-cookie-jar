import { getDomain, getPublicSuffix } from "tldts";

// Private suffixes (github.io, vercel.app, ...) separate sites owned by different people.
const PSL_OPTIONS = { allowPrivateDomains: true };

export function siteDomainFromHostname(hostname: string): string {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || isIpAddress(host)) {
    return host;
  }

  return getDomain(host, PSL_OPTIONS) ?? host;
}

export function isPublicSuffix(host: string): boolean {
  return getPublicSuffix(host, PSL_OPTIONS) === host;
}

export function siteOriginPatterns(siteDomain: string, protocol: string): string[] {
  const normalizedDomain = siteDomain.trim().toLowerCase().replace(/\.$/, "");
  const schemes = normalSiteSchemes(protocol);
  const hosts = [normalizedDomain];

  if (shouldIncludeSubdomains(normalizedDomain)) {
    hosts.push(`*.${normalizedDomain}`);
  }

  return [...new Set(schemes.flatMap((scheme) => hosts.map((host) => `${scheme}://${host}/*`)))];
}

export function originPatternMatchesOrigin(pattern: string, origin: string): boolean {
  const parsedPattern = parseOriginPattern(pattern);
  if (!parsedPattern) {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  const originScheme = parsedOrigin.protocol.replace(/:$/, "");
  const originHost = parsedOrigin.hostname.toLowerCase();
  const schemeMatches = parsedPattern.scheme === "*" || parsedPattern.scheme === originScheme;
  if (!schemeMatches) {
    return false;
  }

  if (parsedPattern.host.startsWith("*.")) {
    const domain = parsedPattern.host.slice(2);
    return originHost === domain || originHost.endsWith(`.${domain}`);
  }

  return parsedPattern.host === "*" || parsedPattern.host === originHost;
}

function normalSiteSchemes(protocol: string): string[] {
  if (protocol === "http:" || protocol === "https:") {
    return ["http", "https"];
  }
  return [protocol.replace(/:$/, "")];
}

function shouldIncludeSubdomains(host: string): boolean {
  return Boolean(host) && host !== "localhost" && !isIpAddress(host) && !isPublicSuffix(host);
}

function isIpAddress(host: string): boolean {
  return isIpv4Address(host) || host.includes(":");
}

function isIpv4Address(host: string): boolean {
  const parts = host.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => {
      if (!/^\d+$/.test(part)) {
        return false;
      }
      const value = Number(part);
      return value >= 0 && value <= 255;
    })
  );
}

function parseOriginPattern(pattern: string): { scheme: string; host: string } | null {
  const match = /^(\*|https?|file|ftp):\/\/([^/]+)\/\*$/.exec(pattern.trim().toLowerCase());
  if (!match) {
    return null;
  }
  return {
    scheme: match[1],
    host: match[2]
  };
}
