import { IncomingHttpHeaders } from 'http';

/**
 * Rewrites HTTP response headers to make pages embeddable
 */
export class HeaderRewriter {
  /**
   * Remove or modify headers that block iframe embedding
   */
  static rewriteResponseHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
    const rewritten = { ...headers };

    // Remove X-Frame-Options header
    delete rewritten['x-frame-options'];

    // Remove Content-Security-Policy header completely to allow iframe embedding
    delete rewritten['content-security-policy'];

    // Remove COEP header that might interfere
    delete rewritten['cross-origin-embedder-policy'];

    // Allow cross-origin access (only if not already set)
    if (!rewritten['access-control-allow-origin']) {
      rewritten['access-control-allow-origin'] = '*';
    }
    
    // Preserve authentication headers - don't strip them
    // Keep Authorization, WWW-Authenticate, etc.

    return rewritten;
  }

  /**
   * Extract cookies from Set-Cookie headers
   */
  static extractSetCookies(headers: IncomingHttpHeaders): string[] {
    const setCookie = headers['set-cookie'];
    if (!setCookie) {
      return [];
    }
    return Array.isArray(setCookie) ? setCookie : [setCookie];
  }

  /**
   * Build Cookie header from cookie objects
   */
  static buildCookieHeader(cookies: Array<{ name: string; value: string }>): string {
    return cookies.map(c => `${c.name}=${c.value}`).join('; ');
  }

  /**
   * Parse Set-Cookie header into structured data
   */
  static parseSetCookie(setCookieHeader: string): {
    name: string;
    value: string;
    domain?: string;
    path?: string;
    expires?: number;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Strict' | 'Lax' | 'None';
  } {
    const parts = setCookieHeader.split(';').map(p => p.trim());
    const [nameValue, ...attributes] = parts;
    const [name, value] = nameValue.split('=');

    const cookie: any = {
      name: name.trim(),
      value: value || '',
    };

    attributes.forEach(attr => {
      const [key, val] = attr.split('=').map(s => s.trim());
      const lowerKey = key.toLowerCase();

      switch (lowerKey) {
        case 'domain':
          cookie.domain = val;
          break;
        case 'path':
          cookie.path = val;
          break;
        case 'expires':
          cookie.expires = new Date(val).getTime();
          break;
        case 'max-age':
          cookie.expires = Date.now() + parseInt(val, 10) * 1000;
          break;
        case 'httponly':
          cookie.httpOnly = true;
          break;
        case 'secure':
          cookie.secure = true;
          break;
        case 'samesite':
          cookie.sameSite = val as 'Strict' | 'Lax' | 'None';
          break;
      }
    });

    // For cross-origin contexts, ensure SameSite=None cookies are marked secure
    if (cookie.sameSite === 'None' && !cookie.secure) {
      cookie.secure = true;
    }

    return cookie;
  }
}
