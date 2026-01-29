import * as vscode from 'vscode';
import { ProfileData, StoredCookie } from '../types';

/**
 * Manages browser profiles and session persistence
 * Supports both workspace-scoped and global profiles
 */
export class ProfileManager {
  private workspaceState: vscode.Memento;
  private globalState: vscode.Memento;
  private useGlobalProfile: boolean;
  private currentProfile: ProfileData;

  constructor(context: vscode.ExtensionContext) {
    this.workspaceState = context.workspaceState;
    this.globalState = context.globalState;
    this.useGlobalProfile = vscode.workspace.getConfiguration('vscode-browser').get('useGlobalProfile', false);
    this.currentProfile = this.loadProfile();
  }

  /**
   * Load the current profile from storage
   */
  private loadProfile(): ProfileData {
    const state = this.useGlobalProfile ? this.globalState : this.workspaceState;
    const stored = state.get<any>('browserProfile');

    if (!stored) {
      return {
        cookies: new Map<string, StoredCookie[]>(),
        navigationHistory: [],
      };
    }

    // Deserialize cookies from storage format
    const cookiesMap = new Map<string, StoredCookie[]>();
    if (stored.cookies) {
      Object.entries(stored.cookies).forEach(([domain, cookies]) => {
        cookiesMap.set(domain, cookies as StoredCookie[]);
      });
    }

    return {
      cookies: cookiesMap,
      navigationHistory: stored.navigationHistory || [],
      lastUrl: stored.lastUrl,
    };
  }

  /**
   * Save the current profile to storage
   */
  async saveProfile(): Promise<void> {
    const state = this.useGlobalProfile ? this.globalState : this.workspaceState;

    // Serialize cookies to storage format
    const cookiesObject: Record<string, StoredCookie[]> = {};
    this.currentProfile.cookies.forEach((cookies, domain) => {
      // Filter out expired cookies
      const validCookies = cookies.filter(cookie => {
        if (!cookie.expires) {
          return true;
        }
        return cookie.expires > Date.now();
      });
      if (validCookies.length > 0) {
        cookiesObject[domain] = validCookies;
      }
    });

    await state.update('browserProfile', {
      cookies: cookiesObject,
      navigationHistory: this.currentProfile.navigationHistory,
      lastUrl: this.currentProfile.lastUrl,
    });
  }

  /**
   * Get cookies for a specific domain
   */
  getCookiesForDomain(domain: string): StoredCookie[] {
    const cookies: StoredCookie[] = [];
    
    // Get exact domain match and parent domains
    this.currentProfile.cookies.forEach((domainCookies, cookieDomain) => {
      if (domain === cookieDomain || domain.endsWith('.' + cookieDomain) || 
          ('.' + domain) === cookieDomain) {
        cookies.push(...domainCookies.filter(cookie => {
          // Check expiry
          if (cookie.expires && cookie.expires < Date.now()) {
            return false;
          }
          return true;
        }));
      }
    });

    return cookies;
  }

  /**
   * Store cookies for a domain
   */
  async setCookiesForDomain(domain: string, cookies: StoredCookie[]): Promise<void> {
    // Merge with existing cookies
    const existingCookies = this.currentProfile.cookies.get(domain) || [];
    
    // Update or add new cookies
    cookies.forEach(newCookie => {
      const existingIndex = existingCookies.findIndex(
        c => c.name === newCookie.name && c.path === newCookie.path
      );
      
      if (existingIndex >= 0) {
        existingCookies[existingIndex] = newCookie;
      } else {
        existingCookies.push(newCookie);
      }
    });

    this.currentProfile.cookies.set(domain, existingCookies);
    await this.saveProfile();
  }

  /**
   * Add URL to navigation history
   */
  async addToHistory(url: string): Promise<void> {
    if (!this.currentProfile.navigationHistory.includes(url)) {
      this.currentProfile.navigationHistory.push(url);
      // Keep only last 100 entries
      if (this.currentProfile.navigationHistory.length > 100) {
        this.currentProfile.navigationHistory.shift();
      }
    }
    this.currentProfile.lastUrl = url;
    await this.saveProfile();
  }

  /**
   * Get the last visited URL
   */
  getLastUrl(): string | undefined {
    return this.currentProfile.lastUrl;
  }

  /**
   * Set the last visited URL
   */
  async setLastUrl(url: string): Promise<void> {
    this.currentProfile.lastUrl = url;
    await this.saveProfile();
  }

  /**
   * Toggle between workspace and global profile
   */
  async toggleProfile(): Promise<void> {
    this.useGlobalProfile = !this.useGlobalProfile;
    await vscode.workspace.getConfiguration('vscode-browser').update(
      'useGlobalProfile',
      this.useGlobalProfile,
      vscode.ConfigurationTarget.Global
    );
    
    // Reload profile
    this.currentProfile = this.loadProfile();
  }

  /**
   * Check if using global profile
   */
  isUsingGlobalProfile(): boolean {
    return this.useGlobalProfile;
  }

  /**
   * Clear all profile data
   */
  async clearProfile(): Promise<void> {
    this.currentProfile = {
      cookies: new Map<string, StoredCookie[]>(),
      navigationHistory: [],
    };
    await this.saveProfile();
  }
}
