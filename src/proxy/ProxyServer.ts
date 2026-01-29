import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import { ProfileManager } from '../profile/ProfileManager';
import { HeaderRewriter } from './headerRewriter';
import { UrlRewriter } from './urlRewriter';
import { StoredCookie } from '../types';

/**
 * Local HTTP proxy server that strips frame-blocking headers
 * and manages cookies for the browser extension
 */
export class ProxyServer {
  private server: http.Server | null = null;
  private port: number = 0;
  private profileManager: ProfileManager;

  constructor(profileManager: ProfileManager) {
    this.profileManager = profileManager;
  }

  /**
   * Start the proxy server
   */
  async start(preferredPort: number = 0): Promise<number> {
    return new Promise((resolve, reject) => {
      console.log('[ProxyServer] start', { preferredPort });
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res).catch(error => {
          console.error('[ProxyServer] handleRequest error', error);
          res.statusCode = 500;
          res.end('Proxy error: ' + error.message);
        });
      });

      this.server.on('error', (error) => {
        console.error('[ProxyServer] server error', error);
        reject(error);
      });

      this.server.listen(preferredPort, '127.0.0.1', () => {
        const address = this.server!.address();
        if (address && typeof address === 'object') {
          this.port = address.port;
          console.log(`[ProxyServer] started`, { port: this.port });
          resolve(this.port);
        } else {
          reject(new Error('Failed to get server address'));
        }
      });
    });
  }

  /**
   * Stop the proxy server
   */
  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          console.log('Proxy server stopped');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Get the proxy base URL
   */
  getProxyBaseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /**
   * Fetch content through the proxy programmatically
   */
  async fetchUrl(url: string): Promise<{ content: string; contentType: string }> {
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith('https:') ? https : http;
      let targetUrl: URL;

      try {
        targetUrl = new URL(url);
      } catch (error) {
        reject(new Error('Invalid URL'));
        return;
      }

      // Get cookies for the domain
      const domain = targetUrl.hostname;
      const cookies = this.profileManager.getCookiesForDomain(domain);

      // Build headers
      const headers: http.OutgoingHttpHeaders = {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      };

      if (cookies.length > 0) {
        const cookieHeader = HeaderRewriter.buildCookieHeader(cookies);
        headers.cookie = cookieHeader;
      }

      const request = protocol.request(targetUrl, { headers }, (response) => {
        // Handle cookies
        const setCookies = HeaderRewriter.extractSetCookies(response.headers);
        if (setCookies.length > 0) {
          const parsedCookies = setCookies.map(sc => {
            const cookie = HeaderRewriter.parseSetCookie(sc);
            if (!cookie.domain) {
              cookie.domain = targetUrl.hostname;
            }
            if (!cookie.path) {
              cookie.path = '/';
            }
            return cookie as StoredCookie;
          });
          
          this.profileManager.setCookiesForDomain(targetUrl.hostname, parsedCookies);
        }

        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf-8');
          const contentType = response.headers['content-type'] || 'text/html';
          
          resolve({ content: body, contentType });
        });
      });

      request.on('error', reject);
      request.end();
    });
  }

  /**
   * Handle incoming proxy requests
   */
  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<void> {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const targetUrlParam = reqUrl.searchParams.get('url');

    console.log('[ProxyServer] request', {
      method: req.method,
      url: req.url,
      targetUrlParam,
    });

    if (!targetUrlParam) {
      res.statusCode = 400;
      res.end('Missing url parameter');
      return;
    }

    // Parse and validate target URL
    let targetUrl: URL;
    try {
      targetUrl = new URL(targetUrlParam);
      
      // Block dangerous protocols
      if (!['http:', 'https:'].includes(targetUrl.protocol)) {
        throw new Error('Invalid protocol');
      }
    } catch (error) {
      res.statusCode = 400;
      res.end('Invalid URL: ' + error);
      return;
    }

    // Get cookies for the domain
    const domain = targetUrl.hostname;
    const cookies = this.profileManager.getCookiesForDomain(domain);

    // Make request to target
    const protocol = targetUrl.protocol === 'https:' ? https : http;
    
    const outgoingHeaders = this.buildRequestHeaders(req, cookies);

    const proxyReq = protocol.request(
      targetUrl,
      {
        method: req.method,
        headers: outgoingHeaders,
      },
      (proxyRes) => {
        this.handleResponse(proxyRes, res, targetUrl);
      }
    );

    proxyReq.on('error', (error) => {
      console.error('[ProxyServer] request error', error);
      res.statusCode = 502;
      res.end('Bad Gateway: ' + error.message);
    });

    // Forward request body for POST, PUT, PATCH methods
    if (req.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      req.pipe(proxyReq);
    } else {
      proxyReq.end();
    }
  }

  /**
   * Build request headers with cookies
   */
  private buildRequestHeaders(
    req: http.IncomingMessage,
    cookies: StoredCookie[]
  ): http.OutgoingHttpHeaders {
    const headers: http.OutgoingHttpHeaders = {};

    // Copy incoming headers while filtering out host keys and undefined/null values
    if (req.headers) {
      for (const key of Object.keys(req.headers)) {
        const lowerKey = key.toLowerCase();
        // Skip host header - http.request will set it from targetUrl
        if (lowerKey === 'host') {
          continue;
        }
        const value = req.headers[key];
        // Skip undefined or null values
        if (value === undefined || value === null) {
          continue;
        }
        headers[key] = value;
      }
    }

    // Add cookies
    if (cookies.length > 0) {
      const cookieHeader = HeaderRewriter.buildCookieHeader(cookies);
      headers.cookie = cookieHeader;
    }

    return headers;
  }

  /**
   * Handle response from target server
   */
  private async handleResponse(
    proxyRes: http.IncomingMessage,
    res: http.ServerResponse,
    targetUrl: URL
  ): Promise<void> {
    console.log('[ProxyServer] response', {
      statusCode: proxyRes.statusCode,
      contentType: proxyRes.headers['content-type'],
      target: targetUrl.href,
    });

    // Extract and store cookies
    const setCookies = HeaderRewriter.extractSetCookies(proxyRes.headers);
    if (setCookies.length > 0) {
      const parsedCookies = setCookies.map(sc => {
        const cookie = HeaderRewriter.parseSetCookie(sc);
        // Set domain if not specified
        if (!cookie.domain) {
          cookie.domain = targetUrl.hostname;
        }
        // Set path if not specified
        if (!cookie.path) {
          cookie.path = '/';
        }
        return cookie as StoredCookie;
      });
      
      await this.profileManager.setCookiesForDomain(
        targetUrl.hostname,
        parsedCookies
      );
    }

    // Rewrite response headers
    const rewrittenHeaders = HeaderRewriter.rewriteResponseHeaders(proxyRes.headers);
    
    // Set status code
    res.statusCode = proxyRes.statusCode || 200;

    // Handle redirects for OAuth flows
    const statusCode = proxyRes.statusCode || 200;
    if (statusCode >= 300 && statusCode < 400 && rewrittenHeaders.location) {
      // Rewrite redirect location to go through proxy
      const redirectUrl = rewrittenHeaders.location as string;
      try {
        const absoluteUrl = new URL(redirectUrl, targetUrl.href).href;
        rewrittenHeaders.location = `${this.getProxyBaseUrl()}?url=${encodeURIComponent(absoluteUrl)}`;
      } catch (e) {
        // Keep original if URL parsing fails
      }
    }

    // Check if content is HTML
    const contentType = proxyRes.headers['content-type'] || '';
    const isHtml = contentType.includes('text/html');

    if (isHtml) {
      // Collect response body
      const chunks: Buffer[] = [];
      proxyRes.on('data', (chunk: Buffer) => chunks.push(chunk));
      proxyRes.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf-8');
        
        // Rewrite HTML
        const urlRewriter = new UrlRewriter(this.getProxyBaseUrl());
        const rewrittenBody = urlRewriter.rewriteHtml(body, targetUrl.href);
        
        // Update Content-Length
        rewrittenHeaders['content-length'] = Buffer.byteLength(rewrittenBody).toString();
        
        // Send response
        res.writeHead(res.statusCode, rewrittenHeaders);
        res.end(rewrittenBody);
      });
    } else {
      // Stream non-HTML content directly
      res.writeHead(res.statusCode, rewrittenHeaders);
      proxyRes.pipe(res);
    }
  }
}
