import { URL } from 'url';

/**
 * Rewrites URLs in HTML content to route through the proxy
 */
export class UrlRewriter {
  private proxyBaseUrl: string;

  constructor(proxyBaseUrl: string) {
    this.proxyBaseUrl = proxyBaseUrl;
  }

  /**
   * Rewrite HTML content to route resources through proxy
   */
  rewriteHtml(html: string, pageUrl: string): string {
    let rewritten = html;

    // Rewrite absolute URLs in href and src attributes
    rewritten = rewritten.replace(
      /(href|src)=["']([^"']+)["']/gi,
      (_match, attr, url) => {
        const rewrittenUrl = this.rewriteUrl(url, pageUrl);
        return `${attr}="${rewrittenUrl}"`;
      }
    );

    // Rewrite URLs in srcset attributes
    rewritten = rewritten.replace(
      /srcset=["']([^"']+)["']/gi,
      (_match, srcset) => {
        const rewrittenSrcset = srcset.replace(
          /([^\s,]+)/g,
          (urlWithSize: string) => {
            const parts = urlWithSize.trim().split(/\s+/);
            const url = parts[0];
            const size = parts[1] || '';
            const rewrittenUrl = this.rewriteUrl(url, pageUrl);
            return size ? `${rewrittenUrl} ${size}` : rewrittenUrl;
          }
        );
        return `srcset="${rewrittenSrcset}"`;
      }
    );

    // Rewrite URLs in style attributes
    rewritten = rewritten.replace(
      /style=["']([^"']+)["']/gi,
      (_match, style) => {
        const rewrittenStyle = this.rewriteCss(style, pageUrl);
        return `style="${rewrittenStyle}"`;
      }
    );

    // Rewrite URLs in inline style tags
    rewritten = rewritten.replace(
      /<style[^>]*>([\s\S]*?)<\/style>/gi,
      (match, css) => {
        const rewrittenCss = this.rewriteCss(css, pageUrl);
        return match.replace(css, rewrittenCss);
      }
    );

    // Inject navigation tracking script
    const trackingScript = this.getTrackingScript();
    rewritten = rewritten.replace('</head>', `${trackingScript}</head>`);

    return rewritten;
  }

  /**
   * Rewrite CSS content to route resources through proxy
   */
  private rewriteCss(css: string, pageUrl: string): string {
    return css.replace(
      /url\(["']?([^"')]+)["']?\)/gi,
      (_match, url) => {
        const rewrittenUrl = this.rewriteUrl(url.trim(), pageUrl);
        return `url("${rewrittenUrl}")`;
      }
    );
  }

  /**
   * Rewrite a single URL to route through proxy
   */
  private rewriteUrl(url: string, baseUrl: string): string {
    // Skip data URLs, javascript:, mailto:, etc.
    if (
      url.startsWith('data:') ||
      url.startsWith('javascript:') ||
      url.startsWith('mailto:') ||
      url.startsWith('tel:') ||
      url.startsWith('#')
    ) {
      return url;
    }

    try {
      // Resolve relative URLs
      const absoluteUrl = new URL(url, baseUrl).href;
      
      // Route through proxy
      return `${this.proxyBaseUrl}?url=${encodeURIComponent(absoluteUrl)}`;
    } catch (error) {
      // If URL parsing fails, return original
      return url;
    }
  }

  /**
   * Get the tracking script to inject into pages
   */
  private getTrackingScript(): string {
    return `
      <script>
        (function() {
          // Track navigation events and forward to parent
          function notifyNavigation() {
            if (window.parent !== window) {
              window.parent.postMessage({
                type: 'navigation',
                url: window.location.href,
                title: document.title
              }, '*');
            }
          }

          // Notify on load
          if (document.readyState === 'complete') {
            notifyNavigation();
          } else {
            window.addEventListener('load', notifyNavigation);
          }

          // Track title changes
          const titleObserver = new MutationObserver(notifyNavigation);
          if (document.querySelector('title')) {
            titleObserver.observe(document.querySelector('title'), {
              childList: true,
              characterData: true,
              subtree: true
            });
          }

          // Track clicks for navigation
          document.addEventListener('click', function(e) {
            const link = e.target.closest('a');
            if (link && link.href) {
              setTimeout(notifyNavigation, 100);
            }
          }, true);
        })();
      </script>
    `;
  }

  /**
   * Extract the original URL from a proxy URL
   */
  static extractOriginalUrl(proxyUrl: string): string | null {
    try {
      const url = new URL(proxyUrl);
      const originalUrl = url.searchParams.get('url');
      return originalUrl;
    } catch {
      return null;
    }
  }
}
