import * as vscode from 'vscode';
import { ProxyServer } from './proxy/ProxyServer';
import { ProfileManager } from './profile/ProfileManager';
import { BrowserPanel } from './webview/BrowserPanel';

let proxyServer: ProxyServer | undefined;
let profileManager: ProfileManager | undefined;

/**
 * Activate the extension
 */
export async function activate(context: vscode.ExtensionContext) {
  console.log('VS Code Browser extension is now active');

  // Initialize profile manager
  profileManager = new ProfileManager(context);

  // Initialize proxy server
  proxyServer = new ProxyServer(profileManager);
  const config = vscode.workspace.getConfiguration('vscode-browser');
  const preferredPort = config.get<number>('proxyPort', 0);
  
  try {
    await proxyServer.start(preferredPort);
  } catch (error) {
    vscode.window.showErrorMessage(
      `Failed to start proxy server: ${error instanceof Error ? error.message : String(error)}`
    );
    return;
  }

  // Register command: Open Browser
  const openBrowserCommand = vscode.commands.registerCommand(
    'vscode-browser.open',
    async () => {
      if (!proxyServer || !profileManager) {
        vscode.window.showErrorMessage('Browser extension not properly initialized');
        return;
      }

      const defaultUrl = config.get<string>('defaultUrl', 'https://www.google.com');
      const lastUrl = profileManager.getLastUrl();
      
      BrowserPanel.createOrShow(
        context.extensionUri,
        proxyServer,
        profileManager,
        lastUrl || defaultUrl
      );
    }
  );

  // Register command: Open URL
  const openUrlCommand = vscode.commands.registerCommand(
    'vscode-browser.openUrl',
    async () => {
      if (!proxyServer || !profileManager) {
        vscode.window.showErrorMessage('Browser extension not properly initialized');
        return;
      }

      const url = await vscode.window.showInputBox({
        prompt: 'Enter URL to open',
        placeHolder: 'https://example.com',
        validateInput: (value) => {
          if (!value) {
            return 'URL cannot be empty';
          }
          
          // Basic URL validation
          try {
            const testUrl = value.startsWith('http') ? value : `https://${value}`;
            new URL(testUrl);
            return null;
          } catch {
            return 'Invalid URL format';
          }
        }
      });

      if (url) {
        const fullUrl = url.startsWith('http') ? url : `https://${url}`;
        
        BrowserPanel.createOrShow(
          context.extensionUri,
          proxyServer,
          profileManager,
          fullUrl
        );
      }
    }
  );

  context.subscriptions.push(openBrowserCommand, openUrlCommand);

  // Listen for configuration changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (e) => {
      if (e.affectsConfiguration('vscode-browser.useGlobalProfile')) {
        if (profileManager) {
          await profileManager.toggleProfile();
          vscode.window.showInformationMessage(
            `Switched to ${profileManager.isUsingGlobalProfile() ? 'global' : 'workspace'} profile`
          );
        }
      }
    })
  );
}

/**
 * Deactivate the extension
 */
export async function deactivate() {
  console.log('VS Code Browser extension is deactivating');
  
  if (proxyServer) {
    await proxyServer.stop();
  }
}
