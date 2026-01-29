import * as vscode from 'vscode';
import { getWebviewContent } from './getWebviewContent';
import { MessageType, WebviewMessage, NavigationState } from '../types';
import { ProfileManager } from '../profile/ProfileManager';
import { ProxyServer } from '../proxy/ProxyServer';

/**
 * Manages the browser webview panel
 */
export class BrowserPanel {
  public static currentPanel: BrowserPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly proxyServer: ProxyServer;
  private readonly profileManager: ProfileManager;
  private disposables: vscode.Disposable[] = [];
  private navigationState: NavigationState;
  private history: string[] = [];
  private historyIndex: number = -1;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    proxyServer: ProxyServer,
    profileManager: ProfileManager,
    initialUrl?: string
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.proxyServer = proxyServer;
    this.profileManager = profileManager;
    
    const startUrl = initialUrl || 'https://www.google.com';
    this.navigationState = {
      url: startUrl,
      title: 'Browser',
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
    };

    // Set initial loading HTML
    const initialHtml = getWebviewContent(
      this.panel.webview,
      this.extensionUri,
      'data:text/html,<html><body><h1>Loading...</h1></body></html>'
    );
    console.log('[BrowserPanel] webview.options', this.panel.webview.options);
    console.log('[BrowserPanel] initial webview.html length', initialHtml ? initialHtml.length : 0);
    this.panel.webview.html = initialHtml;

    // Load initial URL
    this.navigateTo(startUrl);

    // Handle panel disposal
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    // Handle messages from the webview
    this.panel.webview.onDidReceiveMessage(
      (message: WebviewMessage) => this.handleMessage(message),
      null,
      this.disposables
    );
  }

  /**
   * Create or show the browser panel
   */
  public static createOrShow(
    extensionUri: vscode.Uri,
    proxyServer: ProxyServer,
    profileManager: ProfileManager,
    initialUrl?: string
  ): BrowserPanel {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    // If we already have a panel, show it
    if (BrowserPanel.currentPanel) {
      BrowserPanel.currentPanel.panel.reveal(column);
      
      // Navigate to new URL if provided
      if (initialUrl) {
        BrowserPanel.currentPanel.navigateTo(initialUrl);
      }
      
      return BrowserPanel.currentPanel;
    }

    // Otherwise, create a new panel
    const panel = vscode.window.createWebviewPanel(
      'vscodeBrowser',
      'Browser',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [extensionUri],
      }
    );

    BrowserPanel.currentPanel = new BrowserPanel(
      panel,
      extensionUri,
      proxyServer,
      profileManager,
      initialUrl
    );

    return BrowserPanel.currentPanel;
  }

  /**
   * Navigate to a URL
   */
  public async navigateTo(url: string): Promise<void> {
    try {
      this.navigationState.isLoading = true;
      console.log('[BrowserPanel] navigateTo start', { url });
      
      // Update history
      if (this.historyIndex < this.history.length - 1) {
        this.history = this.history.slice(0, this.historyIndex + 1);
      }
      this.history.push(url);
      this.historyIndex = this.history.length - 1;
      
      // Update navigation state
      this.navigationState.url = url;
      this.navigationState.canGoBack = this.historyIndex > 0;
      this.navigationState.canGoForward = this.historyIndex < this.history.length - 1;
      this.navigationState.isLoading = false;
      
      // Build proxy URL
      const proxyUrl = `${this.proxyServer.getProxyBaseUrl()}?url=${encodeURIComponent(url)}`;
      console.log('[BrowserPanel] proxyUrl', { proxyUrl });
      
      // Update webview with iframe loading proxy URL
      const pageHtml = getWebviewContent(
        this.panel.webview,
        this.extensionUri,
        proxyUrl,
        url,
        this.navigationState
      );
      console.log('[BrowserPanel] webview.options', this.panel.webview.options);
      console.log('[BrowserPanel] pageHtml length', pageHtml ? pageHtml.length : 0);
      this.panel.webview.html = pageHtml;
      
      // Save last URL
      await this.profileManager.setLastUrl(url);
      console.log('[BrowserPanel] navigateTo complete', { url });
      
    } catch (error) {
      this.navigationState.isLoading = false;
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[BrowserPanel] navigateTo error', { url, errorMessage, error });
      const errorHtml = `data:text/html,<html><body><h1>Error loading page</h1><p>${encodeURIComponent(errorMessage)}</p></body></html>`;
      this.panel.webview.html = getWebviewContent(
        this.panel.webview,
        this.extensionUri,
        errorHtml,
        url,
        this.navigationState
      );
    }
  }

  /**
   * Navigate back
   */
  public async goBack(): Promise<void> {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      const url = this.history[this.historyIndex];
      await this.navigateTo(url);
    }
  }

  /**
   * Navigate forward
   */
  public async goForward(): Promise<void> {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      const url = this.history[this.historyIndex];
      await this.navigateTo(url);
    }
  }

  /**
   * Refresh current page
   */
  public async refresh(): Promise<void> {
    if (this.navigationState.url) {
      await this.navigateTo(this.navigationState.url);
    }
  }

  /**
   * Handle messages from the webview
   */
  private async handleMessage(message: WebviewMessage): Promise<void> {
    switch (message.type) {
      case MessageType.Navigate:
        if (message.url) {
          await this.navigateTo(message.url);
        }
        break;

      case MessageType.Back:
        await this.goBack();
        break;

      case MessageType.Forward:
        await this.goForward();
        break;

      case MessageType.Refresh:
        await this.refresh();
        break;

      case MessageType.OpenExternal: {
        const targetUrl = message.url?.trim() || this.navigationState.url;
        if (targetUrl) {
          const normalizedUrl = targetUrl.startsWith('http://') || targetUrl.startsWith('https://')
            ? targetUrl
            : `https://${targetUrl}`;
          console.log('[BrowserPanel] openInWebview', { normalizedUrl });
          await this.navigateTo(normalizedUrl);
        }
        break;
      }
    }
  }

  /**
   * Dispose of the panel
   */
  public dispose(): void {
    BrowserPanel.currentPanel = undefined;

    // Clean up resources
    this.panel.dispose();

    while (this.disposables.length) {
      const disposable = this.disposables.pop();
      if (disposable) {
        disposable.dispose();
      }
    }
  }
}
