/**
 * Type definitions for the VS Code Browser extension
 */

/**
 * Message types sent between webview and extension host
 */
export enum MessageType {
  Navigate = 'navigate',
  Back = 'back',
  Forward = 'forward',
  Refresh = 'refresh',
  OpenExternal = 'openExternal',
  StateUpdate = 'stateUpdate',
  ProfileUpdate = 'profileUpdate',
  SecurityWarning = 'securityWarning'
}

/**
 * Message sent from webview to extension
 */
export interface WebviewMessage {
  type: MessageType;
  url?: string;
  data?: any;
}

/**
 * Navigation state
 */
export interface NavigationState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
}

/**
 * Cookie storage format
 */
export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number; // Unix timestamp
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

/**
 * Profile data structure
 */
export interface ProfileData {
  cookies: Map<string, StoredCookie[]>; // domain -> cookies
  navigationHistory: string[];
  lastUrl?: string;
}

/**
 * Proxy request context
 */
export interface ProxyContext {
  targetUrl: string;
  cookies: StoredCookie[];
  proxyBaseUrl: string;
}

/**
 * Proxy response data
 */
export interface ProxyResponse {
  statusCode: number;
  headers: Record<string, string | string[]>;
  body: Buffer | string;
  cookies?: StoredCookie[];
}
