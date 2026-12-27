import { cookieIdentityKey, toRemoveDetails, toSetDetails } from "./cookieIdentity";
import { toSerializableCookie } from "./exportFormats";
import { isPublicSuffix, siteDomainFromHostname, siteOriginPatterns } from "./originPatterns";
import type { SerializableCookie } from "./types";

export interface ActivePage {
  tabId?: number;
  url: string;
  origin: string;
  siteDomain: string;
  siteOriginPatterns: string[];
}

export function isChromeExtensionRuntime(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.tabs && chrome.cookies && chrome.permissions);
}

export async function getActivePage(): Promise<ActivePage> {
  // getCurrent() returns a tab only when popup.html itself is open as a tab, not in the action popup.
  const ownTab = await getCurrentTab();
  let tab: chrome.tabs.Tab | undefined;

  // When popup.html is opened as a tab (E2E), use the most recent web page instead.
  // Any other unsupported active tab is an error: never act on a site the user is not looking at.
  if (ownTab) {
    tab = (await queryTabs({}))
      .filter((candidate) => isSupportedTabUrl(candidate.url))
      .sort((left, right) => (right.lastAccessed ?? 0) - (left.lastAccessed ?? 0))[0];
  } else {
    tab = (await queryActiveTabWithRetry())[0];
  }
  if (!tab?.url || !isSupportedTabUrl(tab.url)) {
    throw new Error("Cookie access is available for http and https pages.");
  }

  const parsed = new URL(tab.url);
  const siteDomain = siteDomainFromHostname(parsed.hostname);

  return {
    tabId: tab.id,
    url: parsed.href,
    origin: parsed.origin,
    siteDomain,
    siteOriginPatterns: siteOriginPatterns(siteDomain, parsed.protocol)
  };
}

async function getCurrentTab(): Promise<chrome.tabs.Tab | undefined> {
  return new Promise((resolve) => chrome.tabs.getCurrent(resolve));
}

async function queryActiveTabWithRetry(): Promise<chrome.tabs.Tab[]> {
  let result: chrome.tabs.Tab[] = [];

  for (let attempt = 0; attempt < 10; attempt += 1) {
    result = await queryTabs({ active: true, lastFocusedWindow: true });
    if (result[0]?.url) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return result;
}

function isSupportedTabUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function queryTabs(queryInfo: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]> {
  return new Promise((resolve, reject) => {
    chrome.tabs.query(queryInfo, (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(result);
    });
  });
}

export async function hasOriginPermissions(originPatterns: string[]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    chrome.permissions.contains({ origins: originPatterns }, (hasPermission) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(hasPermission);
    });
  });
}

export async function requestOriginPermissions(originPatterns: string[]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    chrome.permissions.request({ origins: originPatterns }, (granted) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(granted);
    });
  });
}

export async function loadCookiesForUrl(url: string): Promise<SerializableCookie[]> {
  return (await getCookies({ url })).map(toSerializableCookie);
}

export async function loadCookiesForSite(page: ActivePage): Promise<SerializableCookie[]> {
  const [domainCookies, urlCookies] = await Promise.all([
    // A domain query on a public suffix would return other people's sites.
    isPublicSuffix(page.siteDomain) ? Promise.resolve([]) : getCookies({ domain: page.siteDomain }),
    getCookies({ url: page.url })
  ]);

  return uniqueCookies([...domainCookies, ...urlCookies].map(toSerializableCookie));
}

async function getCookies(details: chrome.cookies.GetAllDetails): Promise<chrome.cookies.Cookie[]> {
  return new Promise((resolve, reject) => {
    chrome.cookies.getAll(details, (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(result);
    });
  });
}

function uniqueCookies(cookies: SerializableCookie[]): SerializableCookie[] {
  const map = new Map<string, SerializableCookie>();
  for (const cookie of cookies) {
    map.set(cookieIdentityKey(cookie), cookie);
  }
  return [...map.values()];
}

export async function removeCookie(cookie: SerializableCookie): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    chrome.cookies.remove(toRemoveDetails(cookie), () => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}

export async function setCookie(cookie: SerializableCookie): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    chrome.cookies.set(toSetDetails(cookie), () => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}

export async function replaceCookie(previous: SerializableCookie, next: SerializableCookie): Promise<void> {
  if (cookieIdentityKey(previous) === cookieIdentityKey(next)) {
    await setCookie(next);
    return;
  }

  // Remove first: removing afterwards could also match the new cookie's name and URL.
  await removeCookie(previous);
  try {
    await setCookie(next);
  } catch (error) {
    await setCookie(previous);
    throw error;
  }
}

export async function getStoredExportFormat(): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get("exportFormat", (result) => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve(result.exportFormat);
    });
  });
}

export async function setStoredExportFormat(format: string): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ exportFormat: format }, () => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}
