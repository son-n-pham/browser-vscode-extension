import * as vscode from 'vscode';
import { NavigationState } from '../types';

/**
 * Generate HTML content for the browser webview with iframe
 */
export function getWebviewContent(
  _webview: vscode.Webview,
  _extensionUri: vscode.Uri,
  proxyUrl: string,
  currentUrl?: string,
  navState?: NavigationState
): string {
  const url = currentUrl || navState?.url || '';
  const canGoBack = navState?.canGoBack ?? false;
  const canGoForward = navState?.canGoForward ?? false;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Browser</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: var(--vscode-font-family);
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .toolbar {
      display: flex;
      align-items: center;
      padding: 8px;
      background-color: var(--vscode-editor-background);
      border-bottom: 1px solid var(--vscode-panel-border);
      gap: 8px;
      flex-shrink: 0;
    }

    .toolbar button {
      background-color: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 6px 12px;
      cursor: pointer;
      border-radius: 2px;
      font-size: 13px;
    }

    .toolbar button:hover:not(:disabled) {
      background-color: var(--vscode-button-hoverBackground);
    }

    .toolbar button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .toolbar input {
      flex: 1;
      padding: 6px 12px;
      background-color: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 2px;
      font-size: 13px;
      outline: none;
    }

    .toolbar input:focus {
      border-color: var(--vscode-focusBorder);
    }

    .content-container {
      flex: 1;
      overflow: hidden;
      background-color: white;
      position: relative;
    }

    .content-container iframe {
      width: 100%;
      height: 100%;
      border: none;
      display: block;
    }

    .status-bar {
      display: flex;
      align-items: center;
      padding: 4px 8px;
      background-color: var(--vscode-statusBar-background);
      color: var(--vscode-statusBar-foreground);
      font-size: 12px;
      border-top: 1px solid var(--vscode-panel-border);
      flex-shrink: 0;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button id="back-btn" title="Back" ${!canGoBack ? 'disabled' : ''}>◀</button>
    <button id="forward-btn" title="Forward" ${!canGoForward ? 'disabled' : ''}>▶</button>
    <button id="refresh-btn" title="Refresh">⟳</button>
    <input type="text" id="url-input" placeholder="Enter URL..." value="${url}">
    <button id="go-btn">Go</button>
  </div>

  <div class="content-container" id="content">
    <iframe 
      src="${proxyUrl}" 
      sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals"
      title="Browser Content"
    ></iframe>
  </div>

  <div class="status-bar">
    <span id="status-text">${url || 'Ready'}</span>
    <button id="open-external-btn" title="Open in default browser" style="margin-left:auto;">Open in Browser</button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    const urlInput = document.getElementById('url-input');
    const backBtn = document.getElementById('back-btn');
    const forwardBtn = document.getElementById('forward-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const goBtn = document.getElementById('go-btn');
    const openExternalBtn = document.getElementById('open-external-btn');

    // Navigation functions
    function navigate(url) {
      if (!url) return;
      
      // Ensure URL has protocol
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url;
      }

      vscode.postMessage({
        type: 'navigate',
        url: url
      });
    }

    function goBack() {
      vscode.postMessage({
        type: 'back'
      });
    }

    function goForward() {
      vscode.postMessage({
        type: 'forward'
      });
    }

    function refresh() {
      vscode.postMessage({
        type: 'refresh'
      });
    }

    function openExternal() {
      const url = urlInput.value || '';
      vscode.postMessage({
        type: 'openExternal',
        url: url
      });
    }

    // Event listeners
    backBtn.addEventListener('click', goBack);
    forwardBtn.addEventListener('click', goForward);
    refreshBtn.addEventListener('click', refresh);
    goBtn.addEventListener('click', () => navigate(urlInput.value));
    openExternalBtn.addEventListener('click', openExternal);
    
    urlInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        navigate(urlInput.value);
      }
    });
  </script>
</body>
</html>`;
}
