import type { NextFunction, Request, Response } from "express";

export function verifyWebhookSecret(expectedSecret: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const provided = req.header("x-webhook-secret");
    if (provided !== expectedSecret) {
      res.status(401).json({ result: "error", message: "unauthorized" });
      return;
    }
    next();
  };
}
