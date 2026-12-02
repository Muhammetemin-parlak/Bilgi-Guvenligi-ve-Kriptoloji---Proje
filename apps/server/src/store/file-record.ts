export interface TransferMeta {
  transferId: string;
  fileName: string;
  totalBytes: number;
  expectedSha256: string;
  tempFilePath: string;
  receivedBytes: number;
  nextChunkIndex: number;
  startedAt: Date;
}

export class FileRecord {
  public readonly transferId: string;
  public readonly fileName: string;
  public readonly filePath: string;
  public readonly totalBytes: number;
  public readonly sha256: string;
  public readonly createdAt: Date;

  constructor(params: {
    transferId: string;
    fileName: string;
    filePath: string;
    totalBytes: number;
    sha256: string;
    createdAt?: Date;
  }) {
    this.transferId = params.transferId;
    this.fileName = params.fileName;
    this.filePath = params.filePath;
    this.totalBytes = params.totalBytes;
    this.sha256 = params.sha256;
    this.createdAt = params.createdAt ?? new Date();
  }
}