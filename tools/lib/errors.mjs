export class AppError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "AppError";
    this.status = options.status || 400;
    this.stage = options.stage || "";
    this.detail = options.detail || "";
    this.extra = options.extra || {};
  }
}
