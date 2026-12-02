import { managementAuthStorage } from './api';

type EventHandler = (event: any) => void;
type ConnectionHandler = (connected: boolean) => void;

/**
 * Singleton SSE Manager for Management Portal.
 * Keeps a single EventSource connection open across module navigations
 * so navigating between pages never aborts the stream.
 */
class ManagementRealtimeManager {
  private eventSource: EventSource | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private eventHandlers = new Set<EventHandler>();
  private connectionHandlers = new Set<ConnectionHandler>();
  private connected = false;
  private activeToken: string | null = null;

  public subscribe(
    onEvent: EventHandler,
    onConnectionChange?: ConnectionHandler
  ): () => void {
    this.eventHandlers.add(onEvent);
    if (onConnectionChange) {
      this.connectionHandlers.add(onConnectionChange);
      onConnectionChange(this.connected);
    }

    this.ensureConnected();

    return () => {
      this.eventHandlers.delete(onEvent);
      if (onConnectionChange) {
        this.connectionHandlers.delete(onConnectionChange);
      }
    };
  }

  public disconnect(): void {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    this.activeToken = null;
    this.setConnected(false);
  }

  private setConnected(next: boolean): void {
    if (this.connected !== next) {
      this.connected = next;
      this.connectionHandlers.forEach((cb) => {
        try {
          cb(next);
        } catch {
          // ignore subscriber errors
        }
      });
    }
  }

  private handleMessage = (e: MessageEvent) => {
    try {
      const parsed = JSON.parse(e.data);
      this.eventHandlers.forEach((cb) => {
        try {
          cb(parsed);
        } catch {
          // ignore subscriber errors
        }
      });
    } catch (err) {
      console.error('Error parsing SSE management update:', err);
    }
  };

  private ensureConnected(): void {
    const token = managementAuthStorage.getToken();
    if (!token) {
      this.disconnect();
      return;
    }

    if (
      this.eventSource &&
      this.activeToken === token &&
      this.eventSource.readyState !== EventSource.CLOSED
    ) {
      return;
    }

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    try {
      this.activeToken = token;
      const es = new EventSource(`/api/management/events-stream?token=${encodeURIComponent(token)}`);
      this.eventSource = es;

      es.onopen = () => {
        this.setConnected(true);
      };

      es.addEventListener('connected', () => {
        this.setConnected(true);
      });

      es.addEventListener('management_dashboard_event', this.handleMessage);
      es.addEventListener('management_dashboard_update', this.handleMessage);
      es.onmessage = this.handleMessage;

      es.onerror = () => {
        this.setConnected(false);
        if (this.eventSource === es) {
          es.close();
          this.eventSource = null;
        }
        if (this.eventHandlers.size > 0 && managementAuthStorage.getToken()) {
          this.reconnectTimeout = setTimeout(() => this.ensureConnected(), 3000);
        }
      };
    } catch (err) {
      console.error('Failed to connect to management SSE stream:', err);
      this.setConnected(false);
      if (this.eventHandlers.size > 0 && managementAuthStorage.getToken()) {
        this.reconnectTimeout = setTimeout(() => this.ensureConnected(), 5000);
      }
    }
  }
}

export const managementRealtime = new ManagementRealtimeManager();
