# VS Code Browser Extension

An embedded browser for VS Code with session persistence and frame-blocking bypass capabilities.

## Features

- **Embedded Browser**: Browse websites directly within VS Code
- **Session Persistence**: Maintains cookies and browsing history
- **Workspace/Global Profiles**: Choose between workspace-scoped or global session profiles
- **Frame-Blocking Bypass**: Proxies and rewrites content to bypass X-Frame-Options and CSP restrictions
- **Navigation Controls**: Back, forward, refresh, and URL bar

## Installation

1. Install dependencies:
```bash
npm install
```

2. Compile the extension:
```bash
npm run compile
```

3. Press F5 to open the Extension Development Host and test the extension

## Usage

### Commands

- **Browser: Open Browser** (`vscode-browser.open`) - Opens the browser with the default or last visited URL
- **Browser: Open URL** (`vscode-browser.openUrl`) - Opens the browser with a specific URL

### Configuration

Open VS Code settings and search for "Browser":

- `vscode-browser.defaultUrl` - Default URL to open (default: `https://www.google.com`)
- `vscode-browser.useGlobalProfile` - Use global profile across all workspaces (default: `false`)
- `vscode-browser.proxyPort` - Port for the local proxy server (default: `0` = auto-assign)

## Architecture

The extension consists of several key components:

### Extension Host (`src/extension.ts`)
- Manages extension lifecycle
- Registers commands
- Initializes proxy server and profile manager

### Proxy Server (`src/proxy/ProxyServer.ts`)
- Local HTTP proxy that strips frame-blocking headers
- Manages cookies for the browsing session
- Rewrites URLs to route through the proxy

### Profile Manager (`src/profile/ProfileManager.ts`)
- Stores and retrieves cookies per profile
- Supports workspace-scoped and global profiles
- Manages navigation history

### Webview Panel (`src/webview/BrowserPanel.ts`)
- Manages the webview that displays the browser
- Handles communication between webview and extension
- Controls navigation state

### URL and Header Rewriters
- `src/proxy/urlRewriter.ts` - Rewrites HTML/CSS content to route resources through proxy
- `src/proxy/headerRewriter.ts` - Strips X-Frame-Options and CSP headers

## Development

### File Structure
```
.
├── package.json           # Extension manifest
├── tsconfig.json         # TypeScript configuration
├── src/
│   ├── extension.ts      # Extension entry point
│   ├── types/
│   │   └── index.ts      # Type definitions
│   ├── proxy/
│   │   ├── ProxyServer.ts
│   │   ├── headerRewriter.ts
│   │   └── urlRewriter.ts
│   ├── profile/
│   │   └── ProfileManager.ts
│   └── webview/
│       ├── BrowserPanel.ts
│       └── getWebviewContent.ts
└── out/                  # Compiled output
```

### Building

```bash
# Compile TypeScript
npm run compile

# Watch mode for development
npm run watch
```

### Packaging

```bash
# Install vsce if not already installed
npm install -g @vscode/vsce

# Package the extension
vsce package
```

## Security Considerations

⚠️ **Important**: This extension intentionally bypasses security headers (X-Frame-Options, CSP) to enable embedding websites. Use with caution:

- Only browse trusted websites
- Be aware that some authentication flows may not work properly
- The proxy server runs locally and only accepts connections from 127.0.0.1

## Troubleshooting

### TypeScript Errors
The TypeScript errors about missing modules (`vscode`, `http`, `Buffer`, etc.) are expected during development. These will be resolved when you:
1. Run `npm install` to install dependencies
2. The VS Code extension API and Node.js types will be available

### Proxy Server Fails to Start
- Check if the configured port is already in use
- Try setting `vscode-browser.proxyPort` to `0` for auto-assignment

### Websites Don't Load
- Some websites have additional protections that can't be bypassed
- Check the VS Code developer console for errors (Help > Toggle Developer Tools)
- Try opening the website in an external browser first to verify it's accessible

## License

MIT
