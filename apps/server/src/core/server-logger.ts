import type { KeyExchangeMethod, SecurityMode } from "@kripto/protocol";

export class ServerLogger {
  private timestamp(): string {
    return new Date().toISOString();
  }

  public logConnection(clientId: string, event: "CONNECTED" | "DISCONNECTED", name?: string): void {
    const label = name ? `${clientId} (${name})` : clientId;
    console.log(`[${this.timestamp()}] [CONN] ${event} -> ${label}`);
  }

  public logHandshake(
    clientId: string,
    method: KeyExchangeMethod,
    keyGenMs: number,
    exchangeMs: number,
    packetBytes: number
  ): void {
    console.log(
      `[${this.timestamp()}] [HANDSHAKE] client=${clientId} method=${method} keyGen=${keyGenMs.toFixed(2)}ms exchange=${exchangeMs.toFixed(2)}ms bytes=${packetBytes}`
    );
  }

  public logRelayTraffic(
    fromId: string,
    toId: string,
    mode: SecurityMode,
    plainPreview: string,
    cipherHexPreview?: string
  ): void {
    const safePlain =
      plainPreview.length > 80 ? `${plainPreview.slice(0, 80)}...` : plainPreview;
    if (mode === "SECURE") {
      console.log(
        `[${this.timestamp()}] [RELAY:SECURE] ${fromId} -> ${toId} | plain="${safePlain}" | cipher=${cipherHexPreview ?? "-"}`
      );
    } else {
      console.log(
        `[${this.timestamp()}] [RELAY:INSECURE] ${fromId} -> ${toId} | plain="${safePlain}"`
      );
    }
  }

  public logFileSaved(transferId: string, fileName: string, sizeBytes: number, sha256: string): void {
    console.log(
      `[${this.timestamp()}] [FILE] SAVED id=${transferId} name="${fileName}" bytes=${sizeBytes} sha256=${sha256}`
    );
  }

  public logError(context: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${this.timestamp()}] [ERROR] [${context}] ${message}`);
  }
}