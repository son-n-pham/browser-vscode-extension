# VS Code Browser Extension Architecture

## Scope and Assumptions
- Must support most sites even if they block iframing via X-Frame-Options or CSP `frame-ancestors`.
- Use an extension-managed local HTTP(S) proxy and rewriter to make pages embeddable in a VS Code Webview.
- Session persistence is **per-workspace by default**, with an **opt-in global profile** that can be shared across workspaces.

## Technology Stack
- **Extension Host:** TypeScript, VS Code Extension API.
- **Webview UI:** HTML/CSS/TypeScript bundled with Vite or esbuild.
- **Embedded Rendering:** VS Code Webview (Chromium-based iframe).
- **Proxy/Rewriter:** Node.js HTTP(S) server inside extension host.
- **Storage:** `ExtensionContext.workspaceState` for workspace profile; `ExtensionContext.globalState` for global profile; optional encrypted secrets in `SecretStorage` for sensitive tokens.
- **Messaging:** `webview.postMessage` and `onDidReceiveMessage`.

## Project File Structure
```
.
├─ ARCHITECTURE.md
├─ package.json
├─ tsconfig.json
├─ src
│  ├─ extension.ts
│  ├─ commands
│  │  ├─ openBrowser.ts
│  │  └─ toggleProfile.ts
│  ├─ webview
│  │  ├─ panel.ts
│  │  ├─ state.ts
│  │  └─ assets
│  │     ├─ index.html
│  │     ├─ app.ts
│  │     └─ styles.css
│  ├─ proxy
│  │  ├─ server.ts
│  │  ├─ rewriter.ts
│  │  ├─ cookieStore.ts
│  │  └─ cert.ts
│  ├─ persistence
│  │  ├─ profileStore.ts
│  │  └─ secureStore.ts
│  └─ utils
│     ├─ url.ts
│     └─ logging.ts
├─ media
│  └─ icon.png
└─ scripts
   └─ build-webview.ts
```

## Component Design

### 1. Extension Activation and Commands
- **Activation Events**: `onCommand:browser.open`, `onCommand:browser.toggleProfile`.
- **Commands**
  - `browser.open`: opens or reveals the browser webview panel.
  - `browser.toggleProfile`: switch between workspace and global session profiles.
- **Responsibilities**
  - Initialize proxy server on activation.
  - Track active webview panels.
  - Manage profile selection and storage bindings.

### 2. Webview Panel Management
- **Panel Factory**: `src/webview/panel.ts` creates a singleton panel per window.
- **Lifecycle**
  - `retainContextWhenHidden: true` to preserve navigation state.
  - Dispose handler stops navigation timers and unsubscribes listeners.
- **Resources**
  - Uses `asWebviewUri` for local assets.
  - Applies a strict webview CSP allowing only the extension’s scripts and styles.

### 3. Browser Content Loading Approach
- **Proxy URL**: Webview loads pages via `http://127.0.0.1:{port}/browse?url=<encoded>`.
- **Rewriter**
  - Removes or modifies `X-Frame-Options` and `Content-Security-Policy` headers.
  - Rewrites links, forms, scripts, and resource URLs to route through the proxy.
  - Injects a small client script to surface navigation events to the extension.
- **Mixed Content**
  - Proxy upgrades `http` to `https` where possible.
  - Allows `http` only when necessary and flagged as non-secure in UI.

### 4. Navigation State Management
- **State Model**: URL, title, back/forward availability, loading status.
- **Source of Truth**
  - Webview tracks iframe navigation events and reports to extension host.
  - Extension host persists session and pushes state to webview on restore.
- **Controls**
  - URL bar, Back, Forward, Refresh; all implemented in webview UI and sent via messaging.

### 5. Session and Cookie Persistence Strategy
- **Cookie Store**
  - Proxy manages cookies via `Set-Cookie` and `Cookie` headers.
  - Cookies are stored in `cookieStore.ts` with domain/path/expiry logic.
- **Profiles**
  - Workspace profile stored in `workspaceState`.
  - Global profile stored in `globalState`, opt-in via `browser.toggleProfile`.
- **Sensitive Tokens**
  - Store OAuth refresh tokens or session secrets in `SecretStorage` if needed.
- **Persistence Format**
  - JSON map: `{ domain -> [cookie] }` with encryption for secure fields.

### 6. Communication Between Extension and Webview
- **Commands from Webview**
  - `navigate`, `back`, `forward`, `refresh`, `setProfile`.
- **Events from Extension**
  - `stateUpdate`, `profileUpdate`, `securityWarning`.
- **Messaging Contract**
  - Typed message schema in `src/webview/state.ts` for validation.

## Key Implementation Considerations

### Webview Limitations and Workarounds
- **Iframe Restrictions**: Many sites block embedding. The proxy/rewriter removes these restrictions and rewrites resources.
- **CSP Conflicts**: Rewriter adjusts CSP headers to allow in-webview execution.
- **Cross-Origin**: Proxy funnels all requests to avoid mixed-origin iframe issues.

### Security Considerations
- **CSP for Webview**
  - Allow scripts/styles only from extension media URIs.
  - Disallow `unsafe-eval`.
- **Proxy Hardening**
  - Only allow browsing to explicit URLs and block `file://` and local network ranges.
  - Rate-limit and enforce max payload size.
- **User Trust**
  - Show warnings when disabling security headers.
  - Offer a per-site allowlist for rewriting.

### Logins and Session Persistence
- **Cookie Integrity**
  - Preserve `HttpOnly`, `Secure`, and `SameSite` attributes in storage.
  - Respect expiry and delete on logout.
- **Potential Gaps**
  - Some auth flows rely on browser features not available in webview; fall back to external browser with import of cookies where possible.

### Extension ⇄ Webview Communication
- **Resilience**
  - Re-send last known state on webview reloads.
  - Debounce navigation updates to prevent UI jitter.
- **Validation**
  - Strictly validate all incoming messages and sanitize URLs.

## Mermaid Diagram
```mermaid
flowchart LR
  A[Extension Host] --> B[Proxy Server]
  A --> C[Webview Panel]
  C --> D[Embedded Page via Proxy]
  B --> E[Cookie Store]
  A --> F[Profile Store]
```

## Summary of Tradeoffs
- **Proxy/Rewriter** enables broad site compatibility but increases complexity and security responsibilities.
- **Workspace profile by default** balances privacy and isolation; **global profile** adds convenience with opt-in.
- **Webview CSP and strict URL validation** are mandatory to mitigate elevated risk from embedded web content.
